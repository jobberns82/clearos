"""Proef op een echte server met systemd, Docker en een proefschijf in het geheugen (scsi_debug).

Draait alleen op een wegwerpserver van GitHub: er wordt echt geïnstalleerd, geformatteerd en aangekoppeld.
"""
import http.client
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

USER, PASSWORD = "proef", "proef-wachtwoord"
COMPOSE = """services:
  web:
    image: nginx:alpine
    ports:
      - "8099:80"
    environment:
      - PUID=1234
      - PGID=1234
    volumes:
      - ${APPDATA}/web/config:/config
"""


def sh(*args, ok=True):
    done = subprocess.run(args, capture_output=True, text=True, check=False)
    if ok and done.returncode:
        raise SystemExit(f"{' '.join(args)}: {done.stdout}{done.stderr}")
    return done.stdout.strip()


class Panel:
    cookie = ""

    def call(self, path, body=None, expect=200):
        connection = http.client.HTTPConnection("127.0.0.1", 8090, timeout=120)
        headers = {"Cookie": self.cookie, "Origin": "http://127.0.0.1:8090"}
        connection.request("GET" if body is None else "POST", path, None if body is None else json.dumps(body), headers)
        answer = connection.getresponse()
        data = json.loads(answer.read() or b"{}")
        assert answer.status == expect, (path, answer.status, data)
        if answer.getheader("Set-Cookie"):
            self.cookie = answer.getheader("Set-Cookie").split(";")[0]
        return data

    def wait(self, key, seconds=300):
        """Wacht op een taak en geef hem terug."""
        for _ in range(seconds):
            job = self.call("/api/jobs")["jobs"].get(key)
            if job and job["status"] != "bezig":
                assert job["status"] == "klaar", (job, self.call(f"/api/jobs/output?key={key}"))
                return job
            time.sleep(1)
        raise AssertionError(f"{key} is niet op tijd klaar")


panel = Panel()


def started():
    for _ in range(60):
        try:
            return panel.call("/api/session")
        except OSError:
            time.sleep(1)
    raise SystemExit("clearOS start niet:\n" + sh("journalctl", "-u", "clearos", "--no-pager", ok=False))


def inloggen():
    sh("useradd", "-m", "-s", "/bin/bash", USER)
    subprocess.run(["chpasswd"], input=f"{USER}:{PASSWORD}", text=True, check=True)
    panel.call("/api/apps", expect=401)
    panel.call("/api/login", {"user": USER, "password": "fout"}, expect=401)
    panel.call("/api/login", {"user": "root", "password": PASSWORD}, expect=401)
    panel.call("/api/login", {"user": USER, "password": PASSWORD})
    assert panel.call("/api/session")["setup"] is True
    panel.call("/api/appdata", {"mount": ""})
    assert panel.call("/api/session")["setup"] is False


def schijf():
    disks = panel.call("/api/disks")["disks"]
    system = next(d for d in disks if "/" in d["mounts"])
    panel.call("/api/disks/format", {"device": system["path"], "code": (system["serial"] or system["name"])[-4:], "data": True}, expect=400)
    disk = next(d for d in disks if "scsi_debug" in d["model"])
    code = panel.call(f"/api/disks/{disk['name']}")["disk"]["code"]
    panel.call("/api/disks/format", {"device": disk["path"], "code": "fout"}, expect=400)
    panel.call("/api/disks/format", {"device": disk["path"], "code": code, "partitions": [{"label": "Proef 1", "gb": 0}]})
    panel.wait("schijf")
    place = Path("/mnt/Proef 1")
    assert place.is_mount() and place.stat().st_uid == 1000
    fstab = Path("/etc/fstab").read_text()
    assert "# clearOS\nUUID=" in fstab and "/mnt/Proef\\0401 ext4 defaults,nofail" in fstab
    (place / "bestand.txt").write_text("blijft staan")
    os.chown(place / "bestand.txt", 4321, 4321)
    # afkoppelen: de lege map is vergrendeld, dus niets kan op de systeemschijf terechtkomen
    panel.call("/api/disks/unmount", {"mountpoint": str(place)})
    panel.wait("schijf")
    assert not place.is_mount() and str(place).replace(" ", "\\0401") not in Path("/etc/fstab").read_text()
    try:
        (place / "fout").mkdir()
        raise AssertionError("de lege aankoppelmap is niet vergrendeld")
    except PermissionError:
        pass
    # opnieuw aankoppelen verandert niets aan wat erop staat
    part = panel.call(f"/api/disks/{disk['name']}")["disk"]["parts"][0]
    assert part["files"] == 1 and part["known"]
    panel.call("/api/disks/mount", {"device": part["path"], "name": "Proef 1"})
    panel.wait("schijf")
    assert (place / "bestand.txt").read_text() == "blijft staan" and (place / "bestand.txt").stat().st_uid == 4321
    line = next(row for row in Path("/etc/fstab").read_text().splitlines() if "Proef" in row)
    Path("/tmp/regel").write_text(line + "\n")                        # alleen de eigen regel: die van GitHub heeft zelf fouten
    sh("findmnt", "--verify", "--tab-file", "/tmp/regel")
    sh("systemctl", "daemon-reload")
    panel.call("/api/disks/format", {"device": disk["path"], "code": code, "data": True}, expect=400)  # aangekoppeld


def app():
    panel.call("/api/apps", {"name": "proef", "text": COMPOSE.replace("nginx:alpine", ""), "new": True}, expect=400)
    panel.call("/api/apps", {"name": "proef", "text": COMPOSE, "new": True})
    panel.wait("app:proef")
    found = next(a for a in panel.call("/api/apps")["apps"] if a["name"] == "proef")
    assert found["state"] == "aan" and found["port"] == 8099
    config = Path("/srv/clearos/appdata/web/config")
    assert config.is_dir() and config.stat().st_uid == 1234
    time.sleep(12)  # twee metingen
    assert panel.call("/api/dashboard")["usage"][0]["name"] == "proef"
    panel.call("/api/apps/proef/action", {"action": "stop"})
    panel.wait("app:proef")
    assert next(a for a in panel.call("/api/apps")["apps"])["state"] == "uit"
    panel.call("/api/apps/proef/action", {"action": "delete"})
    panel.wait("app:proef")
    assert panel.call("/api/apps")["apps"] == [] and config.is_dir()


def terminal():
    """Inloggen in de terminal; de shell moet meteen de maat kennen die de browser vooraf doorgaf."""
    sock = socket.create_connection(("127.0.0.1", 8090), timeout=20)
    sock.sendall((f"GET /ws/terminal HTTP/1.1\r\nHost: 127.0.0.1:8090\r\nOrigin: http://127.0.0.1:8090\r\nCookie: {panel.cookie}\r\n"
                  "Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: cHJvZWZwcm9lZnByb2VmIQ==\r\n\r\n").encode())
    seen = b""

    def send(value):
        data = json.dumps(value).encode()
        assert len(data) < 126
        sock.sendall(bytes([0x81, 0x80 | len(data), 0, 0, 0, 0]) + data)   # masker van nullen

    def until(text):
        nonlocal seen
        while text not in seen:
            part = sock.recv(4096)
            assert part, seen
            seen += part
    until(b"Wachtwoord voor")
    send({"size": [133, 41]})
    send({"in": PASSWORD + "\r"})
    until(b"$ ")
    send({"in": "stty size; id -un\r"})
    until(b"41 133")
    until(USER.encode() + b"\r\n")
    sock.close()


def server():
    sh("systemctl", "restart", "clearos")
    started()
    assert panel.call("/api/session")["user"] == USER                 # ingelogd blijven na een herstart
    # bijwerken zoals de pagina Updates het doet, met het pakket dat net gebouwd is
    package = next(Path("dist").glob("clearos_*_all.deb")).resolve()
    store = Path("/var/lib/clearos/pakketten") / package.name
    store.write_bytes(package.read_bytes())
    script = "/usr/lib/clearos/packaging/update.sh"
    assert subprocess.run([script, "/tmp/clearos_1.0.0_all.deb"], check=False, capture_output=True).returncode == 1
    sh("systemd-run", "--unit=clearos-update", "--collect", "--wait", script, str(store))
    started()
    assert panel.call("/api/session")["user"] == USER and Path("/mnt/Proef 1").is_mount()
    log = [e["tekst"] for e in panel.call("/api/log")["entries"] if e["soort"] == "fout"]
    assert not log, log


if __name__ == "__main__":
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.getuid() != 0:
        sys.exit("Alleen voor de wegwerpserver van GitHub, als root.")
    started()
    for step in (inloggen, schijf, app, terminal, server):
        step()
        print(f"{step.__name__}: goed", flush=True)

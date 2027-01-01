"""Schijven uitlezen met lsblk."""
import json
import os
from ..core import paths, run, validate
from ..core.errors import Fout

COLUMNS = "NAME,PATH,TYPE,SIZE,MODEL,SERIAL,VENDOR,FSTYPE,LABEL,UUID,MOUNTPOINTS,RM,RO,TRAN,FSUSED,FSSIZE"
SYSTEM_MOUNTS = {"/", "/boot", "/boot/efi", "/usr", "/var", "/home", "[SWAP]"}
# Opslag die uit meer lagen bestaat. Die beheert clearOS niet, dus zo'n schijf is altijd beschermd, ook als hij niet geopend is.
HOLDERS = {"lvm", "crypt", "mpath", "dm"}
MEMBERS = {"linux_raid_member", "LVM2_member", "zfs_member", "crypto_LUKS", "isw_raid_member", "ddf_raid_member", "bcache"}


def _walk(node):
    yield node
    for child in node.get("children") or []:
        yield from _walk(child)


def _mounts(node):
    return [m for m in node.get("mountpoints") or [] if m]


def _layered(node):
    kind = node.get("type") or ""
    return kind in HOLDERS or kind.startswith("raid") or node.get("fstype") in MEMBERS


def _number(value):
    return int(value) if value not in (None, "") else 0


def disks():
    out = run.must(["lsblk", "-J", "-b", "-o", COLUMNS], "Schijven uitlezen mislukt")
    result = []
    for disk in json.loads(out).get("blockdevices", []):
        if disk.get("type") != "disk" or not _number(disk.get("size")) or disk["name"].startswith(("zram", "ram")):
            continue
        nodes = list(_walk(disk))
        mounts = [m for n in nodes for m in _mounts(n)]
        layered = any(map(_layered, nodes))
        parts = [{
            "path": n["path"], "name": n["name"], "size": _number(n.get("size")),
            "fstype": n.get("fstype") or "", "label": n.get("label") or "", "uuid": n.get("uuid") or "",
            "mounts": _mounts(n), "used": _number(n.get("fsused")), "fssize": _number(n.get("fssize")),
        } for n in nodes if n.get("fstype") or n.get("type") == "part"]
        vendor = (disk.get("vendor") or "").strip()
        model = (disk.get("model") or "").strip()
        result.append({
            "path": disk["path"], "name": disk["name"], "size": _number(disk.get("size")),
            "model": " ".join(x for x in (vendor if vendor not in ("ATA", "") else "", model) if x) or disk["name"],
            "serial": (disk.get("serial") or "").strip(), "transport": disk.get("tran") or "",
            "readonly": bool(disk.get("ro")), "system": layered or any(m in SYSTEM_MOUNTS for m in mounts),
            "layered": layered, "parts": parts,
            "mounts": [m for m in mounts if m != "[SWAP]"],
        })
    return result


def disk(path):
    validate.check("apparaat", path)
    for item in disks():
        if item["path"] == path:
            return item
    raise Fout("Deze schijf is niet (meer) aanwezig", 404)


def part(path):
    validate.check("apparaat", path)
    for item in disks():
        for found in item["parts"]:
            if found["path"] == path:
                return item, found
    raise Fout("Deze partitie is niet (meer) aanwezig", 404)


def is_mounted(mountpoint):
    return os.path.ismount(paths.p(mountpoint))

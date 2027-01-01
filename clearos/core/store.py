"""Gewone JSON-bestanden, atomisch geschreven."""
import json
import os
import tempfile
import threading
from . import paths
from .errors import Fout

lock = threading.RLock()


def write_atomic(path, text, mode=0o644):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except BaseException:  # bijvoorbeeld een volle schijf: het oude bestand blijft staan, geen half bestand achterlaten
        os.unlink(tmp)
        raise
    _flush_folder(path.parent)


def _flush_folder(folder):
    """Ook de verwijzing naar het nieuwe bestand vastleggen, zodat die een stroomstoring overleeft (fstab)."""
    try:
        handle = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
    except OSError:
        return
    try:
        os.fsync(handle)
    except OSError:
        pass  # niet elk bestandssysteem kan dit; het bestand zelf staat er al
    finally:
        os.close(handle)


def read_json(path, default):
    """Om te tonen: een onleesbaar bestand telt als leeg."""
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return default


def read_for_change(path, default):
    """Om te wijzigen: een beschadigd bestand mag nooit als leeg gelden, want dan gooit het opslaan de rest weg."""
    try:
        return json.loads(path.read_text())
    except FileNotFoundError:
        return default
    except (OSError, ValueError):
        raise Fout(f"{path} is beschadigd of niet te lezen. Er is niets gewijzigd.") from None


def write_json(path, value, mode=0o644):
    write_atomic(path, json.dumps(value, indent=2, ensure_ascii=False), mode)


def config():
    return read_json(paths.etc() / "config.json", {})


def set_config(**changes):
    with lock:
        value = read_for_change(paths.etc() / "config.json", {})
        value.update(changes)
        write_json(paths.etc() / "config.json", value)
        return value

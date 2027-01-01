"""Achtergrondtaken. Per sleutel (bijvoorbeeld een app) één tegelijk."""
import threading
from . import log
from .errors import Fout

_jobs = {}
_lock = threading.Lock()


class Job:
    def __init__(self, key, title):
        self.key, self.title = key, title
        self.state = "bezig"
        self.error = ""
        self.lines = []
        self.notes = []

    def line(self, text):
        self.lines.append(text)
        del self.lines[:-400]

    def view(self):
        return {"key": self.key, "titel": self.title, "status": self.state,
                "fout": self.error, "meldingen": self.notes}


def start(key, title, work, quiet=False):
    """Start een taak. Met quiet komt alleen een mislukking in het logboek."""
    with _lock:
        current = _jobs.get(key)
        if current and current.state == "bezig":
            raise Fout(f"Er loopt al een taak: {current.title}", 409)
        job = Job(key, title)
        job.thread = threading.Thread(target=_run, args=(job, work, quiet), daemon=True)
        job.thread.start()
        _jobs[key] = job
    return job


def _run(job, work, quiet):
    try:
        work(job)
        job.state = "klaar"
        if not quiet:
            log.add("taak", job.title)
    except Fout as fout:
        job.error, job.state = str(fout), "mislukt"  # eerst de reden: wie de stand leest, krijgt hem compleet
        log.error("taak", f"{job.title} mislukt: {fout}")
    except Exception as fout:  # taak mag de dienst nooit omver trekken
        job.error, job.state = f"Onverwachte fout: {fout}", "mislukt"
        log.error("taak", f"{job.title} mislukt: {fout!r}")


def running(ignore=()):
    """Titel van een taak die nu loopt, of leeg."""
    return next((job.title for key, job in list(_jobs.items()) if job.state == "bezig" and key not in ignore), "")


def get(key):
    return _jobs.get(key)


def busy(key):
    job = _jobs.get(key)
    return bool(job and job.state == "bezig")


def view(key):
    """De stand van een taak, of None. Vraag die op vóór de gegevens waar de taak aan werkt: is de taak dan klaar,
    dan zijn de gegevens zeker van daarna. Andersom zou een pagina op een oude stand kunnen blijven staan."""
    job = _jobs.get(key)
    return job.view() if job else None


def views():
    return {key: job.view() for key, job in list(_jobs.items())}


def clear(key):
    with _lock:
        if not busy(key):
            _jobs.pop(key, None)

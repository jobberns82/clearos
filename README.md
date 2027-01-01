# clearOS

Beheerpaneel in de browser voor een thuisserver met Debian 13 of Ubuntu 24.04 en nieuwer:
apps (Docker Compose), schijven, shares, gebruikers, bestanden, updates en een monitor.

Dit project heeft niets te maken met de Linux-distributie ClearOS.

## Installeren

Dit is de enige stap met een commando. Log in op de server en plak één regel.

Debian (typ eerst `su -` met het rootwachtwoord):

```sh
wget -O /tmp/clearos.deb https://github.com/jobberns82/clearos/releases/latest/download/clearos.deb && apt update && apt install -y /tmp/clearos.deb
```

Ubuntu:

```sh
wget -O /tmp/clearos.deb https://github.com/jobberns82/clearos/releases/latest/download/clearos.deb && sudo apt update && sudo apt install -y /tmp/clearos.deb
```

Docker komt vanzelf mee. Staat er al een ander paneel (glassOS of glanceOS), dan weigert de installatie:
ze beheren allebei de schijven, Samba en de start van Docker.

## Eerste start

1. Open `http://<ip-van-de-server>:8090`.
2. Log in met een gewoon Linux-account (niet `root`).
3. Kies waar de appdata komt: een schijf of de systeemschijf.
4. Kies App toevoegen en plak een compose.

Overstappen van glassOS: maak daar een back-up, en zet die op een schone installatie terug bij Instellingen.
De appdata zit niet in de back-up.

## Goed om te weten

- Alleen voor thuisgebruik. HTTPS en toegang van buiten regelt een proxy ervoor.
- Ieder gewoon Linux-account met een wachtwoord kan inloggen en heeft dan volledig beheer.
- Verwijderen met `apt remove clearos` laat apps, appdata en instellingen staan.

## Ontwikkelen

Zie [ARCHITECTUUR.md](ARCHITECTUUR.md).

```sh
CLEAROS_DEV=1 CLEAROS_ROOT=/tmp/clearos python3 -m clearos   # zonder echte schijven of Docker; gebruiker job, wachtwoord clearos
pytest                                                       # CLEAROS_BROWSERS="chromium firefox webkit" voor alle browsers
./bouw.sh                                                    # maakt het .deb-pakket in dist/
```

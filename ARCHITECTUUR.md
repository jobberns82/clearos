# Architectuur

## Indeling

| Map | Inhoud |
| --- | --- |
| `clearos/core/` | paden, opslag, commando's uitvoeren, Docker-socket, taken, logboek, validatie |
| `clearos/compose/` | compose lezen, ter plekke wijzigen, variabelen, controleren |
| `clearos/apps/` | apps, appdata, rechten, updates, images, back-up |
| `clearos/disks/` | schijven lezen en bewerken, fstab, SMART, slaapstand |
| `clearos/system/` | login, gebruikers, shares, bestanden, terminal, monitor, meldingen, updates, instellingen |
| `clearos/web/` | HTTP-server en de routes per onderdeel |
| `web/` | de interface: HTML, CSS en JavaScript-modules, zonder framework en zonder bouwstap |
| `packaging/` | bestanden voor het .deb-pakket |
| `tests/` | `unit`, `browser` en `echt` (alleen op een wegwerpserver van GitHub) |

De achterkant komt uit glassOS 1.19.0 en is hier op een aantal punten strenger gemaakt. De voorkant is nieuw.

## De interface

| Bestand | Taak |
| --- | --- |
| `css/colors.css` | alle kleuren; een thema is twee regels (licht en donker) |
| `css/base.css`, `shell.css`, `pages.css` | bouwstenen, het raam, en wat bij één pagina hoort |
| `js/dom.js` | elementen maken (`h`), lijsten bijwerken (`renew`), herhalen (`every`) |
| `js/api.js` | verzoeken aan de server |
| `js/ui.js` | koppen, panelen, tabellen, knoppen, vensters, menu's en meldingen |
| `js/app.js` | inloggen, menu, zoeken, routes en bewaking van de verbinding |
| `js/pages/` | één bestand per pagina: `export default (element, rest van het adres, omgeving)` |

Regels:

- Tekst van de server komt altijd via `h()` in de pagina, nooit als html.
- Verversen gaat via `renew`: alleen wat veranderde wordt vervangen, zodat een klik of selectie nooit verloren gaat.
- Een thema toevoegen: twee regels in `colors.css` en de naam in `pages/settings.js`.
- Beweging heeft een oorzaak: een knop reageert op het indrukken, een venster groeit vanuit de plek van de klik, een gesleepte
  tegel volgt de aanwijzer. Alles kan onderbroken worden en vervalt als het systeem om minder beweging vraagt.

## Op de server

| Wat | Waar |
| --- | --- |
| Programma | `/usr/lib/clearos` |
| Instellingen en shares | `/etc/clearos/` |
| Apps, logboek, sessies, pakketten | `/var/lib/clearos/` |
| Appdata op de systeemschijf | `/srv/clearos/appdata` |
| Appdata op een schijf | `<aankoppelpunt>/appdata` |

## Gevoelige onderdelen

- **Commando's** gaan als lijst met argumenten, nooit door een shell. Namen worden eerst gecontroleerd.
- **Opslag** is atomisch en wordt echt naar de schijf geschreven. Een beschadigd bestand geldt bij wijzigen nooit als leeg.
- **Schijven**: één bewerking tegelijk, in vaste volgorde, en bij een fout stopt alles. De server controleert vlak voor het wissen
  alles opnieuw. Schijven met versleuteling, RAID, LVM of ZFS zijn altijd beschermd. Lege aankoppelmappen zijn vergrendeld
  (`chattr +i`), zodat Docker niets op de systeemschijf kan zetten als een schijf ontbreekt.
- **fstab**: alleen regels met de markering `# clearOS` worden ooit verwijderd. De vorige versie blijft bewaard.
- **Compose**: de tekst is de bron. Het formulier wijzigt alleen de betreffende tekens, op de posities die de YAML-lezer geeft.
- **Web**: sessiekoekje met alleen de hash op schijf, controle van de herkomst bij elke wijziging en websocket, en een streng
  beveiligingsbeleid (CSP) waardoor alleen eigen scripts draaien.
- **Bijwerken** controleert grootte, soort en controlesom van het pakket en draait in een eigen systemd-taak. De vorige versie blijft op de server.

## Uitbrengen

Het versienummer staat in `VERSIE`, met een eigen kop in `CHANGELOG.md`. Bij een push op `main` test GitHub Actions alles in
Chromium, Firefox en WebKit, installeert het pakket op een echte Ubuntu-server (`tests/echt/proef.py`: inloggen, een proefschijf
formatteren en aankoppelen, een app installeren, bijwerken) en op Debian 13. Pas als dat lukt, komt er een release.

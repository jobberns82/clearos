"""De belangrijkste stromen in een echte browser. CLEAROS_BROWSERS kiest welke."""
import os
import threading
import pytest
from conftest import FIXTURES
from clearos.web import server

playwright = pytest.importorskip("playwright.sync_api")
BROWSERS = os.environ.get("CLEAROS_BROWSERS", "chromium").split()
SNATCH = (FIXTURES / "snatch.yml").read_text()
# vertraging in de browser zelf, zodat typen gewoon doorgaat
SLOW = """const real = window.fetch;
window.fetch = async (url, options) => {
  if (String(url).includes("/api/compose/")) await new Promise((r) => setTimeout(r, 700));
  return real(url, options);
};"""


@pytest.fixture(params=BROWSERS)
def page(request, root):
    httpd = server.create(0, "127.0.0.1")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    with playwright.sync_playwright() as p:
        browser = getattr(p, request.param).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.base = f"http://127.0.0.1:{httpd.server_port}/"
        page.server = root
        yield page
        browser.close()
        httpd.shutdown()
        assert not errors, errors


PAGES = ("dashboard", "apps", "app", "app/demo", "monitor", "monitor/taken", "monitor/cpu", "monitor/net", "schijven", "schijven/sdb", "gebruikers", "shares",
         "bestanden", "updates", "instellingen", "terminal", "logboek")


def store_app(name, text):
    """Een app die er al staat, zonder hem te installeren."""
    from clearos.apps import store
    store.save(name, text)


def make_app(page, name, text):
    page.evaluate("""([name, text]) => fetch('/api/apps', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ name, text, new: true })})""", [name, text])


def sign_in(page):
    page.goto(page.base)
    page.fill("input[name=user]", "job")
    page.fill("input[name=password]", "clearos")
    page.click("button[type=submit]")
    page.get_by_role("button", name="Kiezen").first.click()
    page.wait_for_selector("h1:has-text('Dashboard')")


def paste_new(page, text):
    page.goto(page.base + "#/app")
    page.fill("textarea[name=compose]", text)
    page.wait_for_selector("[data-key$='|image']")


def field(page, key):
    return page.locator(f"[data-key='{key}']")


def text(page):
    return page.input_value("textarea[name=compose]")


def settle(page):
    page.wait_for_timeout(1500)


def test_plakken_invullen_installeren_bewerken(page):
    sign_in(page)
    paste_new(page, SNATCH)
    assert "${APPDATA}/sab/config" in text(page)
    assert page.input_value("input[name=name]") == "snatch"
    page.click("button:has-text('Installeren')")
    page.wait_for_selector("text=Nog in te vullen")
    field(page, "sabnzbd|volumes|1|host").press_sequentially("sab/incomplete", delay=10)
    page.click("button[role=tab]:has-text('transmission')")
    field(page, "transmission|environment|3|value").press_sequentially("geheim123", delay=10)
    settle(page)
    assert "PASS: geheim123" in text(page) and "TRANSMISSION_PASS=geheim123" in text(page)
    assert "${APPDATA}/sab/incomplete:/incomplete-downloads" in text(page)
    page.click("button:has-text('Installeren')")
    page.wait_for_selector("[data-app=snatch]")
    page.click("[data-app=snatch] [title=Bewerken]")
    page.wait_for_selector("[data-key='sabnzbd|ports|0|host']")
    field(page, "sabnzbd|ports|0|host").fill("9999")
    settle(page)
    page.click("button:has-text('Opslaan')")
    page.wait_for_selector("[data-app=snatch]")
    assert '"9999:8080"' in (page.server.path / "var/lib/clearos/apps/snatch/docker-compose.yml").read_text()


def test_typen_met_trage_server(page):
    page.add_init_script(SLOW)
    sign_in(page)
    paste_new(page, SNATCH)
    page.click("button[role=tab]:has-text('transmission')")
    password = field(page, "transmission|environment|3|value")
    password.press_sequentially("wachtwoord", delay=400)
    assert password.input_value() == "wachtwoord"
    assert password.evaluate("e => e === document.activeElement")
    page.wait_for_timeout(2500)
    assert password.input_value() == "wachtwoord" and "PASS: wachtwoord\n" in text(page)
    assert "TRANSMISSION_PASS=wachtwoord\n" in text(page)
    password.fill("")
    page.wait_for_timeout(2500)
    assert "PASS: ${DC_PASS:?Vul DC_PASS in}" in text(page)


def test_nieuwe_rij_tijdens_typen(page):
    page.add_init_script(SLOW)
    sign_in(page)
    paste_new(page, "services:\n  web:\n    image: nginx\n")
    page.click("[aria-label='Poorten: regel toevoegen']")
    host = field(page, "web|ports|0|host")
    host.wait_for()
    host.press_sequentially("7000", delay=400)
    container = field(page, "web|ports|0|container")
    container.press_sequentially("80", delay=400)
    assert container.evaluate("e => e === document.activeElement")
    page.wait_for_timeout(2500)
    assert '- "7000:80"' in text(page) and host.input_value() == "7000"


def test_tekst_ongeldig_houdt_formulier(page):
    sign_in(page)
    paste_new(page, "services:\n  web:\n    image: nginx\n")
    page.fill("textarea[name=compose]", "services:\n  web: [")
    page.wait_for_selector("text=laatste geldige stand")
    assert field(page, "web|image").input_value() == "nginx"


def test_alle_paginas_openen(page):
    sign_in(page)
    for name in ("apps", "schijven", "schijven/sdb", "schijven/sdc", "gebruikers", "shares", "bestanden",
                 "monitor", "monitor/taken", "monitor/cpu", "monitor/mem", "monitor/net", "monitor/schijf", "monitor/temp", "monitor/gpu",
                 "monitor/container/bestaat-niet", "updates", "instellingen", "logboek", "dashboard"):
        page.goto(page.base + "#/" + name)
        page.wait_for_selector("main h1")
        page.wait_for_timeout(300)
        assert not page.locator(".toast.error").count(), (name, page.locator(".toast").all_inner_texts())


def test_terug_naar_de_vorige_pagina(page):
    sign_in(page)
    page.click("nav a[href='#/schijven']")
    page.click("a[href='#/schijven/sdb']")
    page.wait_for_selector("h2:has-text('Gegevens')")
    page.go_back()   # de terugknop van de browser
    page.wait_for_selector("h1:has-text('Schijven')")
    page.go_forward()
    page.wait_for_selector("h2:has-text('Gegevens')")
    page.reload()
    page.wait_for_selector("h2:has-text('Gegevens')")
    page.click("main a.btn[href='#/schijven']")   # de terugknop op de pagina
    page.wait_for_selector("h1:has-text('Schijven')")


def test_potlood_alleen_bij_aanwijzen(page):
    store_app("demo", "services:\n  demo:\n    image: traefik/whoami\n")
    sign_in(page)
    page.goto(page.base + "#/apps")
    pencil = page.locator("[data-app=demo] [title=Bewerken]")
    shown = playwright.expect(pencil)
    shown.to_have_css("opacity", "0")
    page.hover("[data-app=demo]")
    shown.to_have_css("opacity", "1")
    page.mouse.move(0, 0)
    shown.to_have_css("opacity", "0")
    pencil.focus()
    page.keyboard.press("Shift+Tab")   # met het toetsenbord blijft hij te vinden
    shown.to_have_css("opacity", "1")


def test_tegel_toont_de_stand_met_een_teken(page):
    store_app("demo", "services:\n  demo:\n    image: traefik/whoami\n    ports: ['8080:80']\n")
    sign_in(page)
    found = {"state": "aan", "update": True}

    def answer(route):
        data = route.fetch().json()
        data["apps"] = [{**app, **found} for app in data["apps"]]
        route.fulfill(json=data)
    page.route("**/api/apps", answer)
    page.goto(page.base + "#/apps")
    shown = lambda: page.eval_on_selector_all(".tile [role=img]", "els => els.map(e => e.title)")
    for state, text in (("aan", "Aan"), ("deels", "Deels aan"), ("uit", "Uit")):
        for update in (True, False):
            found.update(state=state, update=update)
            page.reload()
            page.wait_for_selector(".tile")
            assert shown() == ([text, "Update beschikbaar"] if update else [text])
            assert page.inner_text(".tile .title").strip() == "demo"   # geen dubbel woord
    found.update(state="aan", update=True)
    page.reload()
    for spot in (".tile .dot", ".tile .fresh", ".tile b"):   # overal op de tegel opent de app
        with page.expect_popup():
            page.click(spot)
    page.unroute_all(behavior="wait")


def test_lijnen_en_staafjes_op_het_dashboard(page):
    """De lijn schuift door zonder sprong, aanwijzen leest een meting uit en een volle schijf valt op."""
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    found = {"count": 500}

    def answer(route):
        data = route.fetch().json()
        count = found["count"] = found["count"] + 1
        numbers = range(count - 59, count + 1)
        data["live"].update(mem_total=100e9, mem_used=40e9, mem=40)
        data["trend"] = {"count": count, "step": 5, "cpu": [n % 90 for n in numbers], "mem": [40 + n % 7 for n in numbers]}
        data["storage"] = [{"name": "Systeem", "total": 100e9, "used": 20e9, "percent": 20}, {"name": "Data", "total": 4e12, "used": 3.8e12, "percent": 95}]
        route.fulfill(json=data)
    page.route("**/api/dashboard", answer)
    sign_in(page)
    card = lambda n: page.locator(".stat").nth(n)
    page.wait_for_selector(".trend .dot")
    jump = page.evaluate("""async () => {
        let last = null, most = 0;
        for (const end = performance.now() + 7000; performance.now() < end;) {
          await new Promise(requestAnimationFrame);
          const x = parseFloat(document.querySelector(".trend .line").getAttribute("d").slice(1));
          if (last !== null) { const step = (last - x + 200) % 2; most = Math.max(most, Math.min(step, 2 - step)); }
          last = x;
        }
        return most; }""")
    assert jump < .5   # procent van de breedte
    box = card(0).locator(".trend").bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 20)
    playwright.expect(card(0).locator("small")).to_contain_text("min geleden")
    shown = int(card(0).locator(".value").inner_text().rstrip("%"))
    assert (found["count"] - 28 - shown) % 90 <= 4   # het midden van 50 metingen, plus wat nog binnenschuift
    page.mouse.move(0, 0)
    playwright.expect(card(0).locator("small")).to_contain_text("thread")
    assert page.locator(".levels b.full").count() == 1
    page.locator(".levels > span").nth(1).hover()
    playwright.expect(card(2).locator("small")).to_have_text("Data, 4 TB")
    playwright.expect(card(2).locator(".value")).to_contain_text("95%")
    page.mouse.move(0, 0)
    playwright.expect(card(2).locator("small")).to_contain_text("op 2 schijven")
    card(1).locator(".trend").click()   # ook op de lijn blijft het vak een link
    page.wait_for_url("**/#/monitor/mem")
    page.set_viewport_size({"width": 390, "height": 800})   # op de telefoon staan ze er ook
    page.goto(page.base + "#/dashboard")
    playwright.expect(page.locator(".trend:visible, .levels:visible")).to_have_count(3)
    assert not errors


def test_lijn_verschijnt_pas_bij_genoeg_metingen(page):
    def answer(route):
        data = route.fetch().json()
        data["trend"] = {"count": 3, "step": 5, "cpu": [1, 2, 3], "mem": [1, 2, 3]}
        route.fulfill(json=data)
    page.route("**/api/dashboard", answer)
    sign_in(page)
    page.wait_for_selector(".levels > span")
    assert page.locator(".trend:visible").count() == 0
    assert page.locator(".stat .value").first.inner_text() != "–"


def test_tegels_slepen(page):
    sign_in(page)
    for name in ("een", "twee", "drie"):
        make_app(page, name, "services:\n  web:\n    image: nginx\n")
    page.goto(page.url.split("#")[0] + "#/apps")
    page.wait_for_selector(".tile >> nth=2")
    names = lambda: page.eval_on_selector_all(".tile", "els => els.map(e => e.dataset.app)")
    assert names() == ["drie", "een", "twee"]
    first, last = page.locator(".tile >> nth=0").bounding_box(), page.locator(".tile >> nth=2").bounding_box()
    page.mouse.move(first["x"] + 30, first["y"] + 20)
    page.mouse.down()
    page.mouse.move(first["x"] + 60, first["y"] + 20, steps=3)
    page.mouse.move(last["x"] + last["width"] - 10, last["y"] + 20, steps=10)
    page.mouse.up()
    assert names() == ["een", "twee", "drie"]
    page.wait_for_timeout(500)
    page.reload()
    page.wait_for_selector(".tile >> nth=2")
    assert names() == ["een", "twee", "drie"]
    assert page.url.endswith("#/apps")


def test_compose_downloaden_en_slepen(page):
    sign_in(page)
    paste_new(page, "services:\n  web:\n    image: nginx\n")
    page.fill("input[name=name]", "demo")
    page.click("button:has-text('Installeren')")
    page.wait_for_selector("[data-app=demo]")
    page.click("[data-app=demo] [title=Bewerken]")
    with page.expect_download() as download:
        page.click("a:has-text('Downloaden')")
    assert download.value.suggested_filename == "demo-docker-compose.yml"
    assert "image: nginx" in open(download.value.path()).read()
    # slepen: een yaml-bestand in een nieuw compose-veld
    page.goto(page.base + "#/app")
    page.wait_for_selector("textarea[name=compose]")
    page.evaluate("""(yaml) => {
      const data = new DataTransfer();
      data.items.add(new File([yaml], "docker-compose.yml", { type: "text/yaml" }));
      document.querySelector("textarea[name=compose]").dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    }""", "services:\n  web:\n    image: redis\n")
    page.wait_for_selector("[data-key$='|image']")
    assert "image: redis" in text(page)


def test_verversen_tijdens_slepen_verdubbelt_geen_tegel(page):
    from clearos.apps import store
    for name in ("een", "twee", "drie"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.wait_for_selector(".tile >> nth=2")
    page.wait_for_timeout(800)
    slow = []

    def later(route):                                               # het eerste antwoord komt pas als het slepen bezig is
        slow.append(route) if not slow else route.continue_()
    page.route("**/api/apps", later)
    for _ in range(100):
        if slow:
            break
        page.wait_for_timeout(100)
    first, last = page.locator(".tile >> nth=0").bounding_box(), page.locator(".tile >> nth=2").bounding_box()
    page.mouse.move(first["x"] + 30, first["y"] + 20)
    page.mouse.down()
    page.mouse.move(first["x"] + 60, first["y"] + 20, steps=3)
    store.set_meta("twee", title="Andere naam")                     # er is iets nieuws, dus de pagina wil opnieuw tekenen
    slow[0].continue_()
    page.wait_for_timeout(500)
    page.mouse.move(last["x"] + last["width"] - 10, last["y"] + 20, steps=10)
    page.mouse.up()
    names = page.eval_on_selector_all(".tile", "els => els.map(e => e.dataset.app)")
    assert sorted(names) == ["drie", "een", "twee"], names


def test_app_update_wacht_niet_op_het_systeem(page, monkeypatch):
    """De update staat boven de tegels zodra de registry antwoordt, ook als apt heel traag is."""
    import time
    from clearos.apps import store, updates
    from clearos.system import packages
    monkeypatch.setattr(packages, "upgradable", lambda: time.sleep(15) or [])
    monkeypatch.setattr(updates, "_searched", time.monotonic())
    for name in ("demo", "ander"):
        store.save(name, f"services:\n  {name}:\n    image: nginx\n")
    monkeypatch.setattr(updates, "compare", lambda name: ({"versie": ["1.0.0", "1.1.0"], "nieuw": "x"} if name == "demo" else None, ""))
    sign_in(page)
    page.goto(page.base + "#/apps")
    page.wait_for_selector(".tile")
    assert not page.locator("main .panel:visible").count()          # zonder updates geen leeg vak
    started = time.monotonic()
    page.click("button:has-text('Zoek updates')")
    page.wait_for_selector("main .panel .tr:has-text('1.0.0 → 1.1.0') button:has-text('Bijwerken')")
    assert time.monotonic() - started < 3
    assert page.locator("main .panel").first.bounding_box()["y"] < page.locator(".tiles").bounding_box()["y"]


def test_nergens_null_of_undefined(page):
    sign_in(page)
    for name in ("dashboard", "monitor", "monitor/taken", "apps", "schijven", "schijven/sdb", "gebruikers", "shares", "updates", "instellingen", "logboek"):
        page.goto(page.base + "#/" + name)
        page.wait_for_selector("main h1")
        page.wait_for_timeout(500)
        words = page.locator("main").inner_text().split()
        assert not {"null", "undefined", "NaN", "[object"} & set(words), name


def test_keuze_bij_terugdraaien_blijft_staan(page):
    import time
    from clearos.system import selfupdate
    old = list(selfupdate._cache)
    selfupdate._cache[:] = [time.time(), [{"version": v, "notes": "", "url": "", "size": 1} for v in ("0.3.0", "0.2.0", "0.1.0")]]
    try:
        sign_in(page)
        page.goto(page.base + "#/updates")
        page.select_option("select[aria-label='Oudere versie']", "0.1.0")
        page.wait_for_timeout(3800)
        assert page.input_value("select[aria-label='Oudere versie']") == "0.1.0"
    finally:
        selfupdate._cache[:] = old


def test_terminal_sluit_mee_met_de_pagina(page):
    """xterm wordt pas opgehaald als het nodig is, en past in zijn vak."""
    asked = []
    page.on("request", lambda r: asked.append(r.url))
    sign_in(page)
    assert not [u for u in asked if "vendor/" in u]
    page.goto(page.base + "#/terminal")
    page.wait_for_selector(".screen .xterm-screen")
    page.wait_for_timeout(500)
    outer, inner = page.locator(".screen").first.bounding_box(), page.locator(".xterm-screen").bounding_box()
    assert inner["y"] + inner["height"] <= outer["y"] + outer["height"] + 1


def test_melding_als_de_server_wegvalt(page):
    sign_in(page)
    bar = page.locator(".offline")
    assert not bar.is_visible()
    page.route("**/api/dashboard", lambda route: None)                 # een server die uit staat antwoordt niet
    page.wait_for_timeout(5500)
    page.route("**/api/session", lambda route: route.abort())
    page.wait_for_selector(".offline:visible", timeout=20000)
    assert "Geen verbinding met de server" in bar.inner_text() and "Gegevens van" in bar.inner_text()
    page.unroute("**/api/session")
    page.unroute("**/api/dashboard")
    with page.expect_response("**/api/dashboard", timeout=8000):       # de pagina hangt niet op de oude vraag
        page.wait_for_selector(".offline", state="hidden", timeout=8000)


def test_een_gemiste_controle_geeft_geen_melding(page):
    sign_in(page)
    missed = []

    def once(route):
        if missed:
            return route.continue_()
        missed.append(1)
        route.abort()
    page.route("**/api/session", once)
    for _ in range(20):
        page.wait_for_timeout(500)
        assert not page.locator(".offline").is_visible()
    assert missed


def test_gereedschap_van_een_app(page):
    """Alle acties van een app zitten op zijn eigen pagina."""
    from clearos.core import jobs
    sign_in(page)
    make_app(page, "demo", "services:\n  web:\n    image: nginx\n  db:\n    image: postgres\n")
    page.goto(page.base + "#/app/demo")
    page.click("button[title=Logs]")
    page.wait_for_selector("dialog[open] :text('voorbeeldlog')")
    page.keyboard.press("Escape")
    page.click("button[title=Info]")
    page.wait_for_selector("dialog[open] :text('Appdata')")
    page.keyboard.press("Escape")
    page.click("button[title=Stoppen]")
    jobs.get("app:demo").thread.join(10)
    page.server.fake.containers.pop("demo")
    page.wait_for_selector("button[title=Starten]", timeout=8000)
    assert page.locator("button[title=Terminal]").is_disabled()
    page.click("button[title=Meer]")
    page.click(".menu button:has-text('Verwijderen')")
    assert "appdata blijft staan" in page.locator("dialog[open]").inner_text()
    page.click("dialog[open] button:has-text('Verwijderen')")
    page.wait_for_selector("h1:text-is('Apps')")
    page.wait_for_selector("text=Nog geen apps")


def test_dashboard_toont_de_vaakst_gebruikte_vooraan(page):
    for name in ("een", "twee"):
        store_app(name, "services:\n  web:\n    image: nginx\n    ports:\n      - 8081:80\n")
    sign_in(page)
    names = lambda: page.eval_on_selector_all(".tile", "els => els.map(e => e.dataset.app)")
    page.wait_for_selector(".tile >> nth=1")
    assert names() == ["een", "twee"]
    with page.expect_popup():
        page.click("[data-app=twee]")
    page.wait_for_selector(".tile:first-child[data-app=twee]", timeout=12000)
    page.wait_for_selector(".head p:text-is('Alles in orde')")
    page.click(".stat:has-text('Geheugen')")
    page.wait_for_selector("h1:has-text('Geheugen')")


def test_dashboard_houdt_een_rij_tegels(page):
    for i in range(20):
        store_app(f"app{i:02}", "services:\n  web:\n    image: nginx\n")
    sign_in(page)
    for width in (1600, 1000, 390, 1300, 700, 1600):
        page.set_viewport_size({"width": width, "height": 900})
        page.wait_for_timeout(300)
        tops = page.eval_on_selector_all(".tile", "els => [...new Set(els.filter(e => e.offsetHeight).map(e => e.offsetTop))]")
        assert len(tops) == 1 and page.locator(".tile:visible").count() >= 3, (width, tops)


def test_zoeken_in_het_menu(page):
    for name in ("jellyfin", "sonarr"):
        store_app(name, "services:\n  web:\n    image: nginx\n")
    sign_in(page)
    page.locator(".search input").press_sequentially("son", delay=60)
    page.wait_for_selector("h1:text-is('Apps')")
    page.wait_for_selector(".tile:only-child")
    assert page.input_value(".search input") == "son" and page.locator(".tile").get_attribute("data-app") == "sonarr"
    page.goto(page.base + "#/monitor/taken")
    page.locator(".tr").nth(2).wait_for()
    page.fill(".search input", "zzzzzz")
    page.wait_for_selector("text=Geen processen gevonden")


def test_zoektekst_blijft_niet_staan_op_de_volgende_pagina(page):
    """Ook niet als er getypt wordt terwijl de lijst met apps nog binnenkomt."""
    store_app("sonarr", "services:\n  web:\n    image: nginx\n")
    page.add_init_script("""const real = window.fetch;
        window.fetch = async (url, options) => { if (url === "/api/apps") await new Promise((r) => setTimeout(r, 800)); return real(url, options); };""")
    sign_in(page)
    page.locator(".search input").press_sequentially("son", delay=60)
    page.wait_for_selector(".tile:only-child")
    page.click("nav a[href='#/monitor']")
    page.wait_for_selector("h1:text-is('Monitor')")
    assert page.input_value(".search input") == ""


def test_vak_van_de_server(page):
    sign_in(page)
    box = page.locator(".server")
    page.wait_for_selector(".server small:has-text('aan')")
    before = box.bounding_box()
    page.click(".server summary")
    assert abs(box.bounding_box()["height"] - before["height"]) < 1      # het vak blijft even groot
    page.click(".server button:has-text('Afsluiten')")
    page.click("dialog[open] button:has-text('Annuleren')")
    page.wait_for_selector("dialog", state="detached")                   # een gesloten venster blijft niet achter
    assert not [c for c in page.server.fake.calls if "poweroff" in c]


def test_mobiel_menu(page):
    page.set_viewport_size({"width": 390, "height": 760})
    sign_in(page)
    link = page.locator(".side a[href='#/apps']")
    assert not link.is_visible()
    page.click(".menu-button")
    link.click()
    page.wait_for_selector("h1:text-is('Apps')")
    assert not link.is_visible()
    page.set_viewport_size({"width": 1300, "height": 800})
    assert link.is_visible() and not page.locator(".menu-button").is_visible()


def test_elke_pagina_past_op_elk_scherm(page):
    store_app("demo", "services:\n  web:\n    image: nginx\n    ports: ['80:80']\n    environment: [A=b]\n    volumes: ['a:/b']\n")
    sign_in(page)
    for width in (1440, 900, 390, 320):
        page.set_viewport_size({"width": width, "height": 900})
        for name in PAGES:
            page.goto(page.base + "#/" + name)
            page.wait_for_selector("main h1")
            page.wait_for_timeout(250)
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), (width, name)


def test_schijf_aankoppelen_en_formatteren(page):
    """Van het scherm tot de commando's, met de vaste bevestiging."""
    from clearos.core import jobs
    sign_in(page)
    page.goto(page.base + "#/schijven/sdb")
    page.click("button:has-text('Aankoppelen')")
    page.click("dialog[open] .end button:has-text('Aankoppelen')")
    page.wait_for_selector("button:has-text('Afkoppelen')")
    assert page.locator("text=Formatteren kan niet").count()
    page.goto(page.base + "#/schijven/sdc")
    page.click("button:has-text('Formatteren')")
    dialog = page.locator("dialog[open]")
    assert "ZK20ABCD" in dialog.inner_text()
    dialog.get_by_label("Controletekens").fill("0000")
    dialog.get_by_role("button", name="Wissen en formatteren").click()
    page.wait_for_selector(".toast:has-text('Er is niets gewist')")
    assert not [c for c in page.server.fake.calls if c[0] == "wipefs"]
    dialog.get_by_label("Controletekens").fill("abcd")
    dialog.get_by_role("button", name="Wissen en formatteren").click()
    page.wait_for_selector(":text('/mnt/Data')", timeout=8000)
    assert jobs.get("schijf").state == "klaar" and [c for c in page.server.fake.calls if c[0] == "mkfs.ext4"]
    page.goto(page.base + "#/schijven/sda")
    page.wait_for_selector("text=Dit is de systeemschijf")
    assert not page.locator("main button:has-text('Formatteren')").count()


def test_shares_maken(page, monkeypatch):
    from clearos.system import shares
    monkeypatch.setattr(shares, "chown_tree", lambda *a: None)
    monkeypatch.setattr(shares.pwd, "getpwnam", lambda n: type("U", (), {"pw_uid": 1000, "pw_gid": 1000}))
    for name in ("Media", "Films", "Series"):
        (page.server.path / "mnt" / name).mkdir(parents=True)
    sign_in(page)
    page.goto(page.base + "#/shares")
    page.click(".head button:has-text('Share')")
    page.click("button[title='Map kiezen']")
    page.click("dialog[open] .tr:has-text('mnt')")
    page.click("dialog[open] .tr:has-text('Media')")
    page.click("button:has-text('Kies deze map')")
    page.wait_for_selector("dialog[open] .note:has-text('Eigenaar')")
    page.select_option("select[aria-label='Toegang voor job']", "write")
    page.click("dialog[open] button:has-text('Opslaan')")
    page.wait_for_selector("main .tr:has-text('/mnt/Media')")
    page.click(".head button:has-text('Share')")
    page.click("text=Meerdere mappen tegelijk")
    for name in ("Films", "Series"):
        page.check(f"dialog[open] label.tr:has-text('{name}') input")
    assert page.locator("dialog[open] label.tr:has-text('Media') input").is_disabled()
    page.locator("dialog[open] select").last.select_option("read")
    page.locator("dialog[open] button:has-text('Opslaan')").last.click()
    page.wait_for_selector("main .tr:has-text('/mnt/Series')")
    assert {s["name"] for s in shares.listing()} == {"Media", "Films", "Series"}


def test_bestanden(page):
    folder = page.server.path / "mnt/Data"
    (folder / "map").mkdir(parents=True)
    (folder / "film.mkv").write_text("x")
    sign_in(page)
    page.goto(page.base + "#/bestanden")
    page.click("main .name:has-text('mnt')")
    page.click("main .name:has-text('Data')")
    assert page.locator("button:has-text('Kopiëren')").is_disabled()
    page.check("[aria-label='film.mkv selecteren']")
    page.click("button:has-text('Kopiëren')")
    page.click("main .name:has-text('map')")
    page.click("button:has-text('Plakken (1)')")
    page.wait_for_selector("main .tr:has-text('film.mkv')")
    page.go_back()
    page.wait_for_selector("main .tr:has-text('map')")
    page.check("[aria-label='film.mkv selecteren']")
    page.click("main button:has-text('Verwijderen')")
    page.click("dialog[open] button:has-text('Verwijderen')")
    page.wait_for_selector("main .tr:has-text('film.mkv')", state="detached")
    assert (folder / "map/film.mkv").is_file() and not (folder / "film.mkv").exists()


def test_selectie_blijft_na_mislukte_bestandstaak(page):
    from clearos.core import jobs, paths
    from clearos.core.errors import Fout
    (paths.p("/mnt/Data") / "map").mkdir(parents=True)
    sign_in(page)

    def mislukt(job):
        raise Fout("De schijf is vol")
    jobs.start("bestanden", "Kopiëren", mislukt)
    page.goto(page.base + "#/bestanden/%2Fmnt%2FData")
    page.wait_for_selector("text=De schijf is vol")
    page.check("main input[type=checkbox]")
    page.wait_for_timeout(3500)
    assert page.is_checked("main input[type=checkbox]")
    page.click("button:text-is('Sluiten')")
    page.wait_for_selector("text=De schijf is vol", state="detached")


def test_gebruikers(page, monkeypatch):
    from clearos.system import users
    monkeypatch.setattr(users, "set_password", lambda name, password: None)
    sign_in(page)
    page.goto(page.base + "#/gebruikers")
    page.click("button:has-text('Gebruiker')")
    page.fill("dialog[open] input[name=name]", "Fout!")
    page.fill("dialog[open] input[name=password]", "geheim123")
    page.click("dialog[open] button:has-text('Toevoegen')")
    page.wait_for_selector(".toast.error:has-text('Ongeldige gebruikersnaam')")
    assert page.input_value("dialog[open] input[name=password]") == "geheim123"      # het ingevulde blijft staan
    page.fill("dialog[open] input[name=name]", "gezin")
    page.press("dialog[open] input[name=name]", "Enter")
    page.wait_for_selector("dialog[open]", state="detached")
    assert len([c for c in page.server.fake.calls if c[0] == "useradd"]) == 1        # Enter verstuurt één keer
    assert not page.locator("main .tr:has-text('job') [title=Verwijderen]").count()


def test_instellingen_opslaan_en_herstarten(page):
    sign_in(page)
    page.goto(page.base + "#/instellingen")
    page.fill("input[name=hostname]", "nieuw")
    page.click("button:has-text('Opslaan')")
    page.wait_for_selector(".toast:has-text('Opgeslagen')")
    calls = [c for c in page.server.fake.calls if c[0] in ("hostnamectl", "timedatectl") and c[1].startswith("set-")]
    assert calls == [["hostnamectl", "set-hostname", "nieuw"]]                       # alleen wat gewijzigd is
    page.click("button:has-text('Back-up') >> nth=0")
    with page.expect_download() as download:
        page.click("dialog[open] a:has-text('Downloaden')")
    assert download.value.suggested_filename.startswith("clearos-backup-")
    page.click("main button:has-text('Herstarten')")
    page.click("dialog[open] button:has-text('Herstarten')")
    page.wait_for_selector("text=Even geduld")


def test_back_up_terugzetten(page):
    import json
    sign_in(page)
    page.goto(page.base + "#/instellingen")
    page.click("button:has-text('Back-up terugzetten')")
    data = {"soort": "glassos-backup", "apps": [{"name": "demo", "compose": "services:\n  web:\n    image: nginx\n"}]}
    page.set_input_files("dialog[open] input[type=file]", {"name": "b.json", "mimeType": "application/json", "buffer": json.dumps(data).encode()})
    page.click("dialog[open] button:has-text('Terugzetten')")
    page.wait_for_selector("dialog[open] :text('App demo')")


def test_fout_in_venster_is_zichtbaar(page):
    """De rest van de pagina is tijdens een venster niet te gebruiken; de melding moet dus zelf bovenop liggen."""
    sign_in(page)
    page.evaluate("""import('/js/ui.js').then(({ dialog, toast }) => { dialog('Proef', 'x'); toast('Proeffout', 'error'); })""")
    page.wait_for_selector(".toast:has-text('Proeffout')")
    assert page.evaluate("document.getElementById('toasts').matches(':popover-open')")
    page.wait_for_timeout(400)
    x, y = page.locator(".toast").evaluate("e => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }")
    assert 0 < x < 1440 and 0 < y < 900


def test_monitor_overzicht_en_grafieken(page):
    from clearos.system import monitor
    page.server.fake.containers["web"] = ["nginx", "db"]
    sign_in(page)
    monitor.sample_containers()
    page.goto(page.base + "#/monitor")
    page.wait_for_selector(".stat[href='#/monitor/net'] .value:has-text('bit/s')")
    rows = page.locator("a.tr[href*='container']")
    assert rows.count() == 2
    page.eval_on_selector_all("a.tr", "els => els.forEach(e => { e.old = true; })")
    page.wait_for_timeout(6000)
    assert page.eval_on_selector_all("a.tr", "els => els.every(e => e.old)")          # rijen blijven staan bij het verversen
    page.click(".stat[href='#/monitor/cpu']")
    page.wait_for_selector(".chart svg")
    assert page.locator(".cores .field").count() >= 1 and not page.locator("dialog[open]").count()
    page.click("button:has-text('1 uur')")
    assert page.locator(".tab.on").inner_text() == "1 uur"
    box = page.locator(".plot").first.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_selector(".cursor", state="attached")
    page.click("a.btn:has-text('Monitor')")
    page.click("a.tr[href*='container'] >> nth=0")
    page.wait_for_selector("h1:has-text('web-')")
    assert page.locator(".chart").count() == 4


def test_verversen_laat_ongewijzigde_tegels_staan(page):
    from clearos.apps import store
    for name in ("een", "twee"):
        store_app(name, "services:\n  web:\n    image: nginx\n")
    sign_in(page)
    for address in ("#/apps", "#/dashboard"):
        page.goto(page.base + address)
        page.wait_for_selector(".tile >> nth=1")
        page.wait_for_timeout(1000)
        page.eval_on_selector_all(".tile", "els => els.forEach(e => { e.old = true; })")
        store.set_meta("twee", title=f"Nieuw {address}")
        page.wait_for_selector(f".tile:has-text('Nieuw {address}')", timeout=15000)
        assert page.eval_on_selector_all(".tile", "els => els.map(e => !!e.old)") == [True, False]


def test_zoeken_naar_updates_laat_geen_melding_staan(page):
    sign_in(page)
    page.goto(page.base + "#/updates")
    page.click("button:has-text('Zoeken')")
    page.wait_for_timeout(4000)
    assert not page.locator("main .note:visible").count()


def test_kleurthema_kiezen_en_onthouden(page):
    sign_in(page)
    page.goto(page.base + "#/instellingen")
    accent = "getComputedStyle(document.documentElement).getPropertyValue('--p-lo').trim()"
    page.wait_for_selector(".swatches button")
    seen, count = set(), page.locator(".swatches button").count()
    for mode in ("Licht", "Donker"):
        page.click(f".tab:has-text('{mode}')")
        for i in range(count):
            page.locator(".swatches button").nth(i).click()
            seen.add(page.evaluate(accent))
    assert count == 8 and len(seen) == 16                            # elk thema heeft eigen kleuren in licht en donker
    chosen, mark = page.evaluate(accent), "getComputedStyle(document.querySelector('.brand svg')).fill"
    page.reload()
    page.wait_for_selector(".swatches [aria-pressed=true]:has-text('Oranje')")
    assert page.evaluate(accent) == chosen and page.evaluate(mark) == "rgb(255, 130, 1)"      # het logo kleurt mee


def test_geen_schadelijke_tekst_in_de_pagina(page):
    """Een naam met html blijft gewoon tekst."""
    from clearos.apps import store
    store_app("demo", "services:\n  web:\n    image: nginx\n")
    store.set_meta("demo", title="<img src=x onerror=window.fout=1>")
    sign_in(page)
    page.wait_for_selector(".tile b:has-text('<img')")
    assert page.evaluate("window.fout") is None

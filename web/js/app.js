// Het raam om de pagina's: inloggen, menu, zoeken, routes en bewaking van de verbinding.
import { h, fill, every } from "./dom.js";
import { icon } from "./icons.js";
import { alive, api, dropReads } from "./api.js";
import { clock, since } from "./format.js";
import { attempt, brand, button, dialog, modeChoice } from "./ui.js";
import { restart, shutdown } from "./power.js";
import dashboard from "./pages/dashboard.js";
import monitor from "./pages/monitor.js";
import apps from "./pages/apps.js";
import editor from "./pages/editor.js";
import disks from "./pages/disks.js";
import files from "./pages/files.js";
import shares from "./pages/shares.js";
import users from "./pages/users.js";
import updates from "./pages/updates.js";
import settings from "./pages/settings.js";
import terminal from "./pages/terminal.js";
import log from "./pages/log.js";
import setup from "./pages/setup.js";

// Elke pagina: [adres, naam, icoon, functie]. Een functie krijgt (element, rest van het adres, omgeving).
const MENU = [
  ["Overzicht", [["dashboard", "Dashboard", "dashboard", dashboard], ["monitor", "Monitor", "monitor", monitor], ["apps", "Apps", "apps", apps]]],
  ["Opslag", [["schijven", "Schijven", "disk", disks], ["bestanden", "Bestanden", "files", files], ["shares", "Shares", "share", shares]]],
  ["Beheer", [["gebruikers", "Gebruikers", "users", users], ["updates", "Updates", "sync", updates], ["instellingen", "Instellingen", "settings", settings],
    ["terminal", "Terminal", "terminal", terminal], ["logboek", "Logboek", "log", log]]],
];
const PAGES = new Map(MENU.flatMap(([, items]) => items).map(([id, label, , page]) => [id, { label, page, menu: id }]));
PAGES.set("app", { label: "Apps", page: editor, menu: "apps" });

const root = document.getElementById("root");

// --- Inloggen ---

function login(session) {
  const user = h("input", { name: "user", placeholder: "Gebruikersnaam", "aria-label": "Gebruikersnaam", autocomplete: "username", autocapitalize: "off", required: true });
  const password = h("input", { name: "password", type: "password", placeholder: "Wachtwoord", "aria-label": "Wachtwoord", autocomplete: "current-password", required: true });
  const error = h("div", { class: "small bad", role: "alert", hidden: true });
  const submit = h("button", { class: "btn pri", type: "submit" }, "Inloggen");
  const send = async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try { await api("/api/login", { user: user.value, password: password.value }); await start(); }
    catch (e) { error.textContent = e.message; error.hidden = false; submit.disabled = false; password.select(); }
  };
  fill(root, h("div", { class: "login" },
    h("form", { class: "panel stack", onsubmit: send }, brand(), user, password, error, submit),
    h("div", { class: "under" }, `v${session.version}`, modeChoice(true))));
  user.focus();
}

// --- Het raam ---

// Zoeken in het menu werkt op de open pagina als die kan filteren, anders op Apps.
function createSearch() {
  let listener = null, starting = false;
  const input = h("input", { type: "search", placeholder: "Zoek een app", "aria-label": "Zoek een app", autocomplete: "off", spellcheck: "false" });
  input.addEventListener("input", () => { if (listener) listener(); else { starting = true; location.hash = "#/apps"; } });
  return {
    input,
    get text() { return input.value.trim().toLowerCase(); },
    // Voor pagina's met een lijst. placeholder zegt wat er doorzocht wordt.
    watch(work, placeholder = "Zoek een app") { listener = work; input.placeholder = placeholder; input.setAttribute("aria-label", placeholder); },
    // Bij een andere pagina begint het zoeken opnieuw, behalve als het zoeken zelf daarheen leidde. Geeft terug of dat zo is.
    leave() {
      const kept = starting;
      listener = null;
      starting = false;
      if (!kept) input.value = "";
      input.placeholder = "Zoek een app";
      input.setAttribute("aria-label", "Zoek een app");
      return kept;
    },
  };
}

// Vak linksonder met de server: hoe lang hij aan staat en, na een klik, afsluiten en herstarten.
function serverBox(host) {
  const uptime = h("small", {}, "\u00a0"), power = h("div", { class: "power" });
  const box = h("details", { class: "server" }, h("summary", { "aria-label": `${host}: afsluiten en herstarten` }, h("span", {}, h("b", {}, host), uptime), icon("chevron")), power);
  const item = (symbol, label, title, run) => h("button", { type: "button", title, onclick: () => { box.open = false; run(); } }, icon(symbol), label);
  box.addEventListener("toggle", () => { if (box.open) box.scrollIntoView({ block: "nearest" }); });
  addEventListener("pointerdown", (e) => { if (box.open && !box.contains(e.target)) box.open = false; });
  return {
    el: box,
    update({ uptime: seconds, shutdown: planned }, refresh) {
      uptime.textContent = planned ? `Sluit af om ${clock(new Date(planned * 1000))}` : `${since(seconds)} aan`;
      fill(power,
        planned ? item("close", "Annuleer", "Gepland afsluiten annuleren", () => attempt(async () => { await api("/api/power", { what: "cancel" }); await refresh(); }, "Afsluiten geannuleerd")) : null,
        item("power", "Afsluiten", "Server afsluiten", shutdown),
        item("clock", "Later", "Uitgesteld afsluiten", () => later(refresh)),
        item("restart", "Herstarten", "Server herstarten", restart));
    },
  };
}
function later(refresh) {
  const delay = h("select", { "aria-label": "Afsluiten over" }, [[15, "15 minuten"], [30, "30 minuten"], [60, "1 uur"], [120, "2 uur"], [240, "4 uur"]]
    .map(([value, text]) => h("option", { value, selected: value === 60 }, text)));
  dialog("Uitgesteld afsluiten", h("div", { class: "stack" }, h("div", { class: "soft" }, "Alle apps en shares zijn daarna niet meer bereikbaar."),
    h("label", { class: "field" }, h("span", {}, "Afsluiten over"), delay)), (close) => [
    button("Annuleren", close),
    button("Inplannen", async () => {
      if (await attempt(async () => { await api("/api/power", { what: "later", minutes: Number(delay.value) }); await refresh(); }, "Afsluiten gepland")) close();
    }, { kind: "pri" })]);
}

// Eén gemiste controle zegt nog niets; bij de tweede verschijnt de melding, met de tijd van de laatste gegevens.
function watchConnection(bar) {
  let missed = 0, seen = new Date();
  return async () => {
    if (await alive()) { missed = 0; seen = new Date(); bar.hidden = true; return; }
    if (++missed < 2) return;
    dropReads();
    fill(bar, h("b", {}, "Geen verbinding met de server. "), h("span", { class: "soft" }, `Gegevens van ${clock(seen)}.`));
    bar.hidden = false;
  };
}

function shell(session) {
  const search = createSearch(), server = serverBox(session.host);
  const offline = h("div", { class: "note warn offline", role: "status", hidden: true });
  const warnings = h("div", { class: "notes" }), view = h("div", { class: "page" });
  const where = h("b", {}), counts = {}, links = {};
  const item = ([id, label, symbol]) => links[id] = h("a", { class: "item", href: `#/${id}` }, icon(symbol), label, counts[id] = h("span", { class: "count", hidden: true }));
  const logout = h("button", { type: "button", class: "item", onclick: async () => { if (await attempt(() => api("/api/logout", {}))) start(); } }, icon("logout"), "Uitloggen");
  const open = h("button", { type: "button", class: "sq menu-button", "aria-label": "Menu", "aria-expanded": "false", onclick: () => toggle(!app.classList.contains("open")) }, icon("menu"));
  const app = h("div", { class: "app" }, brand(),
    h("header", { class: "top" }, open,
      h("button", { type: "button", class: "sq hide", title: "Terug", "aria-label": "Terug", onclick: () => history.back() }, icon("left")),
      h("button", { type: "button", class: "sq hide", title: "Vooruit", "aria-label": "Vooruit", onclick: () => history.forward() }, icon("right")),
      h("div", { class: "crumbs" }, h("span", { class: "hide" }, session.host), h("span", { class: "hide" }, "›"), where),
      h("span", { class: "grow" }), h("a", { class: "sq round", href: "#/logboek", title: "Logboek", "aria-label": "Logboek" }, icon("bell"))),
    h("nav", { class: "side", "aria-label": "Menu" },
      h("form", { class: "search", role: "search", onsubmit: (e) => { e.preventDefault(); toggle(false); } }, icon("search"), search.input),
      MENU.map(([group, items]) => [h("div", { class: "label" }, group), items.map(item)]),
      h("div", { class: "label" }, "Account"), logout, server.el),
    h("main", { class: "main" }, offline, warnings, view));
  const toggle = (on) => { app.classList.toggle("open", on); open.setAttribute("aria-expanded", String(on)); };
  fill(root, app);

  async function status() {
    const data = await api("/api/status");
    server.update(data, status);
    const count = { apps: data.apps, updates: (data.update ? 1 : 0) + (data.system ? 1 : 0) };
    for (const [id, value] of Object.entries(count)) { counts[id].textContent = value; counts[id].hidden = !value; }
    fill(warnings, data.warnings.map((w) => h("a", { class: "note warn line", href: w.link }, h("span", { class: "grow" }, w.tekst), h("span", { class: "link" }, "Bekijken"))));
  }

  function route() {
    const [id, ...rest] = location.hash.replace(/^#\//, "").split("/");
    const { label, page, menu } = PAGES.get(id) || PAGES.get("dashboard");
    document.querySelectorAll("dialog").forEach((d) => d.close());   // sluiten verbreekt ook een open terminal
    document.querySelector(".menu")?.remove();
    const searching = search.leave();
    if (!searching) toggle(false);   // wie op een telefoon zoekt, houdt het menu met het zoekveld open
    warnings.hidden = menu === "dashboard";   // daar staan ze al onder Aandacht
    where.textContent = label;
    for (const [name, link] of Object.entries(links)) { link.classList.toggle("on", name === menu); link.ariaCurrent = name === menu ? "page" : null; }
    const place = h("div", { class: "page" });
    fill(view, place);
    if (!searching) scrollTo(0, 0);
    attempt(() => page(place, rest.map(decodeURIComponent), { session, search, refreshStatus: status }));
  }
  window.onhashchange = route;
  route();
  status().catch(() => { /* volgt vanzelf opnieuw */ });
  every(offline, 4000, watchConnection(offline));
  every(offline, 30000, status);
}

// --- Start ---

async function start() {
  let session;
  try { session = await api("/api/session"); }
  catch (error) { fill(root, h("div", { class: "login" }, error.message)); setTimeout(start, 3000); return; }
  document.title = `${session.host} · clearOS`;
  window.onhashchange = null;
  if (!session.user) login(session);
  else if (session.setup) setup(root, start);
  else shell(session);
}
start();

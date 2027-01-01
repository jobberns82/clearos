// Bouwstenen van de schermen: koppen, panelen, tabellen, knoppen, vensters en meldingen.
import { h, fill } from "./dom.js";
import { icon } from "./icons.js";
import { api } from "./api.js";

// --- Opmaak ---

export const brand = () => h("div", { class: "brand" }, h("span", { class: "mark" }, icon("drop")), h("span", {}, h("span", { class: "thin" }, "clear"), "OS"));
export const backLink = (href, label) => h("a", { class: "btn", href }, icon("left"), label);

// Kop van een pagina. De titel en ondertitel zijn later te wijzigen.
export function head(title, sub, ...actions) {
  const name = h("h1", {}, title), under = h("p", { hidden: !sub }, sub);
  const el = h("div", { class: "head" }, h("div", { class: "grow" }, name, under), actions);
  return { el, title: (text) => { name.textContent = text; }, sub: (text) => { under.textContent = text; under.hidden = !text; } };
}

export const panel = (title, content, ...actions) => h("section", { class: "panel" },
  title || actions.length ? h("div", { class: "panel-head" }, h("h2", { class: "grow" }, title), actions) : null, content);

// Tabel met een vaste kolomindeling. cols: breed scherm, mobile: telefoon. Cellen met class x vallen daar weg.
export function table(cols, mobile, header = null) {
  const rows = h("div", { class: "rows" });
  const top = header && h("div", { class: "tr th" }, header.map((cell) => (cell instanceof Node ? cell : h("span", {}, cell))));
  return { el: h("div", { class: "table", style: `--cols:${cols};--mcols:${mobile}` }, top, rows), rows, top };
}
export const row = (...cells) => h("div", { class: "tr" }, cells);
export const rowLink = (href, ...cells) => h("a", { class: "tr", href }, cells);
export const wide = (...content) => h("span", { class: "x" }, content);
export const actions = (...buttons) => h("span", { class: "acts" }, buttons);
export const emptyRow = (text) => h("div", { class: "tr free soft" }, text);
// Lijst van omschrijving en waarde; lege waarden vallen weg.
export function facts(rows) {
  const list = table("minmax(0, 1fr) minmax(0, 2fr)", "minmax(0, 2fr) minmax(0, 3fr)");
  fill(list.rows, rows.filter((r) => r && r[1] !== null && r[1] !== undefined && r[1] !== "").map(([name, value]) =>
    h("div", { class: "tr" }, h("span", { class: "soft" }, name), h("span", { class: "text" }, value))));
  return list.el;
}

export const meter = (percent) => h("div", { class: `bar${percent >= 90 ? " full" : ""}`, title: `${Math.round(percent)}%` }, h("i", { style: `width:${Math.min(100, percent)}%` }));
export const state = (kind, text) => h("span", { class: `state ${kind}` }, text);

// Een vaste kleur per naam, voor het vakje met de eerste letter.
const hue = (name) => [...name].reduce((sum, c) => (sum * 31 + c.codePointAt(0)) % 360, 7);
export const avatar = (name, content = name) => h("span", { class: "av", style: `--h:${hue(name)}`, "aria-hidden": "true" }, typeof content === "string" ? [...content][0]?.toUpperCase() : content);
export const named = (picture, text) => h("span", { class: "name" }, picture, h("span", { class: "cut" }, text));

// --- Knoppen ---

// Een knop met een trage actie toont "Bezig…" en is dan uitgeschakeld, zodat je niet twee keer klikt.
// Met update({ label, disabled }) verandert de knop zelf; loopt er nog een actie, dan geldt dat zodra die klaar is.
export function button(label, onclick, { kind = "", symbol, disabled = false, ...extra } = {}) {
  let running = false, shown = false;
  const el = h("button", { type: "button", class: `btn ${kind}`, ...extra, onclick: async (event) => {
    if (running) return;
    running = true;
    draw();
    const slow = setTimeout(() => { shown = true; el.style.minWidth = `${el.offsetWidth}px`; draw(); }, 150);   // een snelle actie hoeft niet te knipperen
    try { await onclick(event); }
    finally { clearTimeout(slow); running = shown = false; el.style.minWidth = ""; draw(); }
  } });
  function draw() {
    el.disabled = running || disabled;
    fill(el, shown ? "Bezig…" : [symbol ? icon(symbol) : null, label]);
  }
  el.update = (next) => { label = next.label ?? label; disabled = next.disabled ?? disabled; draw(); };
  draw();
  return el;
}
export const iconButton = (symbol, label, onclick, extra = {}) =>
  h("button", { type: "button", class: "ib", title: label, "aria-label": label, onclick, ...extra }, icon(symbol));
export const textButton = (label, onclick) => h("button", { type: "button", class: "link", onclick }, label);

// Keuzeknoppen naast elkaar. options: [waarde, tekst of element, uitleg].
export function choices(label, options, current, choose) {
  const box = h("div", { class: "tabs", role: "group", "aria-label": label });
  const draw = () => fill(box, options.map(([value, face, hint]) => {
    const on = current() === value;
    return h("button", { type: "button", class: `tab${on ? " on" : ""}`, "aria-pressed": String(on), title: hint, "aria-label": hint,
      onclick: () => { choose(value); draw(); box.querySelector(".on")?.focus(); } }, face);
  }));
  draw();
  return box;
}
export const modeChoice = (icons) => choices("Licht of donker", [["auto", "Auto", "Volg het systeem"], ["light", icons ? icon("sun") : "Licht", "Licht"], ["dark", icons ? icon("moon") : "Donker", "Donker"]],
  () => window.look.choice, window.look.setMode);

// --- Meldingen ---

export function toast(message, kind = "") {
  const box = document.getElementById("toasts");
  const el = h("div", { class: `toast ${kind}` }, message);
  box.append(el);
  // Een venster ligt boven alles; de meldingen moeten er dus ook boven, anders zie je een fout niet.
  if (box.showPopover) { if (box.matches(":popover-open")) box.hidePopover(); box.showPopover(); }
  setTimeout(() => { el.remove(); if (!box.children.length && box.hidePopover && box.matches(":popover-open")) box.hidePopover(); }, kind ? 7000 : 3000);
}

// Voer een actie uit en toon een fout in gewone taal. Geeft false als het mislukte.
export async function attempt(work, done) {
  try {
    const result = await work();
    if (done) toast(done);
    return result ?? true;
  } catch (error) { toast(error.message, "error"); return false; }
}

// --- Vensters ---

// Waar het laatst is ingedrukt: een venster groeit vanuit die plek.
let pressed = null;
addEventListener("pointerdown", (e) => { pressed = [e.clientX, e.clientY]; }, true);
addEventListener("keydown", () => { pressed = null; }, true);

// buttons: functie die met close de knoppen onderaan maakt. Zonder knoppen sluit het kruisje.
export function dialog(title, content, buttons, { big = false } = {}) {
  const close = () => el.close();
  const remove = async () => { await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)); el.remove(); };   // na het uitfaden
  const el = h("dialog", { class: big ? "wide" : null, "aria-label": title, onclose: remove },
    h("div", { class: "title" }, h("h2", {}, title), iconButton("close", "Sluiten", close)), content,
    buttons ? h("div", { class: "end" }, buttons(close)) : null);
  // Een klik naast het venster sluit het, maar alleen als het indrukken daar ook begon (niet na het selecteren van tekst).
  let outside = false;
  el.addEventListener("pointerdown", (e) => { outside = e.target === el && !within(el, e); });
  el.addEventListener("click", (e) => { if (outside && e.target === el && !within(el, e)) close(); });
  document.body.append(el);
  el.showModal();
  if (pressed) {
    const box = el.getBoundingClientRect();
    el.style.setProperty("--from", `${pressed[0] - box.left}px ${pressed[1] - box.top}px`);
  }
  return { el, close };
}
const within = (el, e) => { const b = el.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };

export const confirm = (title, text, label, work) => dialog(title, h("div", { class: "soft" }, text), (close) => [
  button("Annuleren", close),
  button(label, async () => { if (await attempt(work)) close(); }, { kind: "danger" })]);

// Klein formulier in een venster. Een veld: { name, label, type, value }; type checkbox geeft waar of niet waar.
export function ask(title, fields, label, submit, { text, kind = "pri" } = {}) {
  const inputs = {};
  const lines = fields.map(({ name, label: caption, type = "text", value = "" }) => {
    if (type === "checkbox") return h("label", { class: "check" }, inputs[name] = h("input", { type, name }), caption);
    inputs[name] = h("input", { type, name, value, autocomplete: type === "password" ? "new-password" : "off", autocapitalize: "off", spellcheck: "false" });
    return h("label", { class: "field" }, h("span", {}, caption), inputs[name]);
  });
  const send = button(label, () => go(), { kind, type: "submit" });
  let busy = false;
  const go = async () => {
    if (busy) return;
    busy = true;
    const values = Object.fromEntries(Object.entries(inputs).map(([name, i]) => [name, i.type === "checkbox" ? i.checked : i.value]));
    try { if (await attempt(() => submit(values))) close(); } finally { busy = false; }
  };
  const { el, close } = dialog(title, h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); go(); } },
    text ? h("div", { class: "soft" }, text) : null, lines,
    h("div", { class: "end" }, button("Annuleren", () => close()), send)));
  el.querySelector("form input")?.focus();
}

// Menu bij een knop. items: [icoon, tekst, actie].
export function menu(anchor, items) {
  document.querySelector(".menu")?.remove();
  const close = () => { el.remove(); for (const type of ["pointerdown", "keydown", "scroll"]) removeEventListener(type, away, true); };
  const away = (e) => { if (e.type === "keydown" ? e.key === "Escape" : e.type === "scroll" || !el.contains(e.target)) close(); };
  const el = h("div", { class: "menu", role: "menu" }, items.filter(Boolean).map(([symbol, label, run]) =>
    h("button", { type: "button", role: "menuitem", onclick: () => { close(); run(); } }, icon(symbol), label)));
  document.body.append(el);
  const spot = anchor.getBoundingClientRect();
  el.style.top = `${Math.max(8, Math.min(spot.bottom + 4, innerHeight - el.offsetHeight - 8))}px`;
  el.style.left = `${Math.max(8, Math.min(spot.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.querySelector("button").focus({ preventScroll: true });
  for (const type of ["pointerdown", "keydown", "scroll"]) addEventListener(type, away, true);
}

// --- Onderdelen die op meer pagina's voorkomen ---

// Voortgang van een achtergrondtaak. Klaar zonder bijzonderheden hoeft niemand te lezen; bezig en mislukt wel.
export function jobNote(job, clear) {
  if (!job || (job.status === "klaar" && !job.meldingen.length)) return null;
  const text = { bezig: "bezig…", klaar: "klaar", mislukt: job.fout }[job.status];
  return h("div", { class: `note${job.status === "mislukt" ? " bad" : ""}` },
    h("div", { class: "wrap" }, h("span", {}, `${job.titel}: ${text}`), textButton("Uitvoer", () => showOutput(job)),
      clear && job.status !== "bezig" ? textButton("Sluiten", () => attempt(clear)) : null),
    job.meldingen.map((m) => h("div", { class: "soft" }, m)));
}
const showOutput = (job) => attempt(async () => {
  const { lines } = await api(`/api/jobs/output?key=${encodeURIComponent(job.key)}`);
  showText(job.titel, lines.join("\n") || "Nog geen uitvoer");
});
export function showText(title, text) {
  const pre = h("pre", { class: "term" }, text);
  dialog(title, pre, null, { big: true });
  pre.scrollTop = pre.scrollHeight;
}

// Hulppakket dat nog ontbreekt, met een knop om het te installeren.
export const missing = (text, what, done) => h("div", { class: "note" }, h("div", { class: "wrap" }, h("span", {}, text),
  textButton("Installeren", () => attempt(async () => { await api("/api/install", { what }); done?.(); }, "Installeren gestart"))));

export function pickFolder(start, choose) {
  let path = start?.startsWith("/") ? start : "/", loading = null;
  const where = h("div", { class: "soft" }, path), list = table("minmax(0, 1fr)", "minmax(0, 1fr)");
  const go = (next) => { loading = open(next); };
  const line = (symbol, text, next) => h("button", { type: "button", class: "tr", style: "width:100%;text-align:left", onclick: () => go(next) }, h("span", { class: "name" }, icon(symbol), text));
  async function open(next) {
    try {
      const data = await api(`/api/files?path=${encodeURIComponent(next)}`);
      path = data.path;
      where.textContent = path;
      fill(list.rows, path === "/" ? null : line("up", "Map omhoog", path.slice(0, path.lastIndexOf("/")) || "/"),
        data.entries.filter((e) => e.dir).map((e) => line("folder", e.name, `${path === "/" ? "" : path}/${e.name}`)));
    } catch (error) { if (next === "/") toast(error.message, "error"); else await open("/"); }   // een pad dat niet bestaat: begin bovenaan
  }
  dialog("Kies een map", h("div", { class: "stack" }, where, h("div", { class: "scroll" }, list.el)), (close) => [
    button("Annuleren", close),
    button("Kies deze map", async () => { await loading; if (path === "/") return toast("Open eerst een map"); close(); choose(path); }, { kind: "pri" })]);   // wacht op de map die net is aangeklikt
  go(path);
}

// Bestanden: bladeren, map maken, kopiëren, knippen, plakken en verwijderen.
import { h, every, fill } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { bytes, day, plural } from "../format.js";
import { ask, attempt, button, confirm, emptyRow, head, iconButton, jobNote, panel, table, toast, wide } from "../ui.js";

let clipboard = null;   // { sources, move }: blijft staan als je naar een andere pagina gaat

export default async function files(page, [start]) {
  let path = start || "/", seen = "";
  const selected = new Set();
  const full = (name) => `${path === "/" ? "" : path}/${name}`;
  const create = button("Map maken", () => ask("Map maken", [{ name: "name", label: "Naam" }], "Maken", async ({ name }) => { await api("/api/files/folder", { path, name }); await draw(); }), { symbol: "folder" });
  const top = head("Bestanden", "\u00a0", create), notes = h("div", { class: "notes" });
  const list = table("16px minmax(0, 1fr) 90px 90px", "16px minmax(0, 1fr)", ["", "Naam", wide("Grootte"), wide("Gewijzigd")]);
  const up = iconButton("up", "Map omhoog", () => open(path.slice(0, path.lastIndexOf("/")) || "/"));
  const copy = button("Kopiëren", () => take(false), { kind: "sm" }), cut = button("Knippen", () => take(true), { kind: "sm" });
  const paste = button("Plakken", () => put(), { kind: "sm" }), remove = button("Verwijderen", drop, { kind: "sm" });
  const contents = panel("Inhoud", list.el, up, copy, cut, paste, remove), title = contents.querySelector("h2");
  page.append(top.el, notes, contents);

  function bar() {
    const inside = path !== "/";
    title.textContent = selected.size ? `${selected.size} geselecteerd` : "Inhoud";
    up.disabled = !inside;
    create.update({ disabled: !inside });
    for (const b of [copy, cut, remove]) b.update({ disabled: !selected.size });
    paste.update({ disabled: !clipboard || !inside, label: clipboard ? `Plakken (${clipboard.sources.length})` : "Plakken" });
  }
  function take(move) {
    clipboard = { sources: [...selected].map(full), move };
    toast(`${plural(selected.size, "item", "items")} ${move ? "geknipt" : "gekopieerd"}. Open een map en plak.`);
    bar();
  }
  // Een nieuwe taak staat meteen in beeld, ook als de vorige net zo afliep.
  const watch = () => { seen = ""; return poll(); };
  const put = () => attempt(async () => {
    await api("/api/files/paste", { path, ...clipboard });
    if (clipboard.move) clipboard = null;
    bar();
    await watch();
  });
  function drop() {
    const sources = [...selected].map(full), what = sources.length === 1 ? [...selected][0] : plural(sources.length, "item", "items");
    confirm("Verwijderen?", `${what} wordt definitief verwijderd. Dit kan niet ongedaan worden gemaakt.`, "Verwijderen", async () => {
      await api("/api/files/delete", { sources });
      if (clipboard) clipboard.sources = clipboard.sources.filter((s) => !sources.includes(s));
      if (!clipboard?.sources.length) clipboard = null;
      bar();
      await watch();
    });
  }

  async function draw() {
    const data = await api(`/api/files?path=${encodeURIComponent(path)}`);
    path = data.path;
    selected.clear();
    top.sub(path);
    fill(list.rows, data.entries.length ? data.entries.map(line) : emptyRow("Lege map"));
    bar();
  }
  function line(entry) {
    const tick = h("input", { type: "checkbox", "aria-label": `${entry.name} selecteren`, disabled: path === "/", onchange: () => {
      if (tick.checked) selected.add(entry.name); else selected.delete(entry.name);
      el.classList.toggle("sel", tick.checked);
      bar();
    } });
    const face = [icon(entry.dir ? "folder" : "files"), h("span", { class: "cut" }, entry.name)];
    const el = h("div", { class: "tr" }, tick,
      entry.dir ? h("button", { type: "button", class: "name", onclick: () => open(full(entry.name)) }, face) : h("span", { class: "name" }, face),
      wide(entry.dir ? "" : bytes(entry.size)), wide(entry.mtime ? day(entry.mtime) : ""));
    return el;
  }
  // Het adres gaat mee, zodat terug en verversen op dezelfde map uitkomen.
  const open = (next) => { location.hash = next === "/" ? "#/bestanden" : `#/bestanden/${encodeURIComponent(next)}`; };

  async function poll() {
    const job = (await api("/api/jobs")).jobs.bestanden, now = job?.status || "";
    if (now === seen) return;
    seen = now;
    const clear = async () => { await api("/api/jobs/clear", { key: "bestanden" }); seen = ""; fill(notes); };
    fill(notes, jobNote(job, clear));
    if (now === "klaar") await clear();
    // Alleen verversen als een taak net afgelopen is; anders raak je steeds je selectie kwijt.
    if (now === "klaar" || now === "mislukt") await draw();
  }
  bar();   // zonder selectie zijn de knoppen meteen uit
  await draw();
  await poll();
  every(page, 1000, poll);
}

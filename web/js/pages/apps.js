// Alle apps: openen, volgorde slepen, en bijwerken met een regel per update boven de tegels.
import { h, every, fill, renew } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { actions, attempt, button, confirm, head, jobNote, named, panel, row, table, textButton, toast, wide } from "../ui.js";
import { act, picture } from "./app-actions.js";
import { sortable, tile } from "./app-tile.js";

const version = ([now, next]) => (!next ? "Nieuwe versie" : !now ? next : now === next ? `${next}, vernieuwd` : `${now} → ${next}`);

export default async function apps(page, _rest, { search, refreshStatus }) {
  const top = head("Apps", "\u00a0", button("Zoek updates", look, { symbol: "restart" }), h("a", { class: "btn pri", href: "#/app" }, icon("plus"), "App toevoegen"));
  const notes = h("div", { class: "notes" }), tiles = h("div", { class: "tiles" }), empty = h("div", { class: "soft", hidden: true });
  const fresh = table("2fr 3fr 130px", "minmax(0, 1fr) 130px", ["App", wide("Versie"), ""]);
  const all = button("Alles bijwerken", async () => { await attempt(() => api("/api/app-updates/all", {})); await draw(); }, { kind: "pri sm" });
  const updates = panel("Updates", fresh.el, all);
  updates.hidden = true;
  page.append(top.el, notes, updates, tiles, empty);
  const dragging = sortable(tiles, (names) => attempt(() => api("/api/apps/order", { names })));
  let data = null, updating = new Set();

  async function draw() {
    const next = await api("/api/apps");
    if (dragging()) return;   // pas na het ophalen kijken: het slepen kan intussen begonnen zijn
    data = next;
    paint();
  }
  const busy = (app) => data.jobs[`app:${app.name}`]?.status === "bezig" || data.wacht.includes(app.name);

  function paint() {
    const on = data.apps.filter((a) => a.state !== "uit").length;
    top.sub(data.apps.length ? `${on} aan, ${data.apps.length - on} uit` : "");
    const waiting = data.apps.filter((a) => a.update);
    for (const app of data.apps) if (updating.has(app.name) && !app.update && !busy(app)) { toast(`${app.title} is bijgewerkt`); attempt(refreshStatus); }
    updating = new Set(waiting.filter(busy).map((a) => a.name));
    updates.hidden = !waiting.length;
    all.hidden = waiting.length < 2 || waiting.every(busy);
    renew(fresh.rows, waiting.map((app) => ({ app, job: data.jobs[`app:${app.name}`]?.status, queued: data.wacht.includes(app.name) })), { key: ({ app }) => app.name, make: updateRow });
    paintNotes();
    const shown = data.apps.filter((a) => `${a.title} ${a.name}`.toLowerCase().includes(search.text));
    // Versies en controles staan niet op de tegel, dus een wijziging daarvan laat hem met rust.
    renew(tiles, shown.map(({ name, title, url, port, logo, state, update }) => ({ name, title, url, port, logo, state, update })), { key: (a) => a.name, make: (a) => tile(a, { edit: true }) });
    empty.hidden = !!shown.length;
    empty.textContent = data.apps.length ? "Geen app gevonden." : "Nog geen apps. Kies App toevoegen en plak een compose.";
  }

  function updateRow({ app, job, queued }) {
    const action = job === "bezig" ? h("span", { class: "soft" }, "Bezig…") : queued ? h("span", { class: "soft" }, "Wacht op de vorige")
      : button(job === "mislukt" ? "Opnieuw" : "Bijwerken", async () => { await act(app.name, "update"); await draw(); }, { kind: "sm" });
    return row(named(picture(app), app.title), wide(job === "mislukt" ? h("span", { class: "bad" }, "Bijwerken mislukt") : version(app.versie)), actions(action));
  }

  function paintNotes() {
    const jobs = Object.values(data.jobs).filter((j) => j.key.startsWith("app") && !(j.status === "bezig" && updating.has(j.key.slice(4))));
    const clear = (job) => async () => { await api("/api/jobs/clear", { key: job.key }); await draw(); };
    const outside = data.apps.flatMap((app) => app.outside.map((o) => ({ app, ...o })));
    const facts = JSON.stringify([jobs, outside]);
    if (notes.facts === facts) return;
    notes.facts = facts;
    fill(notes, jobs.map((job) => jobNote(job, clear(job))), outside.map(({ app, pad, uid, gid }) => h("div", { class: "note warn" }, h("div", { class: "wrap" },
      h("span", {}, `${app.title} kan niet schrijven in ${pad}.`),
      textButton("Eigenaar aanpassen", () => confirm("Eigenaar aanpassen?", `Alles in ${pad} krijgt eigenaar ${uid}:${gid}, zodat ${app.title} er kan schrijven. De inhoud verandert niet.`, "Aanpassen",
        async () => { await api(`/api/apps/${app.name}/give`, { path: pad }); await draw(); }))))));
  }

  // Zoeken gebeurt op de server. Elke halve seconde kijken of het klaar is, zodat een update meteen verschijnt.
  async function searched(body) {
    await api("/api/app-updates/check", body);
    for (;;) {
      await draw();
      if (!data?.zoekt || !page.isConnected) return;
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  async function look() {
    if (!await attempt(() => searched({}))) return;
    attempt(refreshStatus);
    const unknown = data.apps.filter((a) => a.controle);
    if (unknown.length) toast(`Niet te controleren: ${unknown.map((a) => `${a.title} (${a.controle})`).join(", ")}`, "error");
    else if (!data.apps.some((a) => a.update)) toast("Alle apps zijn actueel");
  }

  search.watch(() => { if (data && !dragging()) paint(); });   // vóór het ophalen: wie dan al typt, zoekt gewoon door
  await draw();
  every(page, 2500, draw);
  searched({ open: true }).catch(() => { /* de knop meldt fouten, dit gebeurt vanzelf */ });
}

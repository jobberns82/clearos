// Updates van clearOS zelf en van het systeem. App-updates staan op de pagina Apps.
import { h, every, fill } from "../dom.js";
import { api } from "../api.js";
import { plural } from "../format.js";
import { attempt, button, dialog, head, jobNote, panel, row, table, toast } from "../ui.js";

// Na bijwerken of terugdraaien wachten tot de nieuwe versie antwoordt.
function waitFor(version) {
  dialog("Bijwerken", h("div", { class: "soft" }, `clearOS ${version} wordt geïnstalleerd. Deze pagina laadt daarna vanzelf opnieuw.`));
  let tries = 0;
  const poll = async () => {
    try { if ((await api("/api/session")).version === version) return location.reload(); } catch { /* de dienst herstart */ }
    if (++tries > 150) return toast("Het bijwerken duurt te lang. Kijk in het logboek.", "error");
    setTimeout(poll, 2000);
  };
  setTimeout(poll, 2000);
}
const release = (version, text, label, path) => dialog(`clearOS ${version}`, h("pre", { style: "font-family:inherit" }, text), (close) => [button("Annuleren", close),
  button(label, async () => { if (await attempt(() => api(path, { version }))) { close(); waitFor(version); } }, { kind: "pri" })]);

const line = (text, ...controls) => h("div", { class: "wrap" }, h("span", { class: "grow" }, text), controls);

export default async function updates(page, _rest, { refreshStatus }) {
  const own = h("div", { class: "stack" }), system = h("div", { class: "stack" }), notes = h("div", { class: "notes" });
  const search = button("Zoeken", async () => { await attempt(() => api("/api/updates/refresh", {})); await attempt(() => draw(true)); }, { symbol: "restart" });
  page.append(head("Updates", "", search).el, notes, panel("clearOS", own), panel("Systeem", system));
  let busy = false, shown = "";
  async function draw(fresh = false) {
    const data = await api(`/api/updates${fresh ? "?fresh=1" : ""}`), facts = JSON.stringify(data);
    if (facts === shown) return;   // niets nieuws: een geopende keuzelijst blijft staan
    shown = facts;
    const was = busy, { current, new: next, previous, older, problem } = data.clearos;
    busy = data.job?.status === "bezig";
    if (was && data.job?.status === "klaar") { toast(`${data.job.titel}: klaar`); attempt(refreshStatus); }
    fill(notes, busy || data.job?.status === "mislukt" ? jobNote(data.job) : null);
    const versions = older.length ? older : previous ? [previous] : [];
    const pick = h("select", { "aria-label": "Oudere versie", style: "width:110px" }, versions.map((v) => h("option", { value: v, selected: v === previous }, v)));
    fill(own, line(next ? `Versie ${next.version} staat klaar (je hebt ${current})` : `Versie ${current}${problem ? `. ${problem}` : " is actueel"}`,
      next ? button("Bekijken", () => release(next.version, next.notes || "Geen toelichting", "Bijwerken", "/api/updates/clearos"), { kind: "sm pri" }) : null),
    versions.length ? line("Terug naar een oudere versie", pick, button("Terugdraaien", () => release(pick.value, `clearOS gaat terug naar ${pick.value}. Apps en gegevens blijven staan.`, "Terugdraaien", "/api/updates/rollback"), { kind: "sm" })) : null);
    const list = table("2fr 3fr", "minmax(0, 1fr) minmax(0, 1fr)", ["Pakket", "Versie"]);
    fill(list.rows, data.system.map((p) => row(h("span", {}, p.name), h("span", { class: "soft" }, `${p.old} → ${p.new}`))));
    fill(system, line(data.system.length ? `${plural(data.system.length, "pakket kan", "pakketten kunnen")} bijgewerkt worden` : "Geen updates bekend",
      data.system.length ? button("Installeren", () => attempt(async () => { await api("/api/updates/system", {}); await draw(); }), { kind: "sm pri", disabled: busy }) : null),
    data.system.length ? list.el : null);
  }
  await draw();
  every(page, 3000, () => draw());
}

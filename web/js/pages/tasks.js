// Taakbeheer: alle processen. De server leest ze alleen zolang deze pagina open is.
import { h, every } from "../dom.js";
import { api } from "../api.js";
import { bytes, percent, plural } from "../format.js";
import { actions, attempt, avatar, backLink, button, dialog, head, iconButton, named, panel, row, wide } from "../ui.js";
import { sortedTable } from "./sorted-table.js";

export default async function tasks(page, { search }) {
  const top = head("Taakbeheer", "\u00a0", backLink("#/monitor", "Monitor"));
  const list = sortedTable("2fr 1fr 1fr 1fr 32px", "minmax(0, 1fr) 74px 60px 32px", [["name", "Naam"], ["cpu", "Processor"], ["mem", "Geheugen"], ["user", "Gebruiker", "x"], [null, ""]], {
    key: (p) => `${p.pid}:${p.start}`,   // een nummer wordt hergebruikt, samen met de begintijd niet
    make: (p) => {
      const line = row(named(wide(avatar(p.name)), p.name), h("span", { class: "num" }, percent(p.cpu)), h("span", { class: "num" }, bytes(p.mem)), wide(p.user), actions(iconButton("close", `${p.name} beëindigen`, () => stop(p))));
      line.title = `PID ${p.pid}: ${p.cmd}`;
      return line;
    },
  });
  page.append(top.el, panel("Processen", list.el));
  let all = [];
  const draw = () => {
    const found = all.filter((p) => `${p.name} ${p.user} ${p.pid} ${p.cmd}`.toLowerCase().includes(search.text));
    top.sub(plural(found.length, "proces", "processen"));
    list.update(found, "Geen processen gevonden");
  };
  const load = async () => { all = (await api("/api/monitor/processes")).processes; draw(); };
  search.watch(draw, "Zoek een proces");
  await load();
  every(page, 5000, load);
}

function stop(p) {
  const hard = h("input", { type: "checkbox" });
  dialog("Proces beëindigen?", h("div", { class: "stack" },
    h("div", { class: "soft" }, `${p.name} (PID ${p.pid}) krijgt de vraag te stoppen. Niet opgeslagen werk van dit proces gaat verloren.`),
    p.system ? h("div", {}, "Dit proces hoort bij het systeem of bij een container. Beëindigen kan de server of een app verstoren.") : null,
    h("label", { class: "check" }, hard, "Geforceerd: direct stoppen, zonder iets op te ruimen")), (close) => [
    button("Annuleren", close),
    button("Beëindigen", async () => { if (await attempt(() => api("/api/monitor/stop", { pid: p.pid, start: p.start, hard: hard.checked }), "Verzoek verstuurd")) close(); }, { kind: "danger" })]);
}

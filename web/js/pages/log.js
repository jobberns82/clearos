import { h, fill } from "../dom.js";
import { api } from "../api.js";
import { moment } from "../format.js";
import { emptyRow, head, panel, table, wide } from "../ui.js";

export default async function log(page) {
  const list = table("130px 110px minmax(0, 1fr)", "74px minmax(0, 1fr)", ["Tijd", wide("Soort"), "Tekst"]);
  page.append(head("Logboek", "Laatste 1000 regels").el, panel("Gebeurtenissen", list.el));
  const { entries } = await api("/api/log");
  fill(list.rows, entries.length ? entries.map((e) => h("div", { class: "tr" }, h("span", { class: "num soft text" }, moment(e.tijd)), wide(e.soort),
    h("span", { class: `text${e.niveau === "fout" ? " bad" : ""}` }, e.tekst))) : emptyRow("Nog geen regels"));
}

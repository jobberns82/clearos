// Tabel die op elke kolom te sorteren is. Rijen blijven staan terwijl hun cijfers veranderen.
import { h, fill, renew } from "../dom.js";
import { emptyRow, table } from "../ui.js";

const TEXT = new Set(["name", "user", "state"]);   // tekst begint bij A, cijfers bij de hoogste

export function sortedTable(cols, mobile, columns, { key, make }) {
  let sort = { key: "cpu", down: true }, items = [], empty = "";
  const buttons = columns.map(([id, label, kind]) => ({ id, label, el: h("button", { type: "button", onclick: () => choose(id) }, label), kind }));
  const box = table(cols, mobile, buttons.map(({ id, el, kind }) => h("span", { class: kind || null }, id ? el : null)));
  const choose = (id) => { sort = sort.key === id ? { key: id, down: !sort.down } : { key: id, down: !TEXT.has(id) }; draw(); };
  const compare = (a, b) => (typeof a[sort.key] === "string" ? a[sort.key].localeCompare(b[sort.key]) : a[sort.key] - b[sort.key]) * (sort.down ? -1 : 1)
    || b.mem - a.mem || a.name.localeCompare(b.name);   // gelijk: meeste geheugen eerst

  function draw() {
    for (const { id, label, el } of buttons) el.textContent = id === sort.key ? `${label} ${sort.down ? "↓" : "↑"}` : label;
    if (!items.length) { box.rows.drawn = null; return fill(box.rows, emptyRow(empty)); }
    renew(box.rows, [...items].sort(compare), { key, make, live: true });
  }
  return { el: box.el, update(next, text) { items = next; empty = text; draw(); } };
}

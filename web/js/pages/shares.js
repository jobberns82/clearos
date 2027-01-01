// Gedeelde mappen in het netwerk (Samba).
import { h, every, fill, renew } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { actions, attempt, button, confirm, dialog, emptyRow, head, iconButton, jobNote, missing, named, panel, pickFolder, row, table, textButton, wide } from "../ui.js";
import { sharePassword } from "./users.js";

const access = (s) => [...s.write.map((u) => `${u}: schrijven`), ...s.read.map((u) => `${u}: lezen`)].join(", ");

export default async function shares(page) {
  let data = null;
  const add = button("Share", () => editShare(data, null, draw), { kind: "pri", symbol: "plus", disabled: true });   // tot de gegevens er zijn
  const notes = h("div", { class: "notes" });
  const list = table("1fr 2fr 2fr 66px", "minmax(0, 1fr) 66px", ["Naam", wide("Map"), wide("Toegang"), ""]);
  const top = head("Shares", "\u00a0", add);
  page.append(top.el, notes, panel("Gedeelde mappen", list.el));
  const remove = (s) => confirm(`Share ${s.name} verwijderen?`, "Alleen de share verdwijnt. De bestanden blijven staan.", "Verwijderen", async () => { await api("/api/shares/delete", { name: s.name }); await draw(); });
  async function draw() {
    data = await api("/api/shares");
    add.update({ disabled: !data.installed });
    top.sub(data.installed ? `Bereikbaar als \\\\${data.host}` : "Nog niet geïnstalleerd");
    fill(notes, !data.installed ? missing("Voor shares is Samba nodig.", "samba", draw) : !data.visible ? missing("De shares zijn niet zichtbaar in het netwerk.", "samba", draw) : null, jobNote(data.job));
    if (!data.shares.length) { list.rows.drawn = null; fill(list.rows, emptyRow("Nog geen shares")); return; }
    renew(list.rows, data.shares, { key: (s) => s.name, make: (s) => row(named(icon("folder"), s.name), wide(s.path), wide(access(s)), actions(
      iconButton("edit", "Wijzigen", () => editShare(data, s, draw)), iconButton("trash", "Share verwijderen", () => remove(s)))) });
  }
  await draw();
  every(page, 3000, async () => { if (!data.installed || !data.visible || data.job?.status === "bezig") await draw(); });
}

// Per gebruiker een keuze. Geeft de rijen en een functie die zegt wie een bepaald recht kreeg.
function rights(data, share, changed = () => {}) {
  const picks = new Map(), list = table("minmax(0, 1fr) auto 170px", "minmax(0, 1fr) 150px");
  for (const user of data.users) {
    const now = share?.write.includes(user) ? "write" : share?.read.includes(user) ? "read" : "";
    const pick = h("select", { "aria-label": `Toegang voor ${user}`, onchange: changed }, [["", "Geen toegang"], ["read", "Lezen"], ["write", "Lezen en schrijven"]].map(([value, text]) => h("option", { value, selected: value === now }, text)));
    picks.set(user, pick);
    const password = data.samba.includes(user) ? h("span", { class: "x" }) : textButton("Wachtwoord instellen", () => sharePassword(user, async () => { data.samba.push(user); password.hidden = true; }));
    password.classList.add("x");
    list.rows.append(row(h("span", {}, user), password, pick));
  }
  return { el: list.el, who: (right) => [...picks].filter(([, pick]) => pick.value === right).map(([user]) => user) };
}

function editShare(data, share, done) {
  const name = h("input", { value: share?.name || "", readOnly: !!share, autocomplete: "off" });
  const path = h("input", { value: share?.path || "", placeholder: "/mnt/Media", "aria-label": "Map", autocomplete: "off", onchange: () => check() });
  const own = h("input", { type: "checkbox", checked: true }), info = h("div", { class: "reserved" });
  const access = rights(data, share, () => check());
  const choose = (folder) => { path.value = folder; if (!name.value) name.value = folder.split("/").pop(); check(); };
  async function check() {
    if (!path.value) return fill(info);
    try {
      const found = await api("/api/shares/inspect", { path: path.value, write: access.who("write") });
      fill(info, h("div", { class: `note${found.warning ? " warn" : ""}` }, found.warning || found.note || `Eigenaar: ${found.owner}`,
        found.warning ? h("label", { class: "check" }, own, "Eigenaar van de map en alles erin wijzigen naar de schrijver") : null));
    } catch (error) { fill(info, h("div", { class: "note bad" }, error.message)); }
  }
  const { close } = dialog(share ? `Share ${share.name}` : "Share toevoegen", h("div", { class: "stack" },
    h("label", { class: "field" }, h("span", {}, "Map"), h("div", { class: "line" }, path, iconButton("folder", "Map kiezen", () => pickFolder(path.value, choose)))),
    h("label", { class: "field" }, h("span", {}, "Naam"), name),
    share ? null : h("div", { class: "wrap" }, textButton("Meerdere mappen tegelijk", () => { close(); manyShares(data, done); }),
      data.appdata && !data.shares.some((s) => s.path === data.appdata) ? textButton("Appdata delen", () => { name.value = "Appdata"; path.value = data.appdata; check(); }) : null),
    access.el, info), () => [button("Annuleren", () => close()),
    button("Opslaan", async () => {
      const body = { name: name.value, path: path.value, read: access.who("read"), write: access.who("write"), own: own.checked, new: !share };
      if (await attempt(async () => { await api("/api/shares", body); await done(); }, "Opgeslagen")) close();
    }, { kind: "pri" })], { big: true });
  check();
}

function manyShares(data, done) {
  let parent = "/mnt", ticks = [];
  const where = h("span", { class: "grow soft" }), list = table("16px minmax(0, 1fr) auto", "16px minmax(0, 1fr) auto"), own = h("input", { type: "checkbox", checked: true });
  const access = rights(data, null), taken = new Set(data.shares.map((s) => s.path));
  const load = (next) => attempt(async () => {
    const found = await api(`/api/files?path=${encodeURIComponent(next)}`);
    parent = found.path;
    where.textContent = parent;
    ticks = found.entries.filter((e) => e.dir).map((e) => { const full = `${parent}/${e.name}`; return { full, name: e.name, box: h("input", { type: "checkbox", disabled: taken.has(full) }) }; });
    fill(list.rows, ticks.length ? ticks.map(({ full, name, box }) => h("label", { class: "tr" }, box, h("span", {}, name), h("span", { class: "soft" }, taken.has(full) ? "Al gedeeld" : ""))) : emptyRow("Geen mappen"));
  });
  const { close } = dialog("Meerdere mappen delen", h("div", { class: "stack" },
    h("div", { class: "soft" }, "Elke gekozen map wordt een eigen share met de naam van de map."),
    h("div", { class: "line" }, where, iconButton("folder", "Andere map kiezen", () => pickFolder(parent, load))), h("div", { class: "scroll" }, list.el), access.el,
    h("label", { class: "check" }, own, "Eigenaar van lege mappen en systeemmappen wijzigen naar de schrijver")), () => [button("Annuleren", () => close()),
    button("Opslaan", async () => {
      const paths = ticks.filter((t) => t.box.checked).map((t) => t.full);
      if (await attempt(async () => { await api("/api/shares/many", { paths, read: access.who("read"), write: access.who("write"), own: own.checked }); await done(); }, "Opgeslagen")) close();
    }, { kind: "pri" })], { big: true });
  load(parent);
}

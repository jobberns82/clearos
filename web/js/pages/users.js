// Gebruikers: gewone Linux-accounts. Iedereen hier kan inloggen en alles beheren.
import { h, renew } from "../dom.js";
import { api } from "../api.js";
import { actions, ask, avatar, button, head, iconButton, named, panel, row, table, toast, wide } from "../ui.js";

export const sharePassword = (user, done) => ask(`Share-wachtwoord voor ${user}`, [{ name: "password", label: "Wachtwoord voor shares", type: "password" }], "Instellen",
  async ({ password }) => { await api("/api/shares/password", { user, password }); toast("Share-wachtwoord ingesteld"); await done(); },
  { text: "Hiermee logt dit account in op gedeelde mappen. Het staat los van het gewone wachtwoord." });

export default async function users(page) {
  const list = table("2fr 2fr 2fr 100px", "minmax(0, 1fr) 100px", ["Gebruiker", wide("Naam"), wide("Share-wachtwoord"), ""]);
  const post = async (body) => { await api("/api/users", body); await draw(); };
  const add = () => ask("Gebruiker toevoegen", [{ name: "name", label: "Gebruikersnaam" }, { name: "full", label: "Naam" }, { name: "password", label: "Wachtwoord", type: "password" }], "Toevoegen",
    (values) => post({ action: "create", ...values }));
  const change = (u) => ask(`${u.name} wijzigen`, [{ name: "full", label: "Naam", value: u.full }, { name: "password", label: "Nieuw wachtwoord (leeg: niet wijzigen)", type: "password" }], "Opslaan",
    (values) => post({ action: "change", name: u.name, ...values }));
  const remove = (u) => ask(`${u.name} verwijderen?`, [{ name: "home", label: "Ook de persoonlijke map verwijderen", type: "checkbox" }], "Verwijderen",
    ({ home }) => post({ action: "delete", name: u.name, home }), { text: `Het account ${u.name} verdwijnt.`, kind: "danger" });
  page.append(head("Gebruikers", "", button("Gebruiker", add, { kind: "pri", symbol: "plus" })).el, panel("Accounts", list.el));
  async function draw() {
    const data = await api("/api/users");
    renew(list.rows, data.users.map((u) => ({ ...u, installed: data.installed, me: u.name === data.me })), { key: (u) => u.name, make: (u) =>
      row(named(avatar(u.name), u.name), wide(u.full), wide(h("span", { class: "soft" }, u.samba ? "Ingesteld" : "Geen")), actions(
        iconButton("edit", "Wijzigen", () => change(u)),
        u.installed ? iconButton("key", "Share-wachtwoord instellen", () => sharePassword(u.name, draw)) : null,
        u.me ? null : iconButton("trash", "Verwijderen", () => remove(u)))) });
  }
  await draw();
}

// Schijven: overzicht en per schijf een eigen pagina met gegevens, partities en bewerkingen.
import { h, every, fill, renew } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { bytes, degrees, number, plural } from "../format.js";
import { attempt, avatar, backLink, button, confirm, dialog, facts, head, jobNote, meter, missing, named, panel, row, rowLink, state, table, toast, wide } from "../ui.js";

const clearJob = (draw) => async () => { await api("/api/jobs/clear", { key: "schijf" }); await draw(); };
const users = (u) => [u.appdata && "appdata", ...u.apps, ...u.shares].filter(Boolean);

export default (page, [name]) => (name ? detail(page, name) : overview(page));

function status(d) {
  if (d.health === false) return state("bad", "SMART-probleem");
  if (d.layered) return state("", "Beschermd");
  return d.system ? state("", "Systeem") : d.mounts.length ? state("ok", "Actief") : state("", "Los");
}

async function overview(page) {
  const top = head("Schijven", "\u00a0"), notes = h("div", { class: "notes" });
  const list = table("2.5fr 1fr 2fr 2fr 1fr", "minmax(0, 1fr) 116px", ["Schijf", wide("Grootte"), wide("Aankoppelpunt"), wide("Gebruik"), "Status"]);
  page.append(top.el, notes, panel("Schijven", list.el));
  let shown = "";
  async function draw() {
    const data = await api("/api/disks");
    top.sub(plural(data.disks.length, "schijf", "schijven"));
    const news = JSON.stringify([data.smart, data.job]);
    if (news !== shown) {
      shown = news;
      fill(notes, data.smart ? null : missing("SMART is nog niet geïnstalleerd; zonder is de gezondheid van schijven onbekend.", "smart"), jobNote(data.job, clearJob(draw)));
    }
    renew(list.rows, data.disks, { key: (d) => d.name, live: true, make: (d) => {
      const used = d.parts.reduce((sum, p) => sum + p.used, 0), size = d.parts.reduce((sum, p) => sum + p.fssize, 0);
      return rowLink(`#/schijven/${d.name}`, named(avatar("schijf", icon("disk")), d.model), wide(bytes(d.size)),
        wide(d.mounts.filter((m) => !m.startsWith("/boot")).join(", ") || "–"), wide(size ? meter((100 * used) / size) : "–"), status(d));
    } });
  }
  await draw();
  every(page, 5000, draw);
}

async function detail(page, name) {
  const top = head(name, "\u00a0", backLink("#/schijven", "Schijven")), notes = h("div", { class: "notes" }), body = h("div", { class: "page" });
  page.append(top.el, notes, body);
  let busy = false;
  async function draw() {
    const data = await api(`/api/disks/${name}`), { disk: d, smart } = data;
    busy = data.job?.status === "bezig";
    top.title(d.model);
    top.sub([bytes(d.size), d.serial && `serienummer eindigt op ${d.serial.slice(-4)}`].filter(Boolean).join(", "));
    fill(notes, jobNote(data.job, clearJob(draw)));
    fill(body, panel("Gegevens", facts([
      ["Aankoppelpunt", d.mounts.join(", ") || "Niet aangekoppeld"], ["In gebruik door", d.system && !d.layered ? "Systeem" : users(data.users).join(", ") || "Niets"],
      ["SMART", smartText(smart, draw)], ["Temperatuur", smart.temperatuur ? degrees(smart.temperatuur) : ""], ["Draaiuren", smart.uren ? number(smart.uren) : ""],
      ["Serienummer", d.serial], ["Apparaat", d.path], ["Aansluiting", d.transport]])),
    partitions(d, data.users, start, draw), operations(d, data.sleep, start, draw),
    smart.kenmerken?.length ? panel("SMART-kenmerken", facts(smart.kenmerken.map((k) => [k.naam, k.waarde]))) : null);
  }
  // Een schijftaak loopt op de achtergrond; even later kijken hoe het ermee staat.
  async function start(path, payload) { await api(path, payload); setTimeout(() => attempt(draw), 700); }
  await draw();
  every(page, 2000, async () => { if (busy) await draw(); });
}

function smartText(s, draw) {
  if (!s.beschikbaar) return h("button", { type: "button", class: "link", onclick: () => attempt(async () => { await api("/api/install", { what: "smart" }); await draw(); }, "Installeren gestart") }, "Installeren");
  if (s.slaapt) return "De schijf slaapt; wordt gelezen zodra hij weer actief is";
  if (!s.ondersteund) return "Deze schijf geeft geen SMART-gegevens";
  return s.goed ? "Geen problemen" : h("b", { class: "bad" }, "Probleem gemeld");
}

function partitions(d, usedBy, start, draw) {
  const list = table("minmax(0, 1fr) auto", "minmax(0, 1fr)");
  for (const p of d.parts) {
    const mount = p.mounts[0], own = !d.system;
    const text = [p.fstype || "geen bestandssysteem", bytes(p.size), mount, p.used ? `${bytes(p.used)} in gebruik` : "",
      p.files === undefined ? "" : p.known ? `${number(p.files)}${p.files >= 100000 ? "+" : ""} ${p.files === 1 ? "bestand" : "bestanden"}` : "inhoud onbekend"].filter(Boolean).join(", ");
    list.rows.append(row(h("span", { class: "text" }, h("b", {}, p.label || p.name), h("div", { class: "small soft" }, text)), h("span", { class: "wrap end" },
      mount && own ? h("a", { class: "btn sm", href: `#/bestanden/${encodeURIComponent(mount)}` }, "Inhoud") : null,
      mount && own ? button("Als appdata gebruiken", () => useForAppdata(mount, draw), { kind: "sm" }) : null,
      mount && own ? button("Afkoppelen", () => unmount(mount, usedBy, start), { kind: "sm" }) : null,
      own && !mount && p.fstype ? button("Aankoppelen", () => mountDialog(p, start), { kind: "sm pri" }) : null)));
  }
  return panel("Partities", d.parts.length ? list.el : h("div", { class: "soft" }, "Geen partities. Formatteer de schijf om hem te gebruiken."));
}

function operations(d, sleep, start, draw) {
  if (d.system) return panel("Bewerkingen", h("div", { class: "soft" }, d.layered ? "Deze schijf is versleuteld of hoort bij RAID, LVM of ZFS. clearOS blijft daar vanaf."
    : "Dit is de systeemschijf. Die kan niet worden afgekoppeld of geformatteerd."));
  const parts = [];
  if (sleep?.mogelijk && !sleep.geinstalleerd) parts.push(missing("Voor de slaapstand is hdparm nodig.", "hdparm", draw));
  else if (sleep?.mogelijk) {
    const pick = h("select", { "aria-label": "Slaapstand", style: "width:150px" }, sleep.opties.map((m) => h("option", { value: m, selected: m === sleep.minuten }, m === 0 ? "Uit" : m === 60 ? "Na 1 uur" : `Na ${m} minuten`)));
    pick.onchange = () => attempt(async () => { await api("/api/disks/sleep", { device: d.path, minutes: Number(pick.value) }); await draw(); }, "Opgeslagen");
    parts.push(h("label", { class: "wrap" }, "Slaapstand", pick, h("span", { class: "small soft" }, `Nu ${sleep.nu}. Een app of share die vaak leest, houdt de schijf wakker.`)));
  }
  parts.push(d.refuse ? h("div", { class: "soft" }, `Formatteren kan niet. ${d.refuse}.`) : !d.code ? h("div", { class: "soft" }, "Er wordt nu aan een schijf gewerkt.")
    : h("div", {}, button("Formatteren…", () => formatDialog(d, start))));
  return panel("Bewerkingen", h("div", { class: "stack" }, parts));
}

function mountDialog(part, start) {
  const name = h("input", { value: part.suggest || "", autocomplete: "off" }), journal = h("input", { type: "checkbox" });
  const { close } = dialog("Aankoppelen", h("div", { class: "stack" },
    h("div", { class: "soft" }, "Bestanden en eigenaren op de schijf blijven ongewijzigd."),
    h("label", { class: "field" }, h("span", {}, "Naam onder /mnt"), name),
    part.fstype.startsWith("ext") ? h("label", { class: "check" }, journal, "Journaal bijwerken (alleen na niet netjes afkoppelen)") : null), () => [
    button("Alleen-lezen", () => go(true)), button("Aankoppelen", () => go(false), { kind: "pri" })]);
  async function go(readonly) {
    if (await attempt(() => start("/api/disks/mount", { device: part.path, name: name.value, readonly, journal: journal.checked }))) close();
  }
}

function unmount(mountpoint, usedBy, start) {
  const used = users(usedBy);
  confirm("Afkoppelen?", used.length ? `${mountpoint} wordt gebruikt door ${used.join(", ")}. Alleen die apps worden gestopt, daarna wordt de schijf afgekoppeld. De bestanden blijven staan.`
    : `Geen apps of shares gebruiken ${mountpoint}. De bestanden blijven staan.`, used.length ? "Stoppen en afkoppelen" : "Afkoppelen",
  () => start("/api/disks/unmount", { mountpoint, stop: used.length > 0 }));
}

const useForAppdata = (mount, draw) => attempt(async () => {
  const { apps } = await api("/api/appdata");
  confirm("Appdata op deze schijf?", `Nieuwe apps gebruiken ${mount}. Er wordt niets verplaatst.${apps.length ? ` Deze apps houden hun huidige plek: ${apps.join(", ")}.` : ""}`, "Wijzigen",
    async () => { await api("/api/appdata", { mount }); toast("Opgeslagen"); await draw(); });
});

function formatDialog(d, start) {
  const parts = [], lines = h("div", { class: "stack" });
  const add = () => {
    const label = h("input", { value: parts.length ? `Data ${parts.length + 1}` : "Data", maxlength: 16, "aria-label": "Naam" });
    const gb = h("input", { type: "number", min: 0, placeholder: "Rest van de schijf", "aria-label": "Grootte in GB" });
    parts.push({ label, gb });
    lines.append(h("div", { class: "line" }, label, gb, h("span", { class: "soft" }, "GB")));
  };
  add();
  const code = h("input", { "aria-label": "Controletekens", autocomplete: "off", autocapitalize: "off", spellcheck: "false" }), data = h("input", { type: "checkbox" });
  const contents = d.parts.map((p) => `${p.label || p.name}: ${p.fstype || "onbekend"}, ${bytes(p.size)}, ${p.known ? `${number(p.files)} bestanden, ${bytes(p.used)}` : "inhoud onbekend"}`).join("; ");
  const { close } = dialog("Schijf formatteren?", h("div", { class: "stack" },
    h("div", { class: "soft" }, "Alles op deze schijf wordt gewist. Dit kan niet ongedaan worden gemaakt."),
    facts([["Schijf", `${d.model}, ${bytes(d.size)}`], ["Apparaat", d.path], ["Serienummer", d.serial || "Onbekend"], ["Wordt gewist", contents || "Geen partities"], ["Nieuw", "GPT met ext4"]]),
    h("div", { class: "field" }, h("span", {}, "Partities"), lines), h("div", {}, h("button", { type: "button", class: "link", onclick: () => { if (parts.length < 8) add(); } }, "Partitie toevoegen")),
    d.data ? h("label", { class: "check" }, data, "Ik weet dat er data op staat en dat die definitief verdwijnt") : null,
    h("label", { class: "field" }, h("span", {}, d.serial ? "Typ de laatste vier tekens van het serienummer" : `Typ de tekens ${d.code}`), code)), () => [
    button("Annuleren", () => close()),
    button("Wissen en formatteren", async () => {
      const partitions = parts.map((p) => ({ label: p.label.value, gb: Number(p.gb.value || 0) }));
      if (await attempt(() => start("/api/disks/format", { device: d.path, code: code.value, data: data.checked, partitions }))) close();
    }, { kind: "danger" })], { big: true });
}

// Instellingen: uiterlijk per apparaat, de server en onderhoud.
import { h, fill } from "../dom.js";
import { api } from "../api.js";
import { bytes, plural } from "../format.js";
import { ask, attempt, button, confirm, dialog, head, modeChoice, panel, row, table, toast } from "../ui.js";
import { icon } from "../icons.js";
import { restart, shutdown } from "../power.js";

const THEMES = [["standaard", "Standaard"], ["staal", "Staal"], ["grafiet", "Grafiet"], ["marine", "Marine"], ["bos", "Bos"], ["paars", "Paars"], ["magenta", "Magenta"], ["oranje", "Oranje"]];

function appearance() {
  const box = h("div", { class: "swatches", role: "group", "aria-label": "Kleurthema" });
  const draw = () => fill(box, THEMES.map(([id, name]) => h("button", { type: "button", class: window.look.theme === id ? "on" : "", "aria-pressed": String(window.look.theme === id),
    onclick: () => { window.look.setTheme(id); draw(); } }, h("i", { "data-theme": id, "data-mode": document.documentElement.dataset.mode }), name)));
  draw();
  return panel("Uiterlijk", [box, h("div", { class: "section" }, modeChoice())]);
}

const field = (label, input, hint) => h("label", { class: "field" }, h("span", {}, label), input, hint ? h("span", { class: "small soft" }, hint) : null);
const options = (values, current) => values.map(([value, text]) => h("option", { value, selected: value === current }, text));

function server(data, disks) {
  const mounts = disks.disks.filter((d) => !d.system).flatMap((d) => d.parts.filter((p) => p.mounts.length && /^(ext|xfs|btrfs)/.test(p.fstype)).map((p) => [p.mounts[0], p.mounts[0]]));
  if (disks.appdata && !mounts.some(([m]) => m === disks.appdata)) mounts.push([disks.appdata, `${disks.appdata} (niet aangekoppeld)`]);
  const name = h("input", { name: "hostname", value: data.hostname, autocomplete: "off" }), zone = h("select", { name: "timezone" }, options([...new Set([data.timezone, ...data.timezones])].sort().map((z) => [z, z]), data.timezone));
  const appdata = h("select", { name: "appdata" }, options([["", "Systeemschijf"], ...mounts], disks.appdata));
  const security = h("input", { type: "checkbox", checked: data.security_updates });
  const now = { hostname: data.hostname, timezone: data.timezone, security_updates: data.security_updates, appdata: disks.appdata };
  // Alleen wat gewijzigd is gaat naar de server, één voor één. Lukt er een niet, dan blijft de rest wel opgeslagen.
  const save = () => attempt(async () => {
    const wanted = { hostname: name.value.trim(), timezone: zone.value, security_updates: security.checked, appdata: appdata.value };
    for (const key of Object.keys(now).filter((k) => wanted[k] !== now[k])) {
      await (key === "appdata" ? api("/api/appdata", { mount: wanted.appdata }) : api("/api/settings", { [key]: wanted[key] }));
      now[key] = wanted[key];
    }
  }, "Opgeslagen");
  return panel("Server", [h("div", { class: "two" }, field("Servernaam", name), field("Tijdzone", zone),
    field("Appdata-plek voor nieuwe apps", appdata, "Wijzigen verplaatst niets. Bestaande apps houden hun plek."),
    h("div", { class: "field" }, h("span", {}, "Automatische veiligheidsupdates"), h("label", { class: "check fixed" }, security, "Aan"), h("span", { class: "small soft" }, "Alleen veiligheidsupdates van de distributie, zonder te herstarten."))),
  h("div", { class: "section" }, button("Opslaan", save, { kind: "pri" }))]);
}

function maintenance() {
  const password = () => ask("Wachtwoord wijzigen", [{ name: "old", label: "Huidig wachtwoord", type: "password" }, { name: "new", label: "Nieuw wachtwoord", type: "password" }], "Wijzigen",
    async (values) => { await api("/api/password", values); toast("Wachtwoord gewijzigd"); });
  return panel("Onderhoud", h("div", { class: "wrap" },
    button("Meldingen", notifications, { symbol: "bell" }), button("Ongebruikte images", images),
    button("Back-up", backup, { symbol: "download" }), h("a", { class: "btn", href: "/api/backup/composes", download: "" }, "Composes als zip"), button("Back-up terugzetten", restore),
    button("Wachtwoord", password), button("Herstarten", restart), button("Afsluiten", shutdown)));
}

export default async function settings(page) {
  page.append(head("Instellingen").el, appearance());
  const [data, disks] = await Promise.all([api("/api/settings"), api("/api/disks")]);
  page.append(server(data, disks), maintenance());
}

// --- Onderhoud ---

// Alleen wat geen enkele container of app nodig heeft.
const images = () => attempt(async () => {
  const { items, total } = await api("/api/images");
  if (!items.length) return toast("Geen ongebruikte images");
  confirm("Ongebruikte images opruimen?", `${plural(items.length, "image", "images")}, samen ${bytes(total)}. Images van apps die uit staan, blijven staan.`, "Opruimen", async () => {
    const { removed, freed, failed } = await api("/api/images/clean", {});
    if (failed.length) toast(`${removed} opgeruimd, ${failed.length} geweigerd door Docker: ${failed[0]}`, "error");
    else toast(`${plural(removed, "image", "images")} opgeruimd, ${bytes(freed)} vrijgemaakt`);
  });
});

const backup = () => dialog("Back-up maken", h("div", { class: "stack" },
  h("div", { class: "soft" }, "Apps, shares, gebruikers en instellingen in één bestand. De appdata zit er niet in."),
  h("div", {}, "Het bestand bevat wachtwoorden uit je composes. Bewaar het veilig.")), (close) => [button("Annuleren", close),
  h("a", { class: "btn pri", href: "/api/backup", download: "", onclick: () => setTimeout(close) }, icon("download"), "Downloaden")]);

// Kies een back-upbestand en zet terug wat nog niet bestaat.
function restore() {
  const input = h("input", { type: "file", accept: ".json,application/json" });
  const send = async () => {
    let data;
    try { data = JSON.parse(await input.files[0].text()); } catch { throw new Error("Kies een back-upbestand van clearOS of glassOS"); }
    const { done, skipped } = await api("/api/backup/restore", { backup: data });
    const list = table("minmax(0, 1fr)", "minmax(0, 1fr)");
    fill(list.rows, done.length ? done.map((d) => row(h("span", { class: "text" }, d))) : row(h("span", { class: "soft" }, "Niets teruggezet")),
      skipped.map((s) => row(h("span", { class: "soft text" }, `Overgeslagen: ${s}`))));
    dialog("Back-up teruggezet", h("div", { class: "scroll" }, list.el), null, { big: true });
  };
  dialog("Back-up terugzetten", h("div", { class: "stack" }, h("div", { class: "soft" }, "Vult aan wat ontbreekt: gebruikers, apps, shares en instellingen. Wat er al is, blijft zoals het is."), input), (close) => [
    button("Annuleren", close), button("Terugzetten", async () => { if (await attempt(send)) close(); }, { kind: "pri" })]);
}

// Meldingen in de browser: per apparaat aan of uit.
const fromBase64 = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function notifications() {
  const box = h("div", { class: "stack soft" }, "Controleren…"), { close } = dialog("Meldingen op dit apparaat", box);
  const draw = async () => {
    if (!(window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
      return fill(box, h("div", {}, "Meldingen werken alleen via een https-adres, niet via het IP-adres. Zet op een iPhone de pagina eerst op het beginscherm."));
    }
    const worker = await navigator.serviceWorker.register("/sw.js"), now = await worker.pushManager.getSubscription();
    const on = async () => {
      if (await Notification.requestPermission() !== "granted") throw new Error("Meldingen zijn geweigerd in de browser");
      const { key } = await api("/api/push");
      const made = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(key) });
      await api("/api/push/subscribe", made.toJSON());
      await draw();
    };
    const off = async () => { await api("/api/push/unsubscribe", { endpoint: now.endpoint }); await now.unsubscribe(); await draw(); };
    fill(box, h("div", {}, `${now ? "Staat aan." : "Staat uit."} Alleen bij echte problemen, gebundeld, en niet tussen 23:00 en 07:00.`), h("div", { class: "end" },
      now ? [button("Testmelding", () => attempt(() => api("/api/push/test", {}), "Testmelding verstuurd")), button("Uitzetten", () => attempt(off))] : button("Aanzetten", () => attempt(on), { kind: "pri" })));
  };
  try { await draw(); } catch { close(); toast("Deze browser ondersteunt geen meldingen", "error"); }
}

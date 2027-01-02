// Dashboard: kerncijfers, wat aandacht vraagt, de vaakst gebruikte apps en wat het meeste verbruikt.
import { h, every, renew } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { bytes, degrees, percent, plural } from "../format.js";
import { attempt, button, head, named, panel, rowLink, table, wide } from "../ui.js";
import { picture } from "./app-actions.js";
import { stat } from "./stat.js";
import { levels, trend } from "./stat-beside.js";
import { tile } from "./app-tile.js";

const todoRow = (item) => h("div", { class: "tr free" }, h("span", { class: "grow text" }, item.tekst), h("a", { class: "btn sm", href: item.link }, "Bekijken"));

export default async function dashboard(page) {
  const top = head("Dashboard", "\u00a0", h("a", { class: "btn", href: "#/monitor" }, icon("monitor"), "Monitor"),
    button("Verversen", () => attempt(() => Promise.all([draw(), check()])), { symbol: "restart" }));
  // Processor begint bij nul. Geheugen verandert weinig en krijgt een eigen schaal, maar nooit smaller dan 6%.
  const cpuLine = trend({ id: "fade-cpu", onread: showCpu, range: (low, high) => [0, Math.max(10, high * 1.1)] });
  const memoryLine = trend({ id: "fade-mem", onread: showMemory, range: (low, high) => { const room = Math.max((high - low) * .15, (6 - high + low) / 2); return [low - room, high + room]; } });
  const diskLevels = levels({ onread: showStorage });
  const cpu = stat({ href: "#/monitor/cpu", symbol: "cpu", title: "Processor", foot: "Bekijk grafiek", feature: true, beside: cpuLine.el });
  const memory = stat({ href: "#/monitor/mem", symbol: "memory", title: "Geheugen", foot: "Bekijk grafiek", beside: memoryLine.el });
  const storage = stat({ href: "#/schijven", symbol: "disk", title: "Opslag", foot: "Bekijk schijven", beside: diskLevels.el });
  const problems = h("div", { class: "rows plain" }), fresh = h("div", { class: "rows plain" });
  const problemPanel = panel("Aandacht", problems), freshPanel = panel("Updates beschikbaar", fresh);
  problemPanel.hidden = freshPanel.hidden = true;
  const tiles = h("div", { class: "favorites" });
  const favorites = panel("Vaakst gebruikt", tiles, h("a", { class: "btn sm", href: "#/apps" }, icon("apps"), "Alle apps"));
  const busiest = table("2fr 1fr 1fr 2fr", "minmax(0, 1fr) 72px 72px", ["App", "Processor", "Geheugen", wide("Aandeel")]);
  const usagePanel = panel("Meeste verbruik", busiest.el);
  const none = panel("Apps", h("div", { class: "wrap" }, h("span", { class: "grow soft" }, "Nog geen apps."), h("a", { class: "btn pri", href: "#/app" }, icon("plus"), "App toevoegen")));
  for (const part of [favorites, usagePanel, none]) part.hidden = true;
  page.append(top.el, h("div", { class: "grid3" }, cpu.el, memory.el, storage.el), problemPanel, freshPanel, favorites, usagePanel, none);

  // Wie een lijn of staafje aanwijst, ziet de cijfers daarvan; anders de stand van nu.
  let live, disks;
  function showCpu() {
    const then = cpuLine.reading();
    cpu.update(then ? { main: percent(then.value), text: then.ago }
      : { main: percent(live.cpu), text: [live.temp === null ? "" : degrees(live.temp), plural(live.threads, "thread", "threads")].filter(Boolean).join(", ") });
  }
  function showMemory() {
    const then = memoryLine.reading();
    memory.update(then ? { main: bytes((then.value / 100) * live.mem_total), percent: then.value, text: then.ago }
      : { main: bytes(live.mem_used), percent: live.mem, text: `${bytes(live.mem_total)} totaal` });
  }
  function showStorage() {
    const disk = diskLevels.reading(), used = disks.reduce((sum, d) => sum + d.used, 0), total = disks.reduce((sum, d) => sum + d.total, 0);
    storage.update(disk ? { main: bytes(disk.used), percent: disk.percent, text: `${disk.name}, ${bytes(disk.total)}` }
      : { main: bytes(used), percent: total ? (100 * used) / total : null, text: `${bytes(total)} op ${plural(disks.length, "schijf", "schijven")}` });
  }

  async function draw() {
    const answer = await api("/api/dashboard"), { apps, usage, trend: { count, step, cpu: cpuValues, mem: memoryValues } } = answer;
    ({ live, storage: disks } = answer);
    cpuLine.update({ count, step, values: cpuValues });
    memoryLine.update({ count, step, values: memoryValues });
    diskLevels.update(disks);
    showCpu();
    showMemory();
    showStorage();
    favorites.hidden = !apps.length;
    none.hidden = !!apps.length;
    renew(tiles, apps, { key: (app) => app.name, make: (app) => tile(app) });
    usagePanel.hidden = !usage.length;
    const busy = usage.reduce((sum, app) => sum + app.cpu, 0) || 1;
    renew(busiest.rows, usage, { key: (app) => app.name, live: true, make: (app) => rowLink(`#/app/${app.name}`, named(picture(app), app.title),
      h("span", { class: "num" }, percent(app.cpu)), h("span", { class: "num" }, bytes(app.mem)), wide(h("div", { class: "bar" }, h("i", { style: `width:${(100 * app.cpu) / busy}%` })))) });
  }
  // Los van de rest: zoeken naar systeemupdates kan even duren.
  async function check() {
    const { items } = await api("/api/attention");
    const issues = items.filter((i) => !i.update), updates = items.filter((i) => i.update);
    top.sub(issues.length ? plural(issues.length, "melding", "meldingen") : "Alles in orde");
    problemPanel.hidden = !issues.length;
    freshPanel.hidden = !updates.length;
    const key = (item) => item.tekst;
    renew(problems, issues, { key, make: todoRow });
    renew(fresh, updates, { key, make: todoRow });
  }
  attempt(check);
  await draw();
  every(page, 5000, draw);
  every(page, 30000, check);
}

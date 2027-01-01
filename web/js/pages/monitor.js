// Monitor: overzicht met cijfervakken en containers. Elk onderdeel heeft een eigen pagina met grafieken.
import { h, every, fill, renew } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { bits, bytes, degrees, link, moment, number, percent, plural, rate, since } from "../format.js";
import { avatar, backLink, choices, facts, head, meter, named, panel, rowLink, state, wide } from "../ui.js";
import { chart, spark } from "../chart.js";
import { sortedTable } from "./sorted-table.js";
import { stat } from "./stat.js";
import tasks from "./tasks.js";

const CHIPS = { k10temp: "Processor", coretemp: "Processor", zenpower: "Processor", cpu_thermal: "Processor", amdgpu: "GPU", nouveau: "GPU", nvidia: "GPU", nvme: "NVMe", acpitz: "Moederbord" };
const PLAIN = new Set(["Composite", "temp1", "edge", "Package id 0", "Tctl"]);   // zeggen niets extra naast de naam van de chip
const chip = (sensor) => CHIPS[sensor.chip] || sensor.chip;
const sensorName = (sensor) => (PLAIN.has(sensor.label) ? chip(sensor) : `${chip(sensor)} ${sensor.label}`);
const list = (...parts) => parts.filter(Boolean).join(", ");
const back = () => backLink("#/monitor", "Monitor");

export default function monitor(page, [id, name], context) {
  if (!id) return overview(page);
  return id === "taken" ? tasks(page, context) : detail(page, id, name);
}

// --- Overzicht ---

// Per vak: hoe het heet en wat er uit de laatste meting in komt te staan. Een optioneel vak verschijnt pas als er iets te meten is.
const TILES = [
  { id: "cpu", title: "Processor", symbol: "cpu", read: ({ cpu, spark: s }) => ({ main: percent(cpu.total), lines: [s.cpu], max: 100,
    text: list(cpu.temp !== null && degrees(cpu.temp), plural(cpu.count, "thread", "threads"), `belasting ${number(cpu.load[0], 2)}`) }) },
  { id: "mem", title: "Geheugen", symbol: "memory", read: ({ mem, spark: s }) => ({ main: bytes(mem.used), lines: [s["mem.pct"]], max: 100, text: `van ${bytes(mem.total)} in gebruik` }) },
  { id: "net", title: "Netwerk", symbol: "network", read: ({ net, spark: s }) => ({ pair: [`↓ ${bits(net.down)}`, `↑ ${bits(net.up)}`], lines: [s["net.down"], s["net.up"]],
    text: net.interfaces.map((i) => `${i.name}${i.speed ? ` ${link(i.speed)}` : ""}`).join(", ") }) },
  { id: "schijf", title: "Schijfsnelheid", symbol: "disk", read: ({ disk, spark: s }) => ({ pair: [rate(disk.read), rate(disk.write)], lines: [s["disk.read"], s["disk.write"]], text: "lezen en schrijven" }) },
  { id: "temp", optional: true, title: "Temperaturen", symbol: "heat", read: ({ cpu, temps, spark: s }) => {
    const values = temps.filter((t) => t.value !== null).map((t) => t.value);
    return values.length && { main: degrees(Math.max(...values)), lines: [s["cpu.temp"]], max: 100, text: cpu.temp === null ? "hoogste sensor" : `hoogste van ${plural(values.length, "sensor", "sensoren")}` };
  } },
  { id: "gpu", optional: true, title: "GPU", symbol: "cpu", read: ({ gpus: [gpu], spark: s }) => gpu && ({ main: gpu.busy === null ? "–" : percent(gpu.busy), lines: [s["gpu.0.busy"]], max: 100,
    text: list(gpu.name, gpu.temp !== null && degrees(gpu.temp)) }) },
];

function containerState(c) {
  if (c.state === "restarting") return state("bad", "Herstart steeds");
  if (c.health === "niet gezond") return state("warn", "Niet gezond");
  if (c.state === "running") return state("ok", c.health === "gezond" ? "Gezond" : "Actief");
  return state("", c.state === "paused" ? "Gepauzeerd" : "Gestopt");
}

function system({ info, uptime }) {
  return [["Naam", info.host], ["Systeem", info.system], ["Processor", info.cpu.replace(/\((R|TM)\)/gi, "")], ["Moederbord", info.board || info.product], ["BIOS", info.bios],
    ["Netwerkadres", info.address], ["Kernel", info.kernel], ["Docker", info.docker], ["clearOS", info.version], ["Aan sinds", `${moment(Math.round(info.boot / 60) * 60)} (${since(uptime)})`]];
}

async function overview(page) {
  const top = head("Monitor", "\u00a0", h("a", { class: "btn", href: "#/monitor/taken" }, icon("log"), "Taakbeheer"));
  const issues = h("div", { class: "notes" }), grid = h("div", { class: "grid3" }), about = h("div");
  const tiles = TILES.map((t) => {
    const picture = spark(), card = stat({ href: `#/monitor/${t.id}`, symbol: t.symbol, title: t.title, content: picture.el });
    card.el.hidden = !!t.optional;
    grid.append(card.el);
    return { ...t, card, picture };
  });
  const containers = sortedTable("2fr 1fr 1fr 1fr", "minmax(0, 1fr) 80px 72px", [["name", "Naam"], ["cpu", "Processor"], ["mem", "Geheugen"], ["state", "Status", "x"]], {
    key: (c) => c.name,
    make: (c) => rowLink(`#/monitor/container/${encodeURIComponent(c.name)}`, named(avatar(c.project || c.name), c.name),
      h("span", { class: "num" }, c.state === "running" ? percent(c.cpu) : "–"), h("span", { class: "num" }, c.state === "running" ? bytes(c.mem) : "–"), wide(containerState(c))),
  });
  page.append(top.el, issues, grid, panel("Containers", containers.el), panel("Systeem", about));
  async function draw() {
    const now = await api("/api/monitor");
    top.sub(now.status.length ? plural(now.status.length, "melding", "meldingen") : "Alles in orde");
    renew(issues, now.status, { key: (i) => i.tekst, make: (i) => h("a", { class: "note warn line", href: i.link }, h("span", { class: "grow" }, i.tekst), h("span", { class: "link" }, "Bekijken")) });
    for (const { read, card, picture } of tiles) {
      const shown = read(now);
      card.el.hidden = !shown;
      if (!shown) continue;
      card.update(shown);
      picture.update(shown.lines.map((values) => values || []), shown.max);
    }
    containers.update(now.containers || [], now.docker === false ? "Docker antwoordt niet" : "Er zijn geen containers");
    const text = JSON.stringify(system(now));
    if (about.facts !== text) { about.facts = text; fill(about, facts(system(now))); }
  }
  await draw();
  every(page, 5000, draw);
}

// --- Pagina per onderdeel ---

const single = (key, title, unit, extra = {}) => ({ title, unit, lines: [{ key, label: title }], ...extra });
const double = (title, unit, a, b) => ({ title, unit, lines: [{ key: a[0], label: a[1] }, { key: b[0], label: b[1] }] });
const FULL = { max: 100 };

// Wat er op een pagina komt: main is de grote grafiek, more zijn de kleinere, facts de tabel met vaste gegevens.
const DETAILS = {
  cpu: ({ cpu, info }) => ({
    title: "Processor", sub: info.cpu, prefix: "cpu", main: single("cpu", "Totaal", "percent", FULL),
    more: [single("cpu.user", "Gebruiker", "percent", FULL), single("cpu.system", "Systeem", "percent", FULL), single("cpu.iowait", "Wachten op schijven", "percent", FULL),
      single("cpu.load", "Belasting", "load"), cpu.freq && single("cpu.freq", "Frequentie", "hertz"), cpu.temp !== null && single("cpu.temp", "Temperatuur", "degrees", FULL)],
    cores: (now) => now.cpu.cores,
  }),
  mem: ({ mem }) => ({
    title: "Geheugen", sub: `${bytes(mem.total)} totaal`, prefix: "mem,swap", main: single("mem", "In gebruik", "bytes", { max: mem.total }),
    more: [mem.swap_total && single("swap", "Swap", "bytes", { max: mem.swap_total })],
    facts: (now) => [["In gebruik", bytes(now.mem.used)], ["Beschikbaar", bytes(now.mem.available)], ["Cache", bytes(now.mem.cached)], ["Buffers", bytes(now.mem.buffers)],
      ["Swap", now.mem.swap_total ? `${bytes(now.mem.swap_used)} van ${bytes(now.mem.swap_total)}` : "Geen"]],
  }),
  net: ({ net }) => ({
    title: "Netwerk", prefix: "net.", main: double("Totaal", "bits", ["net.down", "↓"], ["net.up", "↑"]),
    more: net.interfaces.length > 1 && net.interfaces.map((i) => double(i.speed ? `${i.name}, ${link(i.speed)}` : i.name, "bits", [`net.${i.name}.down`, "↓"], [`net.${i.name}.up`, "↑"])),
  }),
  schijf: ({ disk }) => ({
    title: "Schijfsnelheid", prefix: "disk.", main: double("Totaal", "rate", ["disk.read", "Lezen"], ["disk.write", "Schrijven"]),
    more: disk.devices.flatMap((d) => [double(d.name, "rate", [`disk.${d.name}.read`, "Lezen"], [`disk.${d.name}.write`, "Schrijven"]), single(`disk.${d.name}.busy`, `${d.name} bezet`, "percent", FULL)]),
  }),
  temp: ({ temps, fans }) => ({
    title: "Temperaturen", prefix: "temp.,fan.",
    more: [...temps.map((t) => single(t.key, sensorName(t), "degrees", FULL)), ...fans.map((f) => single(f.key, `${chip(f)} ${f.label}`, "rpm"))],
  }),
  gpu: ({ gpus }) => ({
    title: "GPU", sub: gpus.map((g) => g.name).join(", "), prefix: "gpu.",
    more: gpus.flatMap((g) => {
      const name = (text) => (gpus.length > 1 ? `GPU ${g.index + 1}: ${text}` : text), key = (part) => `gpu.${g.index}.${part}`;
      return [g.busy !== null && single(key("busy"), name("Belasting"), "percent", FULL), g.vram_total && single(key("vram"), name("Videogeheugen"), "bytes", { max: g.vram_total }),
        g.temp !== null && single(key("temp"), name("Temperatuur"), "degrees", FULL), g.power !== null && single(key("power"), name("Verbruik"), "watt"), g.clock && single(key("clock"), name("Kloksnelheid"), "hertz")];
    }),
  }),
};

function container(now, name) {
  const find = (data) => (data.containers || []).find((c) => c.name === name), first = find(now), key = (part) => `ct.${name}.${part}`;
  return first && {
    title: name, sub: first.image, prefix: key(""),
    more: [single(key("cpu"), "Processor", "percent"), single(key("mem"), "Geheugen", "bytes"),
      double("Netwerk", "bits", [key("rx"), "↓"], [key("tx"), "↑"]), double("Schijf", "rate", [key("read"), "Lezen"], [key("write"), "Schrijven"])],
    facts: (data) => { const c = find(data) || first; return [["Status", c.status], ["Gezondheid", c.health], ["Herstarts", String(c.restarts)], ["App", c.project], ["Service", c.service]]; },
  };
}

let range = "5m";   // de gekozen periode geldt voor elk onderdeel

async function detail(page, id, name) {
  const first = await api("/api/monitor");
  const spec = id === "container" ? container(first, name) : DETAILS[id]?.(first);
  if (!spec) return location.replace("#/monitor");
  const charts = [], make = (options, size) => { const made = chart({ ...options, size }); charts.push(made); return made.el; };
  let last = null;
  const paint = () => { if (last) for (const c of charts) c.update(last.series, range, last.ranges); };
  const periods = choices("Periode", [["5m", "5 minuten"], ["1u", "1 uur"], ["24u", "24 uur"]], () => range, (value) => { range = value; paint(); });
  const more = (spec.more || []).filter(Boolean), about = spec.facts && h("div"), cores = spec.cores && h("div", { class: "cores" });
  page.append(head(spec.title, spec.sub, spec.main ? null : periods, back()).el);
  if (spec.main) page.append(panel("Verloop", make(spec.main, "big"), periods));
  if (about) page.append(panel("Gegevens", about));
  if (cores) page.append(panel("Per kern", cores));
  if (more.length) page.append(h("div", { class: "charts" }, more.map((options) => panel(options.title, make(options)))));
  if (!charts.length) page.append(panel("", h("div", { class: "soft" }, "Hier is niets te meten.")));

  const numbers = (now) => {
    if (about) fill(about, facts(spec.facts(now)));
    if (cores) renew(cores, spec.cores(now).map((value, i) => ({ value, i })), { key: (c) => c.i, live: true,
      make: ({ value, i }) => h("div", { class: "field" }, h("span", { class: "num" }, `Kern ${i + 1}, ${percent(value)}`), meter(value)) });
  };
  numbers(first);
  const draw = async () => {
    last = await api(`/api/monitor/history?prefix=${encodeURIComponent(spec.prefix)}`);
    paint();
    if (about || cores) numbers(await api("/api/monitor"));
  };
  await draw();
  every(page, 5000, draw);
}

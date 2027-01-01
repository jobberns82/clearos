// Lijngrafiek met uitlezing bij aanwijzen. Zonder geschiedenis groeit de lijn van rechts naar links in beeld.
import { h, fill } from "./dom.js";
import { svg } from "./icons.js";
import { bits, bytes, clock, degrees, hertz, number, percent, rate } from "./format.js";

export const UNITS = { percent, bytes, bits, rate, degrees, hertz, load: (n) => number(n, 2), watt: (n) => `${number(n, 1)} W`, rpm: (n) => `${number(n)} rpm` };
const W = 400, H = 150;
const CLASS = ["one", "second"];

// Een rond maximum voor de as: 1, 2 of 5 keer een tiental.
export function roundUp(max) {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max)), factor = max / power;
  return (factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10) * power;
}

// Tekent de lijnen in een bestaande svg. points: hoeveel punten er over de volle breedte passen.
function draw(picture, lines, { max, points, cursor = null }) {
  const x = (i, length) => ((points - length + i) / Math.max(points - 1, 1)) * W;
  const y = (value) => H - 2 - (Math.min(Math.max(value, 0), max) / max) * (H - 4);
  const shapes = [0, .25, .5, .75, 1].map((f) => svg("line", { x1: 0, x2: W, y1: f * H, y2: f * H, class: "grid" }));
  lines.forEach((values, index) => {
    if (values.length < 2) return;
    const line = values.map((v, i) => `${i ? "L" : "M"}${x(i, values.length).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    if (!index) shapes.push(svg("path", { d: `${line}L${W} ${H}L${x(0, values.length).toFixed(1)} ${H}Z`, class: "area" }));
    shapes.push(svg("path", { d: line, class: CLASS[index] }));
  });
  if (cursor !== null) shapes.push(svg("line", { x1: cursor, x2: cursor, y1: 0, y2: H, class: "cursor" }));
  picture.replaceChildren(...shapes);
}
const canvas = () => svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" });

// Kleine grafiek in een cijfervak.
export function spark(points = 60) {
  const picture = canvas();
  return { el: h("div", { class: "plot" }, picture), update: (lines, max) => draw(picture, lines, { points, max: max || roundUp(Math.max(0, ...lines.flat())) }) };
}

const AXIS = { "5m": "5 minuten", "1u": "1 uur", "24u": "24 uur" };
function when(date, range) {
  if (range === "24u") return date.toLocaleString("nl-NL", { weekday: "short", hour: "2-digit", minute: "2-digit" });
  return range === "5m" ? date.toLocaleTimeString("nl-NL") : clock(date);
}

// Grafiek op een eigen pagina. lines: [{ key, label }]. max: vaste bovengrens, anders een rond getal boven de hoogste waarde.
export function chart({ unit, lines, max, size = "" }) {
  const format = UNITS[unit];
  let data = { series: {}, range: "5m", points: 60, step: 5, at: Date.now() }, hover = null;
  const picture = canvas(), limitLabel = h("span", { class: "limit" }), plot = h("div", { class: `plot ${size}` }, picture, limitLabel);
  const readout = h("div", { class: "readout" }), stats = h("div", { class: "stats small" });
  const el = h("div", { class: "chart" }, readout, plot, stats);
  const named = (line, text) => (lines.length > 1 ? `${line.label} ${text}` : text);

  function paint() {
    const values = lines.map((line) => data.series[line.key]?.[data.range] || []);
    const factor = unit === "bits" ? 8 : 1;   // rond in de getoonde eenheid
    const limit = max || roundUp(Math.max(0, ...values.flat()) * 1.05 * factor) / factor;
    limitLabel.textContent = format(limit);
    draw(picture, values, { max: limit, points: data.points, cursor: hover });
    const at = hover === null ? data.points - 1 : Math.round((hover / W) * (data.points - 1));
    fill(readout, lines.map((line, i) => {
      const value = values[i][at - (data.points - values[i].length)];
      return h("span", { class: CLASS[i] }, named(line, value === undefined ? "–" : format(value)));
    }), hover === null ? null : h("span", { class: "soft" }, when(new Date(data.at - (data.points - 1 - at) * data.step * 1000), data.range)));
    fill(stats, lines.map((line, i) => (values[i].length
      ? h("span", {}, named(line, `${lines.length > 1 ? "gemiddeld" : "Gemiddeld"} ${format(values[i].reduce((a, b) => a + b, 0) / values[i].length)}, hoogste ${format(Math.max(...values[i]))}`)) : null)),
    h("span", {}, `Laatste ${AXIS[data.range]}`));
  }
  const point = (e) => {
    const box = plot.getBoundingClientRect();
    hover = Math.max(0, Math.min(W, ((e.clientX - box.left) / box.width) * W));
    paint();
  };
  plot.addEventListener("pointermove", point);
  plot.addEventListener("pointerdown", point);
  for (const type of ["pointerleave", "pointercancel"]) plot.addEventListener(type, () => { hover = null; paint(); });
  paint();
  return { el, update(series, range, ranges) { data = { series, range, ...ranges[range], at: Date.now() }; paint(); } };
}

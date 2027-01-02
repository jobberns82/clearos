// Het beeld rechts in een cijfervak: een lijn die rustig doorschuift, of een staafje per schijf.
// Aanwijzen leest uit; onread laat het vak dan andere cijfers tonen.
import { h, renew } from "../dom.js";
import { svg } from "../icons.js";
import { number } from "../format.js";

const SPAN = 50;                            // zoveel metingen passen er in beeld
const WEIGHTS = [1, 2, 3, 4, 3, 2, 1];      // een punt op de lijn is het gewogen gemiddelde van de metingen eromheen
const REACH = 3;                            // dus loopt de lijn tot drie metingen voor het einde: wat in beeld staat, ligt vast
const W = 100, H = 55;
const FRAME = 100;                          // milliseconden tussen twee beelden; de lijn schuift langzaam
const still = matchMedia("(prefers-reduced-motion: reduce)");

function smooth(values) {
  return values.slice(0, -REACH).map((_, i) => {
    let sum = 0, weight = 0;
    WEIGHTS.forEach((w, k) => { const v = values[i + k - REACH]; if (v !== undefined) { sum += w * v; weight += w; } });
    return sum / weight;
  });
}

function onPoint(el, read) {
  el.addEventListener("pointermove", read);
  for (const type of ["pointerleave", "pointercancel"]) el.addEventListener(type, () => read(null));
}

// Tussen twee punten loopt een vloeiende bocht (Catmull-Rom). slope is de helling in een punt.
const slope = (v, i) => ((v[i + 1] ?? v[i]) - (v[i - 1] ?? v[i])) / 2;
function height(v, at) {
  const i = Math.max(0, Math.min(v.length - 2, Math.floor(at))), t = Math.max(0, Math.min(1, at - i)), rise = v[i + 1] - v[i], a = slope(v, i), b = slope(v, i + 1);
  return v[i] + t * (a + t * (3 * rise - 2 * a - b + t * (a + b - 2 * rise)));
}

// range: (laagste, hoogste) => [onder, boven]. id: unieke naam op de pagina.
export function trend({ id, range, onread }) {
  const area = svg("path", { class: "area", fill: `url(#${id})` }), line = svg("path", { class: "line" }), hair = h("i", { class: "hair", hidden: true }), dot = h("i", { class: "dot" });
  const fade = svg("linearGradient", { id, x2: 0, y2: 1 }, svg("stop", { "stop-opacity": .3 }), svg("stop", { offset: 1, "stop-opacity": 0 }));
  const el = h("div", { class: "beside trend", "aria-hidden": "true", hidden: true }, svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" }, fade, area, line), hair, dot);
  let data = { count: 0, step: 5, values: [] }, points = [], scale = null, hover = null, running = false, painted = 0;
  let from = 0, to = 0, began = 0;          // de rechterkant schuift van meting from naar meting to

  const edge = (now) => (still.matches ? to : from + (to - from) * Math.min(1, (now - began) / (data.step * 1000)));
  function paint(now) {
    const right = edge(now), first = data.count - data.values.length + 1;      // nummer van de oudste meting
    const x = (i) => ((first + i - right + SPAN) / SPAN) * W;
    const aim = range(Math.min(...points), Math.max(...points)), ease = !scale || still.matches ? 1 : 1 - Math.exp((painted - now) / 250);
    scale = aim.map((value, i) => (scale ? scale[i] + (value - scale[i]) * ease : value));
    painted = now;
    const y = (value) => H - 3 - ((value - scale[0]) / (scale[1] - scale[0])) * (H - 7);
    const at = (i, value) => `${x(i).toFixed(2)} ${y(value).toFixed(2)}`;
    const d = points.map((v, i) => (i ? `C${at(i - 2 / 3, points[i - 1] + slope(points, i - 1) / 3)} ${at(i - 1 / 3, v - slope(points, i) / 3)} ${at(i, v)}` : `M${at(0, v)}`)).join("");
    line.setAttribute("d", d);
    area.setAttribute("d", `${d}V${H}H${x(0).toFixed(2)}Z`);
    const share = hover ?? 1;
    hair.hidden = hover === null;
    hair.style.left = dot.style.left = `${share * 100}%`;
    dot.style.top = `${y(height(points, right - (1 - share) * SPAN - first)).toFixed(2)}px`;
  }
  function run(now) {
    running = el.isConnected && !still.matches;
    if (!running) return;
    if (now - painted >= FRAME) paint(now);
    requestAnimationFrame(run);
  }
  onPoint(el, (e) => {
    if (e) {
      const box = el.getBoundingClientRect(), oldest = (edge(performance.now()) - (data.count - data.values.length + 1)) / SPAN;
      hover = Math.max(0, 1 - oldest, Math.min(1, (e.clientX - box.left) / box.width));
    } else hover = null;
    paint(performance.now());
    onread();
  });
  return {
    el,
    update({ count, step, values }) {
      const now = performance.now(), next = count - REACH;
      data = { count, step, values };
      points = smooth(values);
      el.hidden = points.length < 2;
      if (el.hidden) return;
      const seen = edge(now);
      // Na een pauze (of een herstart van de server) begint de lijn opnieuw in plaats van lang in te halen.
      from = next >= seen && next - seen <= REACH ? seen : next - 1;
      to = next;
      began = now;
      if (still.matches) paint(now);
      else if (!running) { running = true; requestAnimationFrame(run); }
    },
    // De aangewezen meting, of null.
    reading() {
      if (hover === null || el.hidden) return null;
      const back = Math.round(data.count - edge(performance.now()) + (1 - hover) * SPAN), seconds = back * data.step;
      return { value: data.values[Math.max(0, data.values.length - 1 - back)], ago: `${seconds < 60 ? `${seconds} sec` : `${number(seconds / 60, 1)} min`} geleden` };
    },
  };
}

// Een staafje per schijf: hoe vol hij is. Vanaf 90% rood, net als het vlaggetje met het percentage.
export function levels({ onread }) {
  const el = h("div", { class: "beside levels", "aria-hidden": "true" });
  let disks = [], name = null;
  const mark = () => {
    el.classList.toggle("picking", name !== null);
    disks.forEach((disk, i) => el.children[i].classList.toggle("on", disk.name === name));
  };
  onPoint(el, (e) => {
    const index = e ? [...el.children].indexOf(e.target.closest(".levels > span")) : -1;
    name = index < 0 ? null : disks[index].name;
    mark();
    onread();
  });
  return {
    el,
    update(found) {
      disks = found;
      if (!disks.some((disk) => disk.name === name)) name = null;
      renew(el, disks.map((disk) => ({ name: disk.name, percent: disk.percent })), { key: (disk) => disk.name, live: true,
        make: (disk) => h("span", {}, h("i", {}, h("b", { class: disk.percent >= 90 ? "full" : "", style: `height:${disk.percent}%` }))) });
      mark();
    },
    reading: () => disks.find((disk) => disk.name === name) || null,
  };
}

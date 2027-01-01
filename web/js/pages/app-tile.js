// Tegel van een app, en het verslepen ervan.
import { h } from "../dom.js";
import { icon } from "../icons.js";
import { address, countOpened, picture } from "./app-actions.js";

const STATES = { aan: ["ok", "Aan"], deels: ["warn", "Deels aan"], uit: ["", "Uit"] };

// Een teken zonder woord: de betekenis staat erbij als je het aanwijst en voor wie de pagina laat voorlezen.
const sign = (kind, text, content) => h("span", { class: kind, role: "img", title: text, "aria-label": text }, content);

// Klik opent de app. Een app zonder adres opent zijn eigen pagina. Met edit staat het potlood erbij.
export function tile(app, { edit = false } = {}) {
  const link = address(app), [kind, text] = STATES[app.state];
  return h("div", { class: `tile ${app.state}`, "data-app": app.name },
    h("a", { class: "open", href: link || `#/app/${app.name}`, target: link ? "_blank" : null, rel: "noopener", draggable: "false", title: `${app.title} ${link ? "openen" : "bewerken"}`,
      onclick: link ? () => countOpened(app) : null },
      picture(app), h("span", { class: "title" }, sign(`dot ${kind}`, text), h("b", { class: "cut" }, app.title)),
      app.update ? sign("fresh", "Update beschikbaar", icon("up")) : null),
    edit ? h("a", { class: "ib", href: `#/app/${app.name}`, title: "Bewerken", "aria-label": `${app.title} bewerken`, draggable: "false" }, icon("edit")) : null);
}

const still = matchMedia("(prefers-reduced-motion: reduce)");
const SETTLE = { duration: 260, easing: "cubic-bezier(.2, .9, .3, 1)" };

// Volgorde slepen: met de muis na een kleine beweging, met een vinger na even vasthouden. De tegel volgt de aanwijzer
// precies vanaf de plek waar je hem pakt; de andere schuiven opzij vanaf waar ze op dat moment staan.
export function sortable(grid, done) {
  let held = null, grab = null, start = null, pointer = null, timer = 0, moving = false, dragged = false, before = "";
  const order = () => [...grid.children].map((el) => el.dataset.app);
  const stopScroll = (e) => e.preventDefault();

  function begin() {
    moving = dragged = true;
    before = order().join();
    const box = held.getBoundingClientRect();
    grab = [start[0] - box.left, start[1] - box.top];
    held.classList.add("held");
    addEventListener("touchmove", stopScroll, { passive: false });
    follow();
  }
  // Zet de tegel onder de aanwijzer, hoe het raster ook net verschoven is.
  function follow() {
    held.style.transform = "";
    const spot = grid.getBoundingClientRect();
    held.style.transform = `translate(${pointer[0] - grab[0] - spot.left - held.offsetLeft + grid.offsetLeft}px, ${pointer[1] - grab[1] - spot.top - held.offsetTop + grid.offsetTop}px)`;
  }
  function place(over) {
    const others = [...grid.children].filter((el) => el !== held);
    const from = new Map(others.map((el) => [el, el.getBoundingClientRect()]));
    const all = [...grid.children];
    if (all.indexOf(over) > all.indexOf(held)) over.after(held); else over.before(held);
    if (still.matches) return;
    for (const el of others) {
      for (const running of el.getAnimations()) if (running.id === "shift") running.cancel();
      const old = from.get(el), now = el.getBoundingClientRect();
      if (old.left !== now.left || old.top !== now.top) {
        el.animate([{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: "none" }], { ...SETTLE, id: "shift" });
      }
    }
  }
  const move = (e) => {
    pointer = [e.clientX, e.clientY];
    if (!moving) {
      if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 6) return;
      if (e.pointerType !== "mouse") return end();   // met een vinger is dit scrollen
      begin();
    }
    const over = [...grid.children].find((el) => el !== held && inSlot(el, pointer));
    if (over) place(over);
    follow();
  };
  // De vaste plek van een tegel in het raster, ook als hij nog onderweg is.
  function inSlot(el, [x, y]) {
    const spot = grid.getBoundingClientRect();
    const left = spot.left + el.offsetLeft - grid.offsetLeft, top = spot.top + el.offsetTop - grid.offsetTop;
    return x > left && x < left + el.offsetWidth && y > top && y < top + el.offsetHeight;
  }
  function end() {
    clearTimeout(timer);
    for (const [type, work] of [["pointermove", move], ["pointerup", end], ["pointercancel", end], ["touchmove", stopScroll]]) removeEventListener(type, work);
    const el = held, moved = moving;
    held = null;
    moving = false;
    if (!moved) return;
    const from = el.style.transform;
    el.style.transform = "";
    el.classList.remove("held");
    if (!still.matches) el.animate([{ transform: from }, { transform: "none" }], SETTLE);
    if (order().join() !== before) done(order());
  }
  // De klik die op het loslaten volgt, hoort bij het slepen en opent dus niets. Een klik met het toetsenbord heeft detail 0.
  grid.addEventListener("click", (e) => { if (dragged && e.detail) { e.preventDefault(); e.stopPropagation(); } }, true);
  grid.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (e.button || held || e.target.closest(".ib")) return;
    held = e.target.closest(".tile");
    if (!held) return;
    start = pointer = [e.clientX, e.clientY];
    if (e.pointerType !== "mouse") timer = setTimeout(begin, 400);
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  });
  return () => held !== null;   // al vanaf het indrukken: de tegel onder de muis mag niet vervangen worden
}

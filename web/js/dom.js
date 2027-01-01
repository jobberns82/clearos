// Elementen maken en lijsten bijwerken.
const PROPERTIES = new Set(["value", "checked", "disabled", "readOnly"]);

// h("a", { class: "btn", href: "#/apps", onclick: fn }, "Tekst", anderElement). Lege kinderen worden overgeslagen.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (PROPERTIES.has(key)) el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...present(children));
  return el;
}
const present = (children) => children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== "");

export const fill = (el, ...children) => el.replaceChildren(...present(children));

// Houd een lijst gelijk met de gegevens en raak alleen aan wat veranderde, zodat een klik, selectie of sleepactie
// nooit verloren gaat door het verversen. Elk item heeft een vaste sleutel; make maakt het element.
// live: de cijfers in een rij veranderen steeds. De rij blijft dan staan en alleen de gewijzigde cellen worden vervangen.
export function renew(box, items, { key, make, live = false }) {
  const before = box.drawn || new Map();
  const after = new Map();
  for (const item of items) {
    const id = key(item), facts = JSON.stringify(item);
    let entry = before.get(id);
    if (!entry || entry.facts !== facts) {
      const el = make(item);
      if (entry && live) refresh(entry.el, el);
      entry = { el: entry && live ? entry.el : el, facts };
    }
    after.set(id, entry);
  }
  box.drawn = after;
  const wanted = [...after.values()].map((entry) => entry.el), keep = new Set(wanted);
  for (const el of [...box.children]) if (!keep.has(el)) el.remove();
  wanted.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
}

function refresh(el, fresh) {
  if (el.children.length !== fresh.children.length) el.replaceChildren(...fresh.childNodes);
  else [...fresh.children].forEach((cell, i) => { if (!el.children[i].isEqualNode(cell)) el.children[i].replaceWith(cell); });
}

// Herhaal zolang de pagina open is. Een tabblad op de achtergrond hoeft niets te verversen.
export function every(page, ms, work) {
  const tick = async () => {
    if (!page.isConnected) return;
    try { if (!document.hidden) await work(); } catch { /* volgende ronde opnieuw */ }
    setTimeout(tick, ms);
  };
  setTimeout(tick, ms);
}

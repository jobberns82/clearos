// Cijfervak van Dashboard en Monitor. Het vak blijft staan; alleen de cijfers wisselen.
// content staat onder de cijfers, beside rechts ernaast.
import { h, fill } from "../dom.js";
import { icon } from "../icons.js";

export function stat({ href, symbol, title, foot = "", feature = false, content = null, beside = null }) {
  const sub = h("small", {}, "\u00a0"), value = h("div", { class: "value" }, "–");
  const el = h("a", { class: `stat${feature ? " feature" : ""}`, href },
    h("div", { class: `body${beside ? " split" : ""}` }, h("div", { class: "top-line" }, h("span", { class: "ic" }, icon(symbol)), h("div", {}, h("h3", {}, title), sub)), value, content, beside),
    foot ? h("div", { class: "foot" }, foot, icon("right")) : null);
  return {
    el,
    // percent komt als vlaggetje naast de waarde; pair zijn twee waarden naast elkaar.
    update({ text, main, percent = null, pair = null }) {
      sub.textContent = text || "\u00a0";
      value.classList.toggle("pair", !!pair);
      fill(value, pair ? pair.map((v, i) => h("span", { class: i ? "second" : "" }, v)) : main,
        percent === null ? null : h("span", { class: `pill${percent >= 90 ? " full" : ""}` }, `${Math.round(percent)}%`));
    },
  };
}

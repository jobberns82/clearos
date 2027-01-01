// Terminal op de server, als de ingelogde gebruiker. Sluit zodra je de pagina verlaat.
import { h } from "../dom.js";
import { head, panel } from "../ui.js";
import { connect } from "../console.js";

export default function terminal(page, _rest, { session }) {
  const screen = h("div", { class: "term screen" });
  page.append(head("Terminal", `Draait als ${session.user}, niet als root`).el, panel("Serverterminal", screen));
  addEventListener("hashchange", connect(screen), { once: true });
}

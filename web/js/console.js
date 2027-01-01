// Terminal met xterm.js. Die is groot en alleen hiervoor nodig, dus hij wordt pas dan opgehaald.
import { h } from "./dom.js";
import { attempt } from "./ui.js";

let loading = null;
const load = (tag, props) => new Promise((resolve, reject) => {
  document.head.append(h(tag, { ...props, onload: resolve, onerror: () => reject(new Error("De terminal kon niet worden geladen")) }));
});
function loadXterm() {
  loading ??= Promise.all([load("link", { rel: "stylesheet", href: "vendor/xterm.css" }),
    load("script", { src: "vendor/xterm.js" }).then(() => load("script", { src: "vendor/addon-fit.js" }))]);
  loading.catch(() => { loading = null; });
  return loading;
}

// Verbind een vak met de server. Zonder container vraagt de server eerst het wachtwoord. Geeft de functie om te stoppen.
export function connect(box, container = "") {
  let stop = null, stopped = false;
  attempt(async () => {
    await loadXterm();
    if (!stopped) stop = open(box, container);
  });
  return () => { stopped = true; stop?.(); stop = null; };
}

function open(box, container) {
  const term = new window.Terminal({ cursorBlink: true, fontSize: 13, theme: { background: "#0d1315", foreground: "#d5e4e8" } });
  const fit = new window.FitAddon.FitAddon();
  term.loadAddon(fit);
  const inner = h("div", { style: "height:100%" });   // zonder witruimte, anders past er een regel te veel in
  box.append(inner);
  term.open(inner);
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/terminal?container=${encodeURIComponent(container)}`);
  socket.binaryType = "arraybuffer";
  const send = (value) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value)); };
  const resize = () => { if (box.isConnected) { fit.fit(); send({ size: [term.cols, term.rows] }); } };
  socket.onmessage = (e) => term.write(new Uint8Array(e.data));
  socket.onclose = () => term.write("\r\n[verbinding gesloten]\r\n");
  socket.onopen = () => { resize(); term.focus(); };
  // Na het wachtwoord begint de shell pas; die moet de maat van het vak nog horen.
  term.onData((data) => { send({ in: data }); if (data === "\r") setTimeout(resize, 300); });
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  return () => { observer.disconnect(); socket.onclose = null; socket.close(); term.dispose(); };
}

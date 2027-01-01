// Wat je met een app kunt doen. Gebruikt op Dashboard, Apps en de pagina van een app.
import { h } from "../dom.js";
import { api } from "../api.js";
import { attempt, avatar, confirm, dialog, facts, iconButton, menu, row, showText, actions, state, table } from "../ui.js";
import { connect } from "../console.js";

export const picture = (app) => (app.logo ? h("img", { class: "av", src: `/api/apps/${app.name}/logo?v=${app.logo}`, alt: "", draggable: "false" }) : avatar(app.name, app.title || app.name));
export const address = (app) => app.url || (app.port ? `http://${location.hostname.includes(":") ? `[${location.hostname}]` : location.hostname}:${app.port}` : "");
export const appState = (app) => ({ aan: state("ok", "Aan"), deels: state("warn", "Deels aan"), uit: state("", "Uit") })[app.state];

// Telt mee voor "Vaakst gebruikt". Mislukt dat, dan opent de app gewoon.
export const countOpened = (app) => { api(`/api/apps/${app.name}/opened`, {}).catch(() => { /* niet belangrijk */ }); };

export const act = (name, action, service) => attempt(() => api(`/api/apps/${name}/action`, { action, service }));

const showLogs = (name, service) => attempt(async () => {
  const { logs } = await api(`/api/apps/${name}/logs${service ? `?service=${encodeURIComponent(service)}` : ""}`);
  showText(`Logs van ${service || name}`, logs || "Nog geen logregels");
});

const showInfo = (name) => attempt(async () => {
  const data = await api(`/api/apps/${name}/info`);
  dialog(`Info over ${name}`, facts([["Appdata", data.appdata], ["Compose", data.folder],
    ...data.containers.map((c) => [c.service, `${c.image}, ${c.status}`]), ...data.mounts.map((m, i) => [i ? "\u00a0" : "Mappen", m.host])]), null, { big: true });
});

function openTerminal(container) {
  const screen = h("div", { class: "term screen" });
  const { el } = dialog(`Terminal in ${container}`, screen, null, { big: true });
  el.addEventListener("close", connect(screen, container));
}

function showContainers(app) {
  const list = table("minmax(0, 1fr) minmax(0, 1fr) auto", "minmax(0, 1fr) auto", ["Container", h("span", { class: "x" }, "Status"), ""]);
  const { close } = dialog(`Containers van ${app.title}`, list.el, null, { big: true });
  const run = (action, service) => { act(app.name, action, service); close(); };
  list.rows.append(...app.containers.map((c) => {
    const on = c.state === "running";
    return row(state(on ? "ok" : "", c.service), h("span", { class: "x soft" }, c.status), actions(
      iconButton("restart", "Herstarten", () => run("restart", c.service)), iconButton(on ? "stop" : "play", on ? "Stoppen" : "Starten", () => run(on ? "stop" : "start", c.service)),
      iconButton("log", "Logs", () => showLogs(app.name, c.service)), iconButton("terminal", "Terminal", () => openTerminal(c.name), { disabled: !on })));
  }));
}

// De iconen boven de pagina van een app.
export function toolbar(app, removed) {
  const on = app.state !== "uit", running = app.containers.find((c) => c.state === "running");
  return [
    iconButton("restart", "Herstarten", () => act(app.name, "restart")),
    iconButton(on ? "stop" : "play", on ? "Stoppen" : "Starten", () => act(app.name, on ? "stop" : "start")),
    iconButton("info", "Info", () => showInfo(app.name)),
    iconButton("log", "Logs", () => showLogs(app.name)),
    iconButton("terminal", "Terminal", () => openTerminal(running.name), { disabled: !running }),
    iconButton("more", "Meer", (e) => menu(e.currentTarget, [
      app.containers.length > 1 && ["apps", "Containers", () => showContainers(app)],
      ["shield", "Rechten herstellen", () => act(app.name, "rechten")],
      ["trash", "Verwijderen", () => confirm(`${app.title} verwijderen?`, "De containers en de compose worden verwijderd. De appdata blijft staan.", "Verwijderen",
        async () => { await api(`/api/apps/${app.name}/action`, { action: "delete" }); removed(); })]])),
  ];
}

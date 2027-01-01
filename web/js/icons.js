// Lijniconen op een raster van 24 bij 24.
const PATHS = {
  dashboard: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  monitor: "M3 12h4l3-8 4 16 3-8h4",
  apps: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  disk: "M3 13l3-7.5h12l3 7.5v6H3zM3 13h18M7 16h.01M11 16h.01",
  files: "M6 3h8l5 5v13H6zM14 3v5h5",
  share: "M3 7h6l2 2h10v10H3zM12 13v3",
  users: "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 010 7M19 15c2 1 3 3 3 6",
  sync: "M4 12a8 8 0 0113.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 01-13.7 5.6L4 15M4 20v-5h5",
  settings: "M10.3 2.5h3.4l.5 2.7 1.6.9 2.6-.9 1.7 2.9-2.1 1.8v1.9l2.1 1.8-1.7 2.9-2.6-.9-1.6.9-.5 2.7h-3.4l-.5-2.7-1.6-.9-2.6.9-1.7-2.9L6 11.8V9.9L3.9 8.1l1.7-2.9 2.6.9 1.6-.9zM12 14a3 3 0 100-6 3 3 0 000 6z",
  terminal: "M4 5h16v14H4zM8 10l3 2-3 2M13 15h4",
  log: "M5 6h14M5 10h14M5 14h10M5 18h8",
  logout: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
  left: "M19 12H5M11 6l-6 6 6 6",
  right: "M5 12h14M13 6l6 6-6 6",
  up: "M12 20V6M6 11l6-6 6 6",
  chevron: "M6 9l6 6 6-6",
  plus: "M12 5v14M5 12h14",
  edit: "M4 20l4-1L19 8l-3-3L5 16z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  close: "M6 6l12 12M18 6L6 18",
  trash: "M4 7h16M9 7V4h6v3M18 7l-1 13H7L6 7",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5",
  bell: "M6 16V10a6 6 0 0112 0v6l2 2H4zM10 21h4",
  restart: "M4 12a8 8 0 108-8 8 8 0 00-6 3M6 3v4h4",
  stop: "M7 7h10v10H7z",
  play: "M8 5l11 7-11 7z",
  info: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8h.01",
  cpu: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  memory: "M3 8h18v8H3zM7 16v3M12 16v3M17 16v3",
  network: "M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4",
  heat: "M10 14V5a2 2 0 014 0v9a4 4 0 11-4 0zM12 9v8",
  folder: "M3 6h6l2 2h10v11H3z",
  download: "M12 4v12M6 11l6 6 6-6M5 20h14",
  menu: "M4 7h16M4 12h16M4 17h16",
  power: "M12 3v9M7 6a8 8 0 1010 0",
  key: "M14 10a4 4 0 10-4 4l1-1M12 12l8 8M17 17l2-2",
  shield: "M12 21c5-2 8-5 8-10V6l-8-3-8 3v5c0 5 3 8 8 10z",
  sun: "M12 16a4 4 0 100-8 4 4 0 000 8zM12 3v1M12 20v1M5.6 5.6l.7.7M17.7 17.7l.7.7M3 12h1M20 12h1M5.6 18.4l.7-.7M17.7 6.3l.7-.7",
  moon: "M20 14A8 8 0 1110 4a6.5 6.5 0 0010 10z",
  drop: "M12 2c3.6 4.2 7 7.9 7 12.4a7 7 0 01-14 0C5 9.9 8.4 6.2 12 2zM16.65 14.2A4.65 4.65 0 0112 18.85a.95.95 0 010-1.9A2.75 2.75 0 0014.75 14.2a.95.95 0 011.9 0z",
};
const NS = "http://www.w3.org/2000/svg";

export function svg(tag, attributes = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  el.append(...children);
  return el;
}

export const icon = (name) =>
  svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", ...(name === "more" ? { class: "bold" } : {}) }, svg("path", { d: PATHS[name] }));

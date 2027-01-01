// Getallen en tijden zoals ze in beeld komen.
export const number = (n, digits = 0) => n.toLocaleString("nl-NL", { maximumFractionDigits: digits });
export const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`;

function scaled(value, units, step) {
  let i = 0;
  while (value >= step - .5 && i < units.length - 1) { value /= step; i++; }
  return `${number(value, i && value < 10 ? 1 : 0)} ${units[i]}`;
}
export const bytes = (n) => scaled(n, ["B", "kB", "MB", "GB", "TB"], 1000);
export const bits = (n) => scaled(n * 8, ["bit/s", "kbit/s", "Mbit/s", "Gbit/s"], 1000);   // bytes per seconde in
export const percent = (n) => `${number(n, n < 10 ? 1 : 0)}%`;
export const rate = (n) => `${bytes(n)}/s`;
export const degrees = (n) => `${number(n)} °C`;
export const hertz = (mhz) => (mhz >= 1000 ? `${number(mhz / 1000, 2)} GHz` : `${number(mhz)} MHz`);
export const link = (mbit) => (mbit >= 1000 ? `${number(mbit / 1000, 1)} Gbit/s` : `${number(mbit)} Mbit/s`);

export const clock = (date) => date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
export const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("nl-NL");
export const moment = (seconds) => new Date(seconds * 1000).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export function since(seconds) {
  const days = Math.floor(seconds / 86400), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60);
  return days ? plural(days, "dag", "dagen") : hours ? `${hours} uur` : plural(minutes, "minuut", "minuten");
}

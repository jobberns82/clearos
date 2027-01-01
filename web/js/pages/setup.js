// Eerste start: waar komt de appdata?
import { h, every, fill } from "../dom.js";
import { api } from "../api.js";
import { bytes } from "../format.js";
import { attempt, brand, button, jobNote, table } from "../ui.js";

export default async function setup(root, done) {
  const list = table("minmax(0, 1fr) auto", "minmax(0, 1fr) auto"), notes = h("div", { class: "notes" });
  let busy = false;
  fill(root, h("div", { class: "login setup" }, h("div", { class: "panel stack" }, brand(),
    h("div", {}, h("b", {}, "Waar komt de appdata?"), h("div", { class: "soft" }, "Hier bewaren je apps hun gegevens. Later te wijzigen bij Instellingen.")), list.el, notes)));
  const choose = async (mount) => { if (await attempt(() => api("/api/appdata", { mount }))) done(); };
  const mount = (part) => attempt(async () => { await api("/api/disks/mount", { device: part.path }); await draw(); });
  const line = (text, control) => h("div", { class: "tr" }, h("span", {}, text), control);
  async function draw() {
    const { disks, job } = await api("/api/disks");
    const parts = disks.filter((d) => !d.system).flatMap((d) => d.parts.filter((p) => p.fstype).map((p) => ({ ...p, model: d.model })));
    fill(list.rows, line("Systeemschijf", button("Kiezen", () => choose(""), { kind: "sm pri" })), parts.map((p) =>
      line(`${p.label || p.model}, ${bytes(p.size)}, ${p.fstype}`, p.mounts.length ? button("Kiezen", () => choose(p.mounts[0]), { kind: "sm" }) : button("Aankoppelen", () => mount(p), { kind: "sm" }))));
    fill(notes, jobNote(job));
    busy = job?.status === "bezig";
  }
  await attempt(draw);
  every(list.el, 1000, async () => { if (busy) await draw(); });
}

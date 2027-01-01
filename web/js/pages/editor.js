// App toevoegen en bewerken. De compose-tekst is de baas, het formulier volgt.
import { h, every, fill } from "../dom.js";
import { icon } from "../icons.js";
import { api } from "../api.js";
import { attempt, avatar, button, head, jobNote, panel, toast } from "../ui.js";
import { picture, toolbar } from "./app-actions.js";
import { createSync } from "./compose-sync.js";
import { createForm } from "./compose-form.js";

const LOGO_LIMIT = 3 * 1024 * 1024, COMPOSE_LIMIT = 1024 * 1024;
const field = (label, input) => h("label", { class: "field" }, h("span", {}, label), input);
const toApps = () => { location.hash = "#/apps"; };

export default async function editor(page, [id]) {
  const app = id ? await api(`/api/apps/${encodeURIComponent(id)}`) : { name: "", title: "", url: "", text: "", logo: 0, auto: false };

  const name = h("input", { name: "name", value: app.name, readOnly: !!id, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const title = h("input", { name: "title", value: app.title, placeholder: app.name, autocomplete: "off" });
  const url = h("input", { name: "url", value: app.url, placeholder: "Automatisch: eerste poort", autocomplete: "off", inputmode: "url" });
  const auto = h("input", { type: "checkbox", name: "auto", checked: app.auto });
  const logo = logoField(id ? app : null);
  const text = h("textarea", { name: "compose", value: app.text, "aria-label": "Compose", placeholder: "Plak hier je compose of sleep er een yaml-bestand in",
    spellcheck: "false", autocapitalize: "off", autocomplete: "off" });
  const notes = h("div", { class: "notes" }), problem = h("div", { class: "note warn", role: "status", hidden: true }), formBox = h("div", { class: "form" });

  const sync = createSync({
    text, isNew: !id,
    onForm: (data) => form.render(data),
    onProblem: (message) => {
      problem.hidden = !message;
      problem.textContent = message ? `${message}. Het formulier toont de laatste geldige stand.` : "";
      form.lock(!!message);
    },
    onName: (suggestion) => { if (!id && !name.value) name.value = suggestion; },
  });
  const form = createForm(formBox, sync);
  text.addEventListener("input", () => sync.typed());
  acceptFile(text, () => sync.typed());

  const save = button(id ? "Opslaan" : "Installeren", async () => {
    await sync.settled();   // eerst alle wijzigingen uit het formulier in de tekst
    try {
      await api("/api/apps", { name: name.value.trim(), title: title.value, url: url.value, auto: auto.checked, logo: logo.data, text: text.value, new: !id });
      toApps();
    } catch (error) {
      const open = (error.data?.missing || []).map((m) => m.name);
      form.mark(open);
      fill(notes, h("div", { class: `note ${open.length ? "warn" : "bad"}`, role: "alert" }, error.message));
      notes.scrollIntoView({ block: "nearest" });
    }
  }, { kind: "pri" });

  const tools = h("div", { class: "line" });
  const top = head(id ? app.title || app.name : "Nieuwe app", "", tools, save);
  top.el.prepend(h("a", { class: "sq round", href: "#/apps", title: "Terug", "aria-label": "Terug naar Apps" }, icon("left")));
  page.append(top.el, notes,
    panel("App", h("div", { class: "stack" }, h("div", { class: "two" }, field("Naam", name), field("Weergavenaam", title), field("Link", url), field("Logo", logo.el)),
      h("label", { class: "check" }, auto, "Automatisch bijwerken"))),
    panel("Compose", text, id ? h("a", { class: "btn sm", href: `/api/apps/${id}/compose`, download: "" }, icon("download"), "Downloaden") : null),
    problem, formBox);

  if (id) {
    const refresh = async () => {
      const data = await api("/api/apps"), current = data.apps.find((a) => a.name === id);
      if (!current) return;
      const facts = JSON.stringify([current.state, current.title, current.containers]);
      if (tools.facts !== facts) { tools.facts = facts; fill(tools, toolbar(current, toApps)); }
      const job = data.jobs[`app:${id}`], news = JSON.stringify(job || null);
      if (notes.facts !== news) { notes.facts = news; if (job) fill(notes, jobNote(job)); }
    };
    attempt(refresh);
    every(page, 3000, refresh);
  }
  sync.typed(true);
}

// Logo kiezen, met een voorbeeld ernaast.
function logoField(app) {
  const shown = h("span", {}, app ? picture(app) : avatar("?", icon("apps")));
  const file = h("input", { type: "file", accept: "image/*", "aria-label": "Logo" });
  const field = { el: h("div", { class: "logo-field" }, shown, file), data: "" };
  file.addEventListener("change", () => {
    const chosen = file.files[0];
    if (!chosen) return;
    if (chosen.size > LOGO_LIMIT) { file.value = ""; return toast("Het logo is groter dan 3 MB", "error"); }
    const reader = new FileReader();
    reader.onload = () => { field.data = reader.result; fill(shown, h("img", { class: "av", src: field.data, alt: "" })); };
    reader.readAsDataURL(chosen);
  });
  return field;
}

// Een yaml-bestand in het tekstveld slepen vervangt de tekst, net als plakken.
function acceptFile(text, changed) {
  const mark = (on) => text.classList.toggle("dropping", on);
  text.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); mark(true); } });
  text.addEventListener("dragleave", () => mark(false));
  text.addEventListener("drop", async (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    mark(false);
    if (file.size > COMPOSE_LIMIT) return toast("Dit bestand is te groot voor een compose", "error");
    const content = await file.text();
    if (content.includes("\0")) return toast("Dit is geen tekstbestand", "error");
    text.value = content;
    changed();
  });
}

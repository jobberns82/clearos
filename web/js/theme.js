// Kleurthema en licht of donker. Geen module, zodat het vóór het tekenen klaar is en er geen flits is.
(() => {
  const root = document.documentElement.dataset;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const read = (key, standard) => { try { return localStorage.getItem(key) || standard; } catch { return standard; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* geen opslag: geldt tot verversen */ } };
  const look = { theme: read("clearos-kleur", "standaard"), choice: read("clearos-thema", "auto") };

  function apply() {
    root.theme = look.theme;
    root.mode = look.choice === "auto" ? (dark.matches ? "dark" : "light") : look.choice;
  }
  dark.addEventListener("change", apply);
  window.look = {
    get theme() { return look.theme; },
    get choice() { return look.choice; },
    setTheme(value) { look.theme = value; save("clearos-kleur", value); apply(); },
    setMode(value) { look.choice = value; save("clearos-thema", value); apply(); },
  };
  apply();
})();

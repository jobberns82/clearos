// Herstarten en afsluiten, vanuit het menu en Instellingen.
import { h } from "./dom.js";
import { alive, api } from "./api.js";
import { confirm, dialog, toast } from "./ui.js";

export const restart = () => confirm("Server herstarten?", "Alle apps en shares zijn even niet bereikbaar. Na de herstart laadt deze pagina vanzelf opnieuw.", "Herstarten",
  async () => { await api("/api/power", { what: "restart" }); waitForServer(); });

export const shutdown = () => confirm("Server afsluiten?", "Alle apps en shares zijn niet meer bereikbaar. Aanzetten kan alleen met de aan-knop op de server zelf.", "Afsluiten",
  async () => { await api("/api/power", { what: "shutdown" }); toast("De server wordt afgesloten"); });

// Wacht tot de server weg is en weer terugkomt, en laad dan opnieuw.
function waitForServer() {
  dialog("Server herstart", h("div", { class: "soft" }, "Even geduld. Deze pagina laadt vanzelf opnieuw zodra de server terug is."));
  let gone = false;
  const check = async () => {
    if (!await alive()) gone = true;
    else if (gone) return location.reload();
    setTimeout(check, 3000);
  };
  setTimeout(check, 3000);
}

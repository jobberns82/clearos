// Toont meldingen van clearOS, ook als de pagina dicht is.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* geen geldige melding */ }
  event.waitUntil(self.registration.showNotification(data.title || "clearOS", { body: data.body || "", tag: "clearos", icon: "apple-touch-icon.png" }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window" }).then(([open]) => (open ? open.focus() : self.clients.openWindow("/"))));
});

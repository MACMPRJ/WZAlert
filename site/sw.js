// Service worker mínimo do Avisa Aí.
// Serve só para o navegador reconhecer o site como app instalável ("Instalar app").
// Não guarda nada em cache: tudo vem sempre da internet, então o app nunca fica desatualizado.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method === "GET" && e.request.mode === "navigate") e.respondWith(fetch(e.request));
});

/* K-AI service worker.
 * Privacidad: SOLO se cachean archivos estáticos públicos (JS/CSS/fuentes/íconos) y la página offline.
 * Nunca se cachean páginas con datos ni /api: en un teléfono compartido no quedan datos de otra persona. */
// Regla de versión: subir el número cada vez que cambie PRECACHE o la lógica de caché de este archivo
// (los assets de /_next/static llevan hash y no necesitan subida). Al cambiar el archivo el navegador
// instala el SW nuevo; "activate" borra los cachés que no empiecen con VERSION. Los handlers push/notificationclick
// no dependen de VERSION.
const VERSION = "kai-v2";
const STATIC = `${VERSION}-static`;
const PRECACHE = ["/offline", "/icons/icon-192.png", "/icons/icon-512.png", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  // Assets inmutables de Next: cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // Navegación: siempre red (datos frescos y privados); sin conexión → página offline.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline")));
  }
});

// Notificaciones push (resumen de la mañana y avance de la noche). El texto llega ya armado desde el servidor
// y solo contiene receta/meta/avance del día; nunca datos de comidas concretas.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* payload no JSON */ }
  const title = typeof d.title === "string" && d.title ? d.title : "K-AI";
  e.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === "string" ? d.body : "",
    icon: "/icons/icon-192.png", badge: "/icons/icon-192.png",
    tag: typeof d.tag === "string" ? d.tag : "kai", // la misma franja reemplaza a la anterior
    data: { url: typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (new URL(c.url).origin === self.location.origin && "focus" in c) return c.focus().then((w) => ("navigate" in w ? w.navigate(url) : w));
    return self.clients.openWindow(url);
  }));
});

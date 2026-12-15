// Service worker de Linefit: permite abrir la app sin conexión y cargarla más rápido.
// Cambia VERSION en cada publicación para que los teléfonos descarguen la nueva versión.
const VERSION = "linefit-v10";

const SHELL = [
  "./",
  "manifest.webmanifest",
  "css/styles.css",
  "js/main.js",
  "js/app.js",
  "js/auth.js",
  "js/config.js",
  "js/data.js",
  "js/modal.js",
  "js/seed.js",
  "js/schedule.js",
  "js/store.js",
  "js/util.js",
  "js/views/agenda.js",
  "js/views/classes.js",
  "js/views/community.js",
  "js/views/evalagenda.js",
  "js/views/evaluations.js",
  "js/views/home.js",
  "js/views/members.js",
  "js/views/progress.js",
  "js/views/routines.js",
  "js/views/training.js",
  "js/vendor/supabase.js",
  "assets/img/logo.jpg",
  "assets/img/fondo-gimnasio.jpg",
  "assets/img/hero-torso.jpg",
  "assets/img/card-members.jpg",
  "assets/img/socios-hero.jpg",
  "assets/img/card-routines.jpg",
  "assets/img/card-workouts.jpg",
  "assets/img/card-adherence.jpg",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Archivos propios: primero la red (para tener siempre la última versión) y,
// si no hay conexión, la copia guardada. Las llamadas a Supabase no se tocan.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match("./"))),
  );
});

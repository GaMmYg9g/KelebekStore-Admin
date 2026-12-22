
"use strict";

const CACHE_NAME = "kelebek-admin-cache-v2";

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/admin.css",
  "./js/config.js",
  "./js/admin.js",
  "./js/install.js",
  "./icons/favicon.png",
  "./icons/logo-app.png",
  "./icons/icon-192x192.png",
  "./icons/icon-512x512.png"
];

// INSTALACIÓN
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

// ACTIVACIÓN Y LIMPIEZA
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) =>
            key.startsWith("kelebek-admin-") &&
            key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// ACTUALIZACIÓN AUTOMÁTICA
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin
  ) return;

  event.respondWith(
    fetch(request)
      .then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }

        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);

        if (cached) return cached;

        if (request.mode === "navigate") {
          return caches.match("./index.html");
        }

        return new Response("Sin conexión", {
          status: 503
        });
      })
  );
});

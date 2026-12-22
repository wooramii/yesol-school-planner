const CACHE = "yesol-planner-20261222-5";
const CORE = [
  "./",
  "./index.html",
  "./style.css?v=20261222-5",
  "./js/school-data.js?v=20261222-5",
  "./js/logic.js?v=20261222-5",
  "./js/sync.js?v=20261222-5",
  "./js/ui/render.js?v=20261222-5",
  "./js/ui/catalog.js?v=20261222-5",
  "./js/ui/editor.js?v=20261222-5",
  "./js/ui/controls.js?v=20261222-5",
  "./js/ui/school-editor.js?v=20261222-5",
  "./js/ui/profile.js?v=20261222-5",
  "./js/ui/export.js?v=20261222-5",
  "./js/ui/sync.js?v=20261222-5",
  "./js/ui/responsive.js?v=20261222-5",
  "./app.js?v=20261222-5",
  "./data/yesol-2027.json",
  "./icon.svg",
  "./manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});

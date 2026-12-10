const CACHE_NAME = "cet6-vocab-cache-v5";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./sync.js",
  "./qrcode.js",
  "./vocab-data.js",
  "./synonyms-data.js",
  "./predictions-data.js",
  "./translation-data.js",
  "./manifest.webmanifest",
  "./icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // 永远不缓存 GitHub API 同步请求
  if (url.hostname === "api.github.com" || url.hostname === "gist.githubusercontent.com") {
    return;
  }
  if (event.request.method !== "GET") return;

  // 同源静态资源：网络优先、失败回退离线缓存（既能拿到最新版本又能断网秒开）
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(event.request))
    );
  }
});

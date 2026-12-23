// Minimal service worker — enables PWA installability.
// No offline caching; all requests pass through to the network.

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim())
})

// Requests are left to the browser: proxying them through the worker added
// latency to every request and broke streaming/aborted ones.
self.addEventListener("fetch", () => {})

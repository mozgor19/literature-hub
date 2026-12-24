// Shows a page that explains itself and tries again when the site can't be reached.
// Only page loads pass through here: data requests, files and sign-in are left to
// the browser, because proxying them was slower and broke streaming.
const CACHE = "offline-v1"
const OFFLINE_PAGE = "/offline.html"

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE_PAGE, { cache: "reload" }))))
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name)
    await self.registration.navigationPreload?.enable()
    await clients.claim()
  })())
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.mode !== "navigate" || request.method !== "GET" || new URL(request.url).pathname.startsWith("/api/")) return
  event.respondWith((async () => {
    try {
      return await event.preloadResponse || await fetch(request)
    } catch (error) {
      const page = await caches.match(OFFLINE_PAGE)
      if (page) return page
      throw error
    }
  })())
})

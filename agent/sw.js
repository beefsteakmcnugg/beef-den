const version = 'agent-kit-7'
const files = [
  './', './index.html', 'style.css', 'app.js', 'data.js', 'card.js', 'wifi.js',
  'guides.js', 'visit.js', 'remotes.js', 'codes.js', 'services.js',
  'qr.mjs', 'icons.svg', 'inter.woff2', 'manifest.webmanifest', 'mark.png',
  'icon.png', 'icon-large.png', 'kit.png', 'sku.png', 'remote.png', 'pc.png', 'card.png',
  '../nugget-shooter/nugget.webp'
]
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(files.map(file =>
    new Request(file, {cache:'reload'})
  ))))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('agent-kit-') && key !== version) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || (!url.href.startsWith(self.registration.scope) &&
      url.href !== new URL('../nugget-shooter/nugget.webp',self.registration.scope).href)) return
  event.respondWith(caches.open(version).then(async cache =>
    (await cache.match(event.request, {ignoreSearch:true})) || fetch(event.request)
  ))
})

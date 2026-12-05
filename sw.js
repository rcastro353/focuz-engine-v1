// Service Worker liviano para habilitar instalación PWA en /<tienda> sin consumir caché innecesaria
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Наряды ККТ</title><h1>Нет подключения</h1><p>Подключитесь к интернету и обновите страницу.</p></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )));
});

self.addEventListener('push', (event) => {
  let message;
  try { message = event.data?.json(); } catch { return; }
  if (!Number.isSafeInteger(message?.orderId) || message.orderId <= 0 || typeof message.title !== 'string') return;
  event.waitUntil(self.registration.showNotification(message.title, {
    body: `Наряд №${message.orderId}`,
    icon: '/icons/pwa-192.png',
    tag: `naryad-${message.orderId}-${message.title}`,
    data: { orderId: message.orderId },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const id = event.notification.data?.orderId;
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const url = new URL(`/naryads/${id}`, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const exact = windows.find((window) => window.url === url);
    if (exact) return exact.focus();
    return self.clients.openWindow(url);
  })());
});

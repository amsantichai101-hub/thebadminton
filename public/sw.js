self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

// Lightweight navigation pass-through satisfies PWA installability criteria without caching stale API data
self.addEventListener('fetch', function (event) {
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request));
  }
});

self.addEventListener('push', function (event) {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const title = data.title || 'Badminton Club';
    const body = data.body || 'คุณมีคิวลงสนาม';
    const url = data.url || '/?tab=home';
    const tag = data.tag || 'badminton-queue';

    const options = {
      body: body,
      icon: '/icon.png',
      badge: '/icon.png',
      tag: tag,
      renotify: true,
      vibrate: data.vibrate || [400, 150, 400],
      data: { url: url, tag: tag },
      requireInteraction: true,
    };

    event.waitUntil(
      Promise.all([
        self.registration.showNotification(title, options),
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
          for (let i = 0; i < clientList.length; i++) {
            clientList[i].postMessage({
              type: 'PUSH_RECEIVED',
              title: title,
              body: body,
              url: url,
              tag: tag,
            });
          }
        }),
      ])
    );
  } catch (error) {
    console.error('Push handling error:', error);
  }
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/?tab=home';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client.url.includes(self.registration.scope) && 'focus' in client) {
          client.postMessage({ type: 'NAVIGATE_TAB', url: targetUrl });
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('push', function (event) {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const title = data.title || 'Badminton Club';
    const body = data.body || 'คุณมีคิวลงสนาม';
    const url = data.url || '/?tab=home';

    const options = {
      body: body,
      icon: '/icon.png',
      badge: '/icon.png',
      vibrate: data.vibrate || [400, 150, 400],
      data: { url: url },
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
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

// Service worker of the site (published as sw.js at the site root by
// Render-WebconSite.py). Only for release notifications: it shows the
// message of the push Worker (push/) and opens its page on a tap. It has no
// fetch handler, so pages and caching behave exactly as without it.
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {};
  }
  const scope = self.registration.scope;
  event.waitUntil(
    self.registration.showNotification(data.title || 'New WEBCON build', {
      body: data.body || 'See what changed.',
      tag: data.tag,
      icon: scope + 'assets/favicon-192.png',
      badge: scope + 'assets/favicon-192.png',
      data: { url: data.url && data.url.startsWith(self.location.origin + '/') ? data.url : scope },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url === url);
      if (open) return open.focus();
      return self.clients.openWindow(url);
    }),
  );
});

// The browser renewed the subscription: tell the push Worker, so the next
// release still arrives. The page (webcon-push.js) registers this script as
// sw.js?push=<address of the push Worker>.
self.addEventListener('pushsubscriptionchange', (event) => {
  const api = new URL(self.location.href).searchParams.get('push');
  const old = event.oldSubscription;
  const key = old && old.options && old.options.applicationServerKey;
  if (!api || !key) return;
  event.waitUntil(
    self.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: key })
      .then((sub) =>
        fetch(api + '/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ subscription: sub.toJSON(), oldEndpoint: old.endpoint }),
        }),
      ),
  );
});

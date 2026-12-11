/* Flex PET employee portal: shows the "My day" reminders when the portal is closed.
   Upload this file next to portal.html (same folder on GitHub). The Firebase settings come from the portal itself. */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

var cfg = {};
try { cfg = JSON.parse(new URL(self.location.href).searchParams.get('cfg') || '{}'); } catch (e) { cfg = {}; }

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) { var c = list[i]; if (c.url.split('#')[0].split('?')[0] === url.split('#')[0].split('?')[0] && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});

if (cfg && cfg.apiKey && cfg.messagingSenderId) {
  firebase.initializeApp(cfg);
  firebase.messaging().onBackgroundMessage(function (p) {
    var d = (p && p.data) || {};
    return self.registration.showNotification(d.title || 'Flex PET', {
      body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, requireInteraction: true,
      dir: d.lang === 'en' ? 'ltr' : 'rtl', lang: d.lang || 'ar', data: { url: d.url || self.registration.scope }
    });
  });
}

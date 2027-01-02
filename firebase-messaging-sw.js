/* Flex PET employee portal: shows the "My day" reminders when the portal is closed.
   Upload this file next to portal.html (same folder on GitHub). The Firebase settings come from the portal itself.
   Tapping the reminder opens the portal on that task; its buttons snooze it 10 minutes or mark it done without opening the portal. */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

var cfg = {};
try { cfg = JSON.parse(new URL(self.location.href).searchParams.get('cfg') || '{}'); } catch (e) { cfg = {}; }

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

/* the installed app's name and icon chosen in the control center: the page keeps them in the 'company-app' cache (assets/company.js)
   and they are served here instead of the fixed files; every other request is left alone */
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (u.origin !== self.location.origin || u.search.indexOf('orig') >= 0) return;
  if (!/\/(page|portal)\.webmanifest$|\/assets\/icons\/(page|portal)-(180|192|512)\.png$/.test(u.pathname)) return;
  e.respondWith(caches.open('company-app').then(function (c) { return c.match(u.origin + u.pathname); }).then(function (hit) { return hit || fetch(e.request); }));
});

function portalHome(u) {
  /* the notification must open the portal itself, never the folder (which shows the GitHub README) */
  u = String(u || self.registration.scope).split('#')[0];
  var base = u.split('?')[0];
  if (/\/$/.test(base) || !/\.html?$/i.test(base)) u = base.replace(/\/?$/, '/') + 'portal.html' + (u.indexOf('?') >= 0 ? u.slice(u.indexOf('?')) : '');
  return u;
}
function taskUrl(d) {
  var u = portalHome(d && d.url);
  u = u.split('#')[0];
  return d && d.id ? u + '#task=' + encodeURIComponent(d.id) : u;
}
function sameDoc(a, b) { return a.split('#')[0].split('?')[0] === b.split('#')[0].split('?')[0]; }
function note(title, body, d) {
  return self.registration.showNotification(title, { body: body, tag: (d.tag || 'flexpet') + '-ok', dir: d.lang === 'en' ? 'ltr' : 'rtl', lang: d.lang || 'ar', silent: true, data: { url: taskUrl(d), id: d.id } });
}

self.addEventListener('notificationclick', function (e) {
  var n = e.notification, d = n.data || {};
  n.close();
  /* a bell notice: open the portal on what it is about */
  if (d.nid) {
    var hash = '#note=' + [d.kind, d.ref, d.nid].map(function (x) { return encodeURIComponent(x || ''); }).join('~'), home = portalHome(d.url);
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) { var c = list[i]; if (sameDoc(c.url, home) && 'focus' in c) { c.postMessage({ type: 'flexpet-open-note', kind: d.kind, ref: d.ref, nid: d.nid }); return c.focus(); } }
      return self.clients.openWindow(home + hash);
    }));
    return;
  }
  /* the buttons: no need to open the portal */
  if ((e.action === 'snooze' || e.action === 'done') && d.api && d.id && d.ak) {
    var en = d.lang === 'en';
    e.waitUntil(fetch(d.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'pushAct', request: { id: d.id, day: d.day, ak: d.ak, act: e.action } }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.ok === false || j.error) throw new Error((j && j.error) || 'failed');
        if (e.action === 'snooze') return note(en ? 'Snoozed 10 minutes' : 'اتأجلت ١٠ دقايق', d.title || '', d).then(function () { setTimeout(function () { self.registration.getNotifications({ tag: (d.tag || 'flexpet') + '-ok' }).then(function (l) { l.forEach(function (x) { x.close(); }); }); }, 4000); });
        return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) { list.forEach(function (c) { c.postMessage({ type: 'flexpet-task-done', id: d.id }); }); });
      })
      .catch(function () { return self.registration.showNotification(en ? 'Could not reach the portal' : 'مقدرتش أوصل للبوابة', { body: (en ? 'Open the portal to ' : 'افتح البوابة عشان ') + (e.action === 'done' ? (en ? 'mark it done.' : 'تعلّمها تمت.') : (en ? 'snooze it.' : 'تأجلها.')), tag: 'flexpet-err', data: { url: taskUrl(d), id: d.id } }); }));
    return;
  }
  /* a tap on the reminder: open the portal on that task (or bring the open portal forward and point it there) */
  var url = taskUrl(d);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (sameDoc(c.url, url) && 'focus' in c) { c.postMessage({ type: 'flexpet-open-task', id: d.id }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});

if (cfg && cfg.apiKey && cfg.messagingSenderId) {
  firebase.initializeApp(cfg);
  firebase.messaging().onBackgroundMessage(function (p) {
    var d = (p && p.data) || {};
    var acts = d.id && d.ak && d.api ? [{ action: 'snooze', title: d.snz || (d.lang === 'en' ? 'Snooze 10 min' : 'أجّل ١٠ دقايق') }, { action: 'done', title: d.done || (d.lang === 'en' ? 'Done' : 'تمت') }] : [];
    return self.registration.showNotification(d.title || 'Flex PET', {
      body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, requireInteraction: true, actions: acts,
      dir: d.lang === 'en' ? 'ltr' : 'rtl', lang: d.lang || 'ar',
      data: { url: portalHome(d.url), nid: d.nid || '', kind: d.kind || '', ref: d.ref || '', id: d.id || '', day: d.day || '', ak: d.ak || '', api: d.api || '', tag: d.tag || '', lang: d.lang || 'ar', title: d.title || '' }
    });
  });
}

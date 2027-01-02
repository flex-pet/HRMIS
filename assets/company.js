/* ==========================================================================================
   ملف إعدادات الشركة | Company settings
   لتشغيل البرنامج لشركة تانية: غيّر القيم دي بس، من غير ما تلمس page.html أو portal.html.
   To run the program for another company: change these values only.

   وباقي الحاجات خارج الملف ده | Outside this file:
     - اللوجو والألوان: من مركز التحكم ← المظهر            (logo and colours: Control center)
     - اسم التطبيق على الموبايل: page.webmanifest و portal.webmanifest   (ملفين ثابتين، المتصفح مبيقبلش غير كده)
     - أيقونة التطبيق: استبدل الصور اللي في assets/icons بنفس الأسماء
     - أسماء الشركة ومكان العمل: من مركز التحكم ← بيانات الشركة
     - السيرفر: Script properties  COMPANY_TZ و ADMIN_CODES
   ========================================================================================== */
var COMPANY = {
  nameEn: 'Flex PET',                 // short English name
  nameAr: 'فليكس بي إي تي',            // الاسم بالعربي
  serverUrl: 'https://script.google.com/macros/s/AKfycbz81xT_dJYLPapZXeD3xfyxBs15ZF10ieIauIPhw8l930rgsi0f-KbJXvPqlXSjltG7Uw/exec',     // Apps Script web app (/exec)
  passkeyUrl: 'https://flexpet-passkey.amr-elsherbiny-bbc.workers.dev',  // fingerprint sign-in service ('' = none)
  cityEn: 'Suez',                     // default place of the weather
  cityAr: 'السويس',
  lat: 29.9668,
  lon: 32.5498,
  timeZone: 'Africa/Cairo',              // clock on the home screen (the server: Script property COMPANY_TZ)
  plants: ['CP-01', 'CP-02'],            // المصانع/الفروع لو مفيش قايمة محفوظة من مركز التحكم («المصانع»)، الأول هو الافتراضي
  legalEn: 'FLEX PET (EGYPT) S.A.E.',     // الاسم القانوني في الخطابات والمطبوعات
  legalAr: 'فليكس بي إي تي (إيجيبت) ش.م.م',
  countryEn: 'Egypt',
  countryAr: 'مصر',
  siteEn: 'Flex PET Egypt - Ain Sokhna',  // مكان العمل في التوصيف الوظيفي
  siteAr: 'فليكس بي إي تي مصر - العين السخنة',
  country: 'EG',                      // الدولة: EG أو SA أو AE أو QA أو KW
  appName: 'Flex PET-HR',             // اسم تطبيق الموارد البشرية على الموبايل
  portalName: 'HR Portal'             // اسم تطبيق البوابة على الموبايل
};

/* what comes with each country on the screens; the leave rules themselves are on the server (Code.gs COUNTRY_PACKS_) */
var COMPANY_COUNTRIES = {
  EG: { ar: 'مصر', en: 'Egypt' },
  SA: { ar: 'السعودية', en: 'Saudi Arabia', cur: 'SAR', curAr: 'ريال', tz: 'Asia/Riyadh', cityAr: 'الرياض', cityEn: 'Riyadh', lat: 24.7136, lon: 46.6753,
        bv: [['الزوج أو أحد الأصول أو الفروع', 'Spouse, parent or child'], ['أخ أو أخت', 'Brother or sister']] },
  AE: { ar: 'الإمارات', en: 'United Arab Emirates', cur: 'AED', curAr: 'درهم', tz: 'Asia/Dubai', cityAr: 'دبي', cityEn: 'Dubai', lat: 25.2048, lon: 55.2708,
        bv: [['الزوج أو الزوجة', 'Spouse'], ['والد، ابن، أخ، حفيد، جد', 'Parent, child, sibling, grandchild or grandparent']] },
  QA: { ar: 'قطر', en: 'Qatar', cur: 'QAR', curAr: 'ريال', tz: 'Asia/Qatar', cityAr: 'الدوحة', cityEn: 'Doha', lat: 25.2854, lon: 51.531 },
  KW: { ar: 'الكويت', en: 'Kuwait', cur: 'KWD', curAr: 'دينار', tz: 'Asia/Kuwait', cityAr: 'مدينة الكويت', cityEn: 'Kuwait City', lat: 29.3759, lon: 47.9774 }
};

/* «بيانات الشركة» saved in the control center win over the values above (kept in this browser, sent with the sign-in look) */
var COMPANY_FIELDS = ['nameEn', 'nameAr', 'legalEn', 'legalAr', 'countryEn', 'countryAr', 'siteEn', 'siteAr', 'country', 'appName', 'portalName', 'wx'];
COMPANY.wx = '';                          // weather city chosen in the control center: lat;lon;عربي;English
var COMPANY_BUILTIN = {};
COMPANY_FIELDS.forEach(function (k) { COMPANY_BUILTIN[k] = COMPANY[k]; });
function companyProfileValues(p) {
  var o = {};
  COMPANY_FIELDS.forEach(function (k) { var v = p && typeof p[k] === 'string' ? p[k].trim() : ''; o[k] = v || COMPANY_BUILTIN[k]; });
  return o;
}
try { (function () { var s = companyProfileValues(JSON.parse(localStorage.getItem('company_profile') || 'null')); COMPANY_FIELDS.forEach(function (k) { COMPANY[k] = s[k]; }); })(); } catch (e) { /* the values above */ }
if (!COMPANY_COUNTRIES[COMPANY.country]) COMPANY.country = 'EG';
(function () { var k = COMPANY_COUNTRIES[COMPANY.country]; if (k.tz) ['tz', 'cityAr', 'cityEn', 'lat', 'lon'].forEach(function (f) { COMPANY[f === 'tz' ? 'timeZone' : f] = k[f]; }); })();
(function () { var w = String(COMPANY.wx || '').split(';'); if (w.length === 4 && isFinite(+w[0]) && isFinite(+w[1]) && w[0] && w[1]) { COMPANY.lat = +w[0]; COMPANY.lon = +w[1]; COMPANY.cityAr = w[2]; COMPANY.cityEn = w[3]; } })();
/* the app names chosen for this company (the built-in ones are already in the pages) */
function companyAppTitle() {
  var portal = /portal\.html/i.test(location.pathname), key = portal ? 'portalName' : 'appName', n = COMPANY[key];
  if (n === COMPANY_BUILTIN[key]) return;
  if (!portal) document.title = n;
  ['apple-mobile-web-app-title', 'application-name'].forEach(function (m) { var e = document.querySelector('meta[name="' + m + '"]'); if (e) e.setAttribute('content', n); });
}
document.addEventListener('DOMContentLoaded', companyAppTitle);

/* the installed app (phone / computer): name from «بيانات الشركة», icon from «المظهر»; served by firebase-messaging-sw.js */
function companyIcon(src) {
  src = /^data:image\/(png|jpeg|webp);base64,/.test(src || '') ? src : '';
  var old = null; try { old = localStorage.getItem('company_icon') || ''; } catch (e) {}
  if (src === old) return;
  try { if (src) localStorage.setItem('company_icon', src); else localStorage.removeItem('company_icon'); } catch (e) {}
  companyAppFiles(src);
}
function companyAppFiles(icon) {
  if (icon === undefined) { try { icon = localStorage.getItem('company_icon') || ''; } catch (e) { icon = ''; } }
  if (icon) ['appIcon', 'apple'].forEach(function (k) { var l = k === 'apple' ? document.querySelector('link[rel="apple-touch-icon"]') : document.getElementById(k); if (l) l.href = icon; });
  if (!window.caches || !window.fetch || !('serviceWorker' in navigator) || !/^https:$/.test(location.protocol)) return Promise.resolve();
  var names = { page: COMPANY.appName, portal: COMPANY.portalName }, built = { page: COMPANY_BUILTIN.appName, portal: COMPANY_BUILTIN.portalName };
  var own = !!icon || names.page !== built.page || names.portal !== built.portal;
  if (!own) return caches.delete('company-app').catch(function () {});
  var abs = function (p) { return new URL(p, location.href).href.split('?')[0].split('#')[0]; };
  return caches.open('company-app').then(function (c) {
    var jobs = [];
    ['page', 'portal'].forEach(function (p) {
      jobs.push(fetch(p + '.webmanifest?orig').then(function (r) { return r.json(); }).then(function (m) {
        if (names[p] !== built[p]) m.name = m.short_name = names[p];
        if (m.description) m.description = m.description.replace('Flex PET', COMPANY.nameEn);
        return c.put(abs(p + '.webmanifest'), new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/manifest+json' } }));
      }));
      [180, 192, 512].forEach(function (z) {
        var at = abs('assets/icons/' + p + '-' + z + '.png');
        if (!icon) { jobs.push(c.delete(at)); return; }
        jobs.push(new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = icon; }).then(function (i) {
          var cv = document.createElement('canvas'); cv.width = cv.height = z; var x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, z, z); x.drawImage(i, 0, 0, z, z);
          return new Promise(function (ok) { cv.toBlob(ok, 'image/png'); });
        }).then(function (b) { return c.put(at, new Response(b, { headers: { 'Content-Type': 'image/png' } })); }));
      });
    });
    return Promise.all(jobs);
  }).then(function () {
    /* one worker for the whole site: never replace the portal's (it carries the reminder settings) */
    return navigator.serviceWorker.getRegistration('./').then(function (r) { return r || navigator.serviceWorker.register('firebase-messaging-sw.js', { scope: './' }); });
  }).catch(function () {});
}
window.addEventListener('load', function () { companyAppFiles(); });
/* keeps the server's profile (null = never saved); true when it is not what this page started with */
function companyProfile(p) {
  try {
    if (p) localStorage.setItem('company_profile', JSON.stringify(p)); else localStorage.removeItem('company_profile');
    var s = companyProfileValues(p);
    return COMPANY_FIELDS.some(function (k) { return s[k] !== COMPANY[k]; });
  } catch (e) { return false; }
}

/* for another company the names written inside the screens, printouts and exported files are replaced with the ones above
   (nothing happens while the profile is the Flex PET one) */
var coName = (function () {
  /* the Flex PET wordings found in the program, the longest first */
  var SP = '[ \\u00a0_]?', AR = 'فليكس (?:بي [إا]ي تي|بيت|بت)';
  var plain = function (s) { return String(s).replace(/\s+/g, ''); };
  var RULES = [
    [new RegExp('flex' + SP + 'pet \\(egypt\\) s\\.a\\.e\\.?', 'gi'), function () { return COMPANY.legalEn; }],
    [new RegExp(AR + ' \\((?:إيجيبت|ايجيبت)\\) ش\\.م\\.م', 'g'), function () { return COMPANY.legalAr; }],
    [/flex[ \u00a0]pet egypt - ain sokhna/gi, function () { return COMPANY.siteEn; }],
    [new RegExp(AR + ' مصر - العين السخنة', 'g'), function () { return COMPANY.siteAr; }],
    [/flex[ \u00a0]pet \(egypt\)/gi, function () { return COMPANY.nameEn + ' (' + COMPANY.countryEn + ')'; }],
    [/flex[ \u00a0]pet egypt/gi, function () { return COMPANY.nameEn + ' ' + COMPANY.countryEn; }],
    [new RegExp(AR + ' \\((?:مصر|إيجيبت)\\)', 'g'), function () { return COMPANY.nameAr + ' (' + COMPANY.countryAr + ')'; }],
    [new RegExp(AR + ' مصر', 'g'), function () { return COMPANY.nameAr + ' ' + COMPANY.countryAr; }],
    [new RegExp(AR, 'g'), function () { return COMPANY.nameAr; }],
    [/FlexPET/g, function () { return plain(COMPANY.nameEn); }],
    [/Flex_PET/g, function () { return COMPANY.nameEn.trim().replace(/\s+/g, '_'); }],
    [/flex[ \u00a0]pet/gi, function () { return COMPANY.nameEn; }]
  ];
  var money = COMPANY_COUNTRIES[COMPANY.country].cur ? COMPANY_COUNTRIES[COMPANY.country] : null;
  var same = COMPANY_FIELDS.every(function (k) { return COMPANY[k] === COMPANY_BUILTIN[k]; }) && COMPANY_BUILTIN.nameEn === 'Flex PET';
  function name(s) {
    if (same || typeof s !== 'string') return s;
    RULES.forEach(function (r) { s = s.replace(r[0], r[1]); });
    if (money) s = s.replace(/\bEGP\b/g, money.cur).replace(/جنيه(?:اً|ا|ات)?(?: مصري)?/g, money.curAr);
    return s;
  }
  name.same = same;
  if (same) return name;
  var ATTRS = ['title', 'alt', 'placeholder', 'aria-label', 'content'];
  function fix(n) {
    if (n.nodeType === 3) { var v = name(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName)) return;
    ATTRS.forEach(function (a) { var x = n.getAttribute(a); if (x) { var y = name(x); if (y !== x) n.setAttribute(a, y); } });
    for (var c = n.firstChild; c; c = c.nextSibling) fix(c);
  }
  new MutationObserver(function (list) {
    list.forEach(function (m) { if (m.type === 'childList') m.addedNodes.forEach(fix); else fix(m.target); });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  fix(document.documentElement); document.addEventListener('DOMContentLoaded', function () { fix(document.documentElement); });
  /* names of downloaded files */
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) this.download = name(this.download); return click.apply(this, arguments); };
  /* print / preview windows are written as text */
  var open = window.open;
  window.open = function () {
    var w = open.apply(window, arguments);
    try { var wr = w.document.write; w.document.write = function (h) { return wr.call(w.document, name(h)); }; } catch (e) {}
    return w;
  };
  return name;
})();

/* exported Excel and PowerPoint files; called once the two libraries are on the page */
function companyWrapExports() {
  if (coName.same) return;
  var deep = function (v) {
    if (typeof v === 'string') return coName(v);
    if (Array.isArray(v)) return v.map(deep);
    if (v && Object.getPrototypeOf(v) === Object.prototype) { var o = {}; Object.keys(v).forEach(function (k) { o[k] = k === 'data' || k === 'path' ? v[k] : deep(v[k]); }); return o; }
    return v;
  };
  var X = window.XLSX;
  if (X && X.utils) {
    ['aoa_to_sheet', 'json_to_sheet', 'sheet_add_aoa'].forEach(function (f) {
      var was = X.utils[f]; if (!was) return;
      var i = f === 'sheet_add_aoa' ? 1 : 0;
      X.utils[f] = function () { var a = [].slice.call(arguments); a[i] = deep(a[i]); return was.apply(this, a); };
    });
    var wf = X.writeFile;
    if (wf) X.writeFile = function (wb, n) { var a = [].slice.call(arguments); a[1] = coName(n); return wf.apply(this, a); };
  }
  var P = window.PptxGenJS;
  if (P) window.PptxGenJS = function () {
    var p = new P(), add = p.addSlide, write = p.writeFile;
    p.addSlide = function () {
      var s = add.apply(p, arguments);
      ['addText', 'addTable'].forEach(function (f) { var was = s[f]; s[f] = function () { var a = [].slice.call(arguments); a[0] = deep(a[0]); return was.apply(s, a); }; });
      return s;
    };
    if (write) p.writeFile = function (o) { if (o && o.fileName) o.fileName = coName(o.fileName); return write.apply(p, arguments); };
    return p;
  };
}

/* The plant list saved in the control center wins over the list above. The server sends it with the sign-in look; it is kept in this browser. */
COMPANY.filePlants = (COMPANY.plants || []).slice();
function companyPlantsOk(l) { return !!(l && l.length && l.every(function (p) { return /^[A-Z0-9\u0600-\u06FF][A-Z0-9\u0600-\u06FF _-]{0,14}$/.test(p); })); }
try { (function () { var s = JSON.parse(localStorage.getItem('company_plants') || 'null'); if (companyPlantsOk(s)) COMPANY.plants = s; })(); } catch (e) { /* the list above */ }
/* renamed plants (old name -> new) and the central departments saved on the server (null = never saved) */
function companyPlantsMore() {
  try { COMPANY.plantAlias = JSON.parse(localStorage.getItem('company_plant_alias') || '{}') || {}; } catch (e) { COMPANY.plantAlias = {}; }
  try { var c = JSON.parse(localStorage.getItem('company_central') || 'null'); COMPANY.central = Array.isArray(c) ? c : null; } catch (e) { COMPANY.central = null; }
}
companyPlantsMore();
/* keeps the server's list (null = none saved); true when the list to use is no longer the one this page started with */
function companyPlants(list, alias, central) {
  try {
    if (companyPlantsOk(list)) localStorage.setItem('company_plants', JSON.stringify(list)); else localStorage.removeItem('company_plants');
    if (alias !== undefined) localStorage.setItem('company_plant_alias', JSON.stringify(alias || {}));
    if (central !== undefined) { if (Array.isArray(central)) localStorage.setItem('company_central', JSON.stringify(central)); else localStorage.removeItem('company_central'); }
    companyPlantsMore();
    var s = JSON.parse(localStorage.getItem('company_plants') || 'null');
    return JSON.stringify(companyPlantsOk(s) ? s : COMPANY.filePlants) !== JSON.stringify(COMPANY.plants);
  } catch (e) { return false; }
}

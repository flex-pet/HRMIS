/* ==========================================================================================
   ملف إعدادات الشركة | Company settings
   لتشغيل البرنامج لشركة تانية: غيّر القيم دي بس، من غير ما تلمس page.html أو portal.html.
   To run the program for another company: change these values only.

   وباقي الحاجات خارج الملف ده | Outside this file:
     - اللوجو والألوان: من مركز التحكم ← المظهر            (logo and colours: Control center)
     - اسم التطبيق على الموبايل: page.webmanifest و portal.webmanifest   (ملفين ثابتين، المتصفح مبيقبلش غير كده)
     - أيقونة التطبيق: استبدل الصور اللي في assets/icons بنفس الأسماء
     - السيرفر: Script properties  COMPANY_NAME و COMPANY_NAME_AR و COMPANY_TZ و ADMIN_CODES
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
  siteEn: 'Flex PET Egypt - Ain Sokhna',  // مكان العمل في التوصيف الوظيفي
  siteAr: 'فليكس بي إي تي مصر - العين السخنة'
};

/* for another company the name written inside the screens is replaced with the one above (nothing happens for Flex PET) */
var coName = (function () {
  var EN = /Flex[ \u00a0]PET|FLEX[ \u00a0]PET/g, AR = /فليكس بي إي تي/g;
  var same = COMPANY.nameEn === 'Flex PET' && COMPANY.nameAr === 'فليكس بي إي تي';
  function name(s) { return same || s == null ? s : String(s).replace(EN, function () { return COMPANY.nameEn; }).replace(AR, function () { return COMPANY.nameAr; }); }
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
  /* print / preview windows are written as text */
  var open = window.open;
  window.open = function () {
    var w = open.apply(window, arguments);
    try { var wr = w.document.write; w.document.write = function (h) { return wr.call(w.document, name(h)); }; } catch (e) {}
    return w;
  };
  return name;
})();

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

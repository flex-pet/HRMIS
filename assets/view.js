/* What the super admin chose to hide from the welcome cards and the personal data (display only, not a permission).
   Group: [id, Arabic, English, [items]]; item: [key, Arabic, English, other English labels of the same field]. */
var COMPANY_VIEW = [
  ['welcome', 'كروت الترحيب', 'Welcome cards', [['w.card', 'كارت التحية كله', 'The whole greeting card'], ['w.hello', 'جملة التحية', 'Greeting line'], ['w.date', 'التاريخ', 'Date'], ['w.wx', 'الطقس', 'Weather'], ['w.day', 'كارت «يومي»', '"My day" card'], ['w.cal', 'التقويم', 'Calendar']]],
  ['card', 'كارت الموظف', 'Employee card', [['c.card', 'كارت الموظف كله (البوابة)', 'The whole employee card (portal)'], ['c.photo', 'الصورة (البوابة)', 'Photo (portal)'], ['c.role', 'بادج الصلاحية (البوابة)', 'Role badge (portal)'], ['c.pos', 'الوظيفة', 'Position'], ['c.plant', 'المصنع', 'Plant'], ['c.dept', 'الإدارة', 'Department'], ['c.cls', 'التصنيف', 'Classification'], ['c.status', 'الحالة', 'Status']]],
  ['tabs', 'أقسام ملف الموظف', 'Sections of the employee file', [['t.p', 'البيانات الشخصية والوظيفية', 'Personal & job data'], ['t.o', 'الهيكل', 'Structure'], ['t.l', 'الحضور والإجازات', 'Attendance & leave'], ['t.f', 'الأداء والتدريب', 'Performance & training'], ['t.e', 'المؤهلات والمستندات', 'Qualifications & documents'], ['t.x', 'الخبرة العملية', 'Work experience'], ['t.j', 'توصيف الوظيفة', 'Job description'], ['t.a', 'العهد والأصول', 'Custody & assets'], ['t.q', 'السياسات والإقرارات', 'Policies & acknowledgements'], ['t.upd', 'طلب تعديل البيانات (البوابة)', 'Data update request (portal)']]],
  ['personal', 'خانات البيانات الشخصية والوظيفية', 'Personal and job fields', [['f.code', 'الكود', 'Code'], ['f.name-ar', 'الاسم بالعربي', 'Name (Arabic)', ['Arabic name']], ['f.name-en', 'الاسم بالإنجليزي', 'Name (English)', ['Name', 'الاسم']], ['f.id', 'الرقم القومي / جواز السفر', 'National ID / Passport', ['National ID', 'Passport #', 'National ID / Passport #', 'الرقم القومي / رقم جواز السفر']], ['f.birth', 'تاريخ الميلاد', 'Date of birth'], ['f.age', 'السن', 'Age'], ['f.gender', 'النوع', 'Gender'], ['f.class', 'التصنيف', 'Classification'], ['f.cat', 'الفئة', 'Category'], ['f.hire', 'تاريخ التعيين', 'Hire date', ['Hiring date']], ['f.service', 'مدة الخدمة', 'Service period'], ['f.ctype', 'نوع العقد', 'Contract type'], ['f.cstart', 'بداية العقد', 'Contract start'], ['f.cend', 'نهاية العقد', 'Contract end'], ['f.probation', 'نهاية فترة التجربة', 'Probation end'], ['f.send', 'نهاية الخدمة', 'Service end'], ['f.status', 'الحالة', 'Status'], ['f.sino', 'الرقم التأميني', 'Social insurance no.'], ['f.insured', 'التأمينات', 'Insurance'], ['f.marital', 'الحالة الاجتماعية', 'Marital status'], ['f.address', 'العنوان', 'Address'], ['f.phone', 'رقم التليفون', 'Phone', ['Phone Number']], ['f.email', 'الإيميل', 'E-mail'], ['f.emergency', 'شخص للطوارئ', 'Emergency contact']]],
  ['org', 'خانات الهيكل', 'Structure fields', [['o.plant', 'المصنع', 'Plant'], ['o.dept', 'الإدارة', 'Department'], ['o.section', 'القسم', 'Section'], ['o.unit', 'الوحدة', 'Unit'], ['o.position', 'الوظيفة', 'Position'], ['o.grade', 'الدرجة', 'Job grade'], ['o.jcode', 'كود الوظيفة', 'Job code'], ['o.manager', 'يتبع', 'Reports to']]],
  ['edu', 'خانات المؤهلات', 'Qualification fields', [['e.qual', 'المؤهل', 'Qualification'], ['e.uni', 'الجامعة / المعهد', 'University / institute'], ['e.spec', 'التخصص', 'Specialization'], ['e.year', 'سنة التخرج', 'Graduation year'], ['e.grade', 'التقدير العام', 'Overall grade']]]
];
function viewList() { try { var v = JSON.parse(localStorage.getItem('company_view') || 'null'); return v && Array.isArray(v.hide) ? v.hide : []; } catch (e) { return []; } }
function viewHidden(id) { return viewList().indexOf(id) >= 0; }
/* the key of a field from the group it belongs to and its English label */
function viewFieldKey(prefix, en) {
  var k = '';
  COMPANY_VIEW.forEach(function (g) { g[3].forEach(function (x) { if (!k && x[0].indexOf(prefix + '.') === 0 && (x[2] === en || (x[3] || []).indexOf(en) >= 0)) k = x[0]; }); });
  return k;
}
function viewCss() {
  var h = viewList(), css = [], off = function (sel) { css.push(sel + '{display:none!important}'); }, has = function (k) { return h.indexOf(k) >= 0; };
  var one = { 'w.card': '#pdHelloBox,.home-hello', 'w.hello': '.pd-hello .hh-main h2,.home-hello .hh-main h2', 'w.date': '.pd-date,.home-hello .hh-main>span', 'w.wx': '#pdHelloBox .hh-wxbox,#pdHelloBox .pd-hic,.home-hello .hh-wxbox', 'w.day': '#pdDay,.day-card', 'w.cal': '#pdCal,#homeCal',
    'c.card': '.pcard', 'c.photo': '.pcard .phwrap', 'c.role': '#pRole', 't.upd': '#profCard' };
  h.forEach(function (k) {
    if (one[k]) off(one[k]);
    else if (k.charAt(0) === 't') { off('#pTabs button[data-ptab="' + k.slice(2) + '"]'); if (k !== 't.l') off('[data-ppane="' + k.slice(2) + '"]'); }
    else off('[data-vk="' + k.replace(/[^a-z.-]/g, '') + '"]');
  });
  if (has('w.card')) css.push('[data-pane="dash"]>.pcard{grid-column:1/-1!important}');
  if (has('c.card')) css.push('[data-pane="dash"]>#pdHelloBox{grid-column:1/-1!important}');
  if (has('w.day') || has('w.cal')) css.push('[data-pane="dash"]>#pdDay,[data-pane="dash"]>#pdCal{grid-column:1/-1!important}');
  return css.join('\n');
}
function viewApply() {
  var st = document.getElementById('viewCss'); if (!st) { st = document.createElement('style'); st.id = 'viewCss'; (document.head || document.documentElement).appendChild(st); }
  st.textContent = viewCss();
  /* the open section of the profile was hidden: show the first one left */
  var on = document.querySelector('#pTabs button.on');
  if (on && viewHidden('t.' + on.getAttribute('data-ptab'))) { var next = [].filter.call(document.querySelectorAll('#pTabs button'), function (b) { var n = b.getAttribute('data-ptab'); return n !== 'l' && !viewHidden('t.' + n); })[0]; if (next) next.click(); }
}
function companyView(d) { try { if (d && d.hide && d.hide.length) localStorage.setItem('company_view', JSON.stringify(d)); else localStorage.removeItem('company_view'); } catch (e) {} viewApply(); }
viewApply();
document.addEventListener('DOMContentLoaded', viewApply);

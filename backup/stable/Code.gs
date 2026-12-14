/**
 * Flex PET - Employee self-service portal (Google Apps Script backend) - secured version
 *
 * Spreadsheet tabs (names and column headers must match exactly):
 *  Employees : EmpCode | NameAr | NameEn | Dept | Position | Manager | ManagerCode | HireDate | LeaveEntitlement |
 *              Active | CodeHash | CodeSalt | PinHash | PinSalt | FailedAttempts | LockedUntil | ResetPin
 *              Optional profile columns (shown on the employee's own page, leave blank if not needed):
 *              Phone | Gender | Classification | Category | Section | Unit | JobGrade | JobCode |
 *              ContractType | ContractStart | ContractEnd | ProbationEnd | NationalID | Insured | ScheduleType |
 *              Qualification | University | Specialization | GraduationYear | OverallGrade |
 *              Address | SocialInsuranceNo | PlantID | ServiceEnd | ServiceEndReason | PositionAr | DeptAr | QualificationAr | PhotoUrl
 *              PhotoUrl = a Google Drive link to the photo (kept private, read by this script) or any https image link.
 *  Payroll   : EmpCode | Month | BasicSalary | Allowances | Deductions | NetSalary
 *  Absences  : EmpCode | Month (2026-10) | Days                       (optional, from the HR app export)
 *  Leaves    : EmpCode | Type | From | To | Days                     (optional, leaves and missions from the attendance file)
 *  Performance: EmpCode | GoalCheck | KPIs | KRAs | FinalScore | Rating | Outcome | ApprovalStatus |
 *               TrainingNeedsKPI | CompetencyGaps | TrainingAll | TrainingOpen   (optional)
 *  LeaveTypes: Type | NameAr | Kind (Leave / Mission / Permission) | DeductsAnnual (Yes/No) | YearlyLimit   (optional)
 *  Requests  : ReqID | SubmittedAt | EmpCode | Type | SubType | From | To | Hours | Days | Reason | Status | Note |
 *              ManagerCode | ManagerStatus | ManagerNote
 *  Issued    : EmpCode | Code | IssuedAt        (HR copies codes from here, then runs "Clear issued codes")
 *  Log       : Timestamp | EmpCode | Action | Detail
 *  Devices   : EmpCode | DeviceId | TokenSalt | TokenHash | Label | CreatedAt | LastUsed | Active   (created automatically)
 *              One row per phone where the employee turned on fingerprint sign-in. Set Active to "No" (or delete the row) to cut a device.
 *
 *  MgrRequests: created automatically. Hiring requests and overtime assignments submitted by managers. The requester's own
 *              manager decides first (portal), then HR sets Status to "Approved" or "Rejected" here.
 *  Manpower  : Plant | Dept | DeptAr | Section | SectionAr | Unit | UnitAr | Position | PositionAr | Grade | Code |
 *              Approved | Current | Vacancies | Priority | Status      (optional, exported by the HR app)
 *
 *  Approvers : created automatically. EmpCode | Types (All, or Leave,Permission,Mission,Letter,Hiring,Overtime) | Depts (All, or department names) |
 *              Active | AddedBy | AddedAt.  Managed by the admin from the portal (Settings > Permissions); the admin = ADMIN_CODES below.
 *  WorkExperience: EmpCode | Employer | Position | From | To | Notes     (optional, exported by the HR app from the Workforce file;
 *              one row per previous job, leave To empty for a current one)
 *  Notifications: created automatically. One row per notice shown in the portal bell (NoteID | EmpCode | At | Kind | TextAr | TextEn | Ref | Read).
 *  Announcements: created automatically. HR writes rows here to message employees: Target = All, a department name (as in
 *              Employees > Dept), or an EmpCode.  Columns: AnnID | PostedAt | Target | Title | Body | FromCode | FromName | Active
 *              (leave FromCode blank for HR; Active = No hides it). Managers post their own from the portal (Target = Team:<code> or Dept:<name>).
 *  Feedback  : created automatically. Complaints and suggestions: FbID | SubmittedAt | Kind | Anonymous | EmpCode | EmpName | Dept |
 *              Subject | Details | Status | Reply | RepliedAt.  HR sets Status (New / InReview / Replied / Closed) and writes Reply.
 *              Anonymous rows keep EmpCode and EmpName blank.
 *
 * Login: first time, the employee enters the temporary code from HR and then chooses a PIN.
 *        After that, the employee enters the PIN. Five wrong attempts lock the account for 15 minutes.
 * Sessions expire after 30 minutes. Codes and PINs are stored only as salted SHA-256 hashes.
 * Approval chain: the employee's ManagerCode (in Employees) decides first, from the portal
 *   (ManagerStatus Approved/Rejected). A manager rejection closes the request. After the manager approves,
 *   HR gives the final decision by setting Status to "Approved" or "Rejected" in the Requests tab.
 *   Employees without a ManagerCode (or whose manager is inactive) go straight to HR.
 *
 * Deploy: Extensions > Apps Script > paste this file > Deploy > New deployment > Web app
 *         Execute as: Me   |   Who has access: Anyone
 */

/* ================= CONTENTS =================
   Search for the title (Ctrl+F) to jump to a part of this file:
   - web app entry points
   - writes that can wait
   - login, PIN and sessions
   - fingerprint sign-in: a secret that belongs to one phone
   - data actions (always for the logged-in employee only)
   - photo (read privately from Drive, only for the logged-in employee)
   - organization, attendance and performance (read-only, own data)
   - daily attendance index
   - approval chain (manager first, then HR)
   - notifications, announcements, complaints and suggestions
   - manager requests: hiring requisitions and overtime assignments (requester's manager, then HR)
   - HR approvals (final decision) and who may give it
   - manager view of direct reports (read-only, never salary)
   - editing and withdrawing one's own requests
   - sick-leave documents
   - leave helpers
   - missing punch
   - sheet access
   - hashing
   - dates and numbers
   - leave days: rest days and official holidays are not counted
   - HR menu: access codes
   - archive: old rows move to "<tab> Archive" tabs so the tabs read on every request stay small
   - delegation
   - delegation routes
   - audience: { mode: all | depts | emps, list: [...] }
   - surveys, polls and quizzes
   - greetings: occasions (one date) and birthdays (every year)
   - custody & assets
   - HR (HR app)
   ============================================= */

var SHEET_EMP = 'Employees';
var SHEET_PAY = 'Payroll';
var SHEET_REQ = 'Requests';
var SHEET_ISSUED = 'Issued';
var SHEET_LOG = 'Log';
var SHEET_ABS = 'Absences';
var SHEET_LEAVES = 'Leaves';
var SHEET_PERF = 'Performance';
var SHEET_HOL = 'Holidays';        // official holidays: Date | Name (from the HR app, the attendance file's Settings)
var SHEET_WRULES = 'WorkRules';    // Key | Value: GeneralDaysOff (e.g. Fri,Sat), LastSaturdayWorking (Yes/No), FlexRestDays (from the HR app)
/** Optional: ID of a private Drive folder holding photos named <EmpCode>.jpg (used when PhotoUrl is blank). */
var PHOTO_FOLDER_ID = '14zpHyAG6Nat9rFYo1kuCOmsNPf4zstNz';   // the Script property PHOTO_FOLDER_ID wins when it is set (a clean copy of this file keeps working)
function photoFolderId_() {
  try { var v = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER_ID'); if (v) return String(v).trim(); } catch (e) {}
  return PHOTO_FOLDER_ID;
}
var TZ_ = 'Africa/Cairo';
var SESSION_SECONDS = 1800;
var SETUP_SECONDS = 600;
var MAX_FAILS = 5;              // wrong PINs from one browser before that browser waits LOCK_MINUTES
var MAX_FAILS_ACCOUNT = 20;
var DEVICE_IDLE_DAYS = 90;      // a fingerprint device not used for 90 days is turned off     // wrong PINs from all browsers together before the account itself is locked (a stranger cannot lock a colleague with 5 tries)
var LOCK_MINUTES = 15;
var MAX_PENDING_PER_EMP = 10;
var MAX_LEAVE_DAYS = 60;
var SHEET_TYPES = 'LeaveTypes';
var SHEET_DEV = 'Devices';                 // devices enrolled for fingerprint sign-in (created automatically)
var DEV_HEADERS = ['EmpCode', 'DeviceId', 'TokenSalt', 'TokenHash', 'Label', 'CreatedAt', 'LastUsed', 'Active'];
var MAX_DEVICES_PER_EMP = 8;
var CODE_VERSION = '2026-12-11m';     // shown in the portal footer so you can tell which Code.gs is deployed
var SHEET_MGRREQ = 'MgrRequests';
var MGR_HEADERS = ['ReqID', 'SubmittedAt', 'Kind', 'EmpCode', 'EmpName', 'Dept', 'Position', 'Section', 'Unit', 'Grade', 'PositionCode', 'RequiredHC',
  'Reason', 'Details', 'WorkDate', 'FromTime', 'ToTime', 'Hours', 'Employees', 'EmployeeNames', 'ManagerCode', 'ManagerStatus', 'ManagerNote', 'Status', 'Note'];
var HIRE_REASONS = ['Replacement', 'Expansion', 'New Position', 'Other'];
var ADMIN_CODES = '31231';                  // portal administrators (EmpCode, comma separated), e.g. '1001'. Also read from Script property ADMIN_CODES.
var SHEET_APPR = 'Approvers';          // who may give HR's final decision in the portal / HR app (created automatically, managed by the admin)
var APPR_HEADERS = ['EmpCode', 'Types', 'Depts', 'Active', 'AddedBy', 'AddedAt', 'Scope'];   // Scope: All (empty) / Local / Expat = which employees' requests the approver sees and decides
var APPR_TYPES = ['Leave', 'Permission', 'Mission', 'Letter', 'MissingPunch', 'Hiring', 'Overtime', 'Action', 'Experience', 'Profile', 'Roster'];
var HR_DONE_DAYS = 60;
var SHEET_WX = 'WorkExperience';
var MANPOWER_PLANT = 'CP-01';          // managers see the manpower plan of this plant only ('' = every plant)
var SHEET_MANPOWER = 'Manpower';      // optional: approved / current / vacant headcount per position (from the HR app)
var SHEET_DAILY = 'DailyAttendance';  // optional: one row per employee per day (shift, first in, last out, hours, late, status)
var SHEET_MATT = 'MonthlyAttendance';   // optional: one row per employee per payroll period (day codes + totals)
/** Used when there is no LeaveTypes tab: the same list as the HR app (Kind: Leave / Mission / Permission). */
var DEFAULT_LEAVE_TYPES_ = [
  { Type: 'Annual Leave', NameAr: 'إجازة اعتيادية', Kind: 'Leave', DeductsAnnual: true, YearlyLimit: 0 },
  { Type: 'Casual Leave', NameAr: 'إجازة عارضة', Kind: 'Leave', DeductsAnnual: true, YearlyLimit: 0 },
  { Type: 'Sick Leave', NameAr: 'إجازة مرضية', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Unpaid Leave', NameAr: 'إجازة بدون مرتب', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Compensatory Day Off', NameAr: 'يوم راحة تعويضي', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Maternity Leave', NameAr: 'إجازة وضع', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Paternity Leave', NameAr: 'إجازة أبوة', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Hajj Leave', NameAr: 'إجازة حج', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Bereavement Leave', NameAr: 'إجازة وفاة', Kind: 'Leave', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Mission', NameAr: 'مأمورية', Kind: 'Mission', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Training', NameAr: 'تدريب', Kind: 'Mission', DeductsAnnual: false, YearlyLimit: 0 },
  { Type: 'Permission', NameAr: 'إذن', Kind: 'Permission', DeductsAnnual: false, YearlyLimit: 0 }
];
/* leave rules (matched by the leave type name in English or Arabic, so they also work with the LeaveTypes tab) */
var ANNUAL_MAX_PER_REQ = 6;     // annual leave: at most 6 days in one request
var CASUAL_MAX_PER_REQ = 2;     // casual leave: at most 2 days in one request ...
var CASUAL_YEAR_MAX = 7;        // ... and 7 days a year; it is taken from the annual balance and may be requested after its date
var SICK_BACK_DAYS = 7;         // sick leave may start up to 7 days before today
/* most days in one request, by leave rule (paternity documents are optional, like sick leave) */
var LEAVE_MAX_ = { sick: 30, unpaid: 6, comp: 2, paternity: 1, hajj: 30 };
var MATERNITY_MONTHS = 4;       // maternity leave: up to 4 calendar months
var MATERNITY_TIMES = 3;        // maternity leave: at most 3 times during the whole service (Hajj: once)
var BEREAVE_DAYS_ = { '1': 3, '2': 1 };   // bereavement: first-degree relative 3 days, second-degree 1 day
var BEREAVE_AR_ = { '1': 'وفاة درجة أولى', '2': 'وفاة درجة ثانية' };
var SICK_MAX_FILES = 3, SICK_MAX_BYTES = 5 * 1024 * 1024;
var EXP_MAX_FILES = 3;
var EXP_COLS_ = ['ExpEmployer', 'ExpPosition', 'ExpOld', 'ExpApplied', 'Attachments'];
var SICK_FOLDER_ID = '';        // Drive folder for sick-leave documents; empty = created automatically ("FlexPET Sick Leave Documents")
var PERM_MIN_HOURS = 2;      // one permission is at least 2 hours
var PERM_MONTH_MAX = 4;      // total permission hours allowed per month (so at most two permissions)
var LETTER_TYPES = ['Employment', 'Experience', 'ToWhom', 'Salary'];   // HR letters any employee can request
var PERMISSION_TIMING = ['Start of day', 'End of day', 'During the day'];
var PERMISSION_TIMING_AR = ['أول اليوم', 'آخر اليوم', 'خلال اليوم'];
var GENERIC_LOGIN_ERROR = 'بيانات الدخول غير صحيحة | Incorrect sign-in details';

/* ---------- web app entry points ---------- */

/** Sheet values read during one request; only switched on for read-only actions so repeated reads of the same sheet cost nothing. */
var READ_CACHE_ = null;
var READ_ONLY_ACTIONS_ = ['fsList', 'fsStat', 'fsGet', 'fsPhotoList', 'fsPhotoGet', 'me', 'leaveDays', 'staff', 'staffLeave', 'salary', 'requests', 'photo', 'org', 'attendance', 'performance', 'experience', 'notes',
                          'feedbackMine', 'rosterInit', 'rosterList', 'rosterGet', 'rosterEffective', 'surveysMine', 'greetPending', 'greetImage', 'assets', 'svList', 'svResults', 'grList', 'asList', 'mgrOptions', 'mgrMine', 'mgrInbox', 'types', 'team', 'hrInbox', 'approversList', 'reqThread', 'myDocs', 'myDocGet', 'calendar', 'pageMe', 'pageRolesList', 'alertsGet', 'appMe', 'appUsersList', 'appAuditList', 'taskList', 'mpunchInfo', 'mpunchList', 'mpunchSelfie', 'mpunchCfgGet'];

function doGet() {
  return json_({ ok: true, service: 'Flex PET Employee Portal' });
}

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    // 'ping' wakes the service up while the login page is open (no sheet is read)
    if (body.action === 'ping') return json_({ ok: true, v: CODE_VERSION });
    READ_CACHE_ = (READ_ONLY_ACTIONS_.indexOf(body.action) >= 0 || body.action === 'login' || body.action === 'deviceLogin') ? {} : null;
    applySettings_();
    NAMES_ = null; DELEG_ = null; ROS_EFF_ = null; WR_ = null; APP_CUR_ = null;
    out = route_(body);
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  READ_CACHE_ = null;
  if (body && body.action !== 'login' && body.action !== 'deviceLogin') flushDeferred_();
  return json_(out);
}

/* ---------- writes that can wait ----------
   The sign-in reply does not wait for the sign-in log line and the device's "last used" time: they are kept in the
   script properties and written by the next request (the photo, attendance and notices requests that follow a sign-in). */
function deferWrite_(kind, data) {
  try {
    PropertiesService.getScriptProperties().setProperty('dq_' + Date.now() + '_' + Utilities.getUuid().slice(0, 8), JSON.stringify({ k: kind, d: data }));
  } catch (e) { /* fall back to writing now */
    if (kind === 'log') logEvent_(data.code, data.action, data.detail); else if (kind === 'dev') updateDevice_(data.id, data.changes);
  }
}
function flushDeferred_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var keys = props.getKeys().filter(function (k) { return k.indexOf('dq_') === 0; });
    if (!keys.length) return;
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(0)) return;   // another request is writing them
    try {
      var all = props.getProperties();
      keys = Object.keys(all).filter(function (k) { return k.indexOf('dq_') === 0; }).sort();
      var dev = {};
      keys.forEach(function (k) {
        props.deleteProperty(k);
        var q; try { q = JSON.parse(all[k]); } catch (e) { return; }
        if (q.k === 'log') { try { appendObj_(SHEET_LOG, { Timestamp: q.d.ts, EmpCode: q.d.code, Action: q.d.action, Detail: q.d.detail || '' }); } catch (e) {} }
        else if (q.k === 'dev') dev[q.d.id] = q.d.changes;   // only the latest "last used" per device
      });
      Object.keys(dev).forEach(function (id) { try { updateDevice_(id, dev[id]); } catch (e) {} });
    } finally { lock.releaseLock(); }
  } catch (e) { /* never breaks the portal */ }
}


/* ======================================================================================
   THE HR PROGRAM'S SYSTEM FILES IN GOOGLE DRIVE (work from the web, no Drive for desktop)
   The four system workbooks (and the program's settings file) live as .xlsx files in one Drive folder, with the
   Templates, CVs, Employee Files and Employee Documents folders next to them,
   "Flex PET HR System", owned by the account that deploys this script. The HR program (admins only) reads and
   writes them through these actions; anyone with access to the folder can open them in Google Sheets in the browser.
   - files stay .xlsx (not converted): the program's readers and writers work on the same bytes as before
   - a write uploads in pieces (Drive resumable upload), and refuses when the file changed in Drive after it was loaded
   - before a write, a copy of the old file goes to the Backup folder (the last 15 per file are kept)
   Run fsSetup once from the editor: it asks for the Drive permissions and prints the folder link.
   ====================================================================================== */
var FS_ROOT_NAME_ = 'Flex PET HR System', FS_CHUNK_ = 4 * 1024 * 1024, FS_BAK_KEEP_ = 15;
var FS_MIME_ = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', json: 'application/json', csv: 'text/csv', txt: 'text/plain', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', zip: 'application/zip' };
function fsSetup() {
  var f = fsRoot_();
  UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  Logger.log('Flex PET HR System folder: ' + f.getUrl());
}
function fsRoot_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('HR_FS_ROOT');
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFoldersByName(FS_ROOT_NAME_), f2 = null;
  while (it.hasNext()) { var x = it.next(); if (!x.isTrashed()) { f2 = x; break; } }
  if (!f2) f2 = DriveApp.createFolder(FS_ROOT_NAME_);
  props.setProperty('HR_FS_ROOT', f2.getId()); return f2;
}
function fsName_(n) {
  n = String(n == null ? '' : n).trim();
  if (!n || n === '.' || n === '..' || /[\/\\\u0000]/.test(n) || n.length > 200) throw new Error('اسم غير صالح | Bad name: ' + n);
  return n;
}
function fsFolder_(path, create) {
  var f = fsRoot_();
  (path || []).forEach(function (n) {
    n = fsName_(n); var it = f.getFoldersByName(n), d = null;
    while (it.hasNext()) { var x = it.next(); if (!x.isTrashed()) { d = x; break; } }
    if (!d) { if (!create) { var e = new Error('الفولدر غير موجود | Folder not found: ' + n); e.notFound = true; throw e; } d = f.createFolder(n); }
    f = d;
  });
  return f;
}
function fsMeta_(file) { return { id: file.getId(), name: file.getName(), size: file.getSize(), modified: file.getLastUpdated().getTime(), mime: file.getMimeType() }; }
function fsFind_(folder, name) {
  var it = folder.getFilesByName(name), best = null;
  while (it.hasNext()) { var f = it.next(); if (f.isTrashed()) continue; if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f; }
  return best;
}
/* a file asked by id must be inside the system folder */
function fsInRoot_(file) {
  var root = fsRoot_().getId(), seen = 0, queue = [];
  var ps = file.getParents(); while (ps.hasNext()) queue.push(ps.next());
  while (queue.length && seen < 40) {
    var d = queue.shift(); seen++; if (d.getId() === root) return true;
    var up = d.getParents(); while (up.hasNext()) queue.push(up.next());
  }
  throw new Error('الملف خارج فولدر النظام | The file is outside the system folder');
}
function fsMimeOf_(name, given) { var ext = (String(name).match(/\.([a-z0-9]+)$/i) || [])[1]; return given || FS_MIME_[String(ext || '').toLowerCase()] || 'application/octet-stream'; }
function fsList_(emp, q) {
  var _pr = pageRoleNeed_(emp);
  var folder; try { folder = fsFolder_(q.path, false); } catch (e) { if (e.notFound) return { ok: true, missing: true, files: [], folders: [] }; throw e; }
  var files = [], folders = [], it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && pageCanCat_(_pr, fsCat_(f.getName()), false)) files.push(fsMeta_(f)); }
  var fi = folder.getFolders(); while (fi.hasNext()) { var d = fi.next(); if (!d.isTrashed()) folders.push({ name: d.getName() }); }
  return { ok: true, root: fsRoot_().getUrl(), files: files, folders: folders };
}
/* The employee photos (the PortalPhotos folder: <EmpCode>.jpg, approved profile photos are renamed to the code and put there).
   The HR program (admins only) lists it and downloads the photos that are new or changed, so they show on every device. */
function fsPhotoList_(emp, q) {
  pageRoleNeed_(emp);
  var id = photoFolderId_(); if (!id) return { ok: true, files: [] };
  var folder = DriveApp.getFolderById(id), files = [], it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next(); if (f.isTrashed()) continue;
    var mime = String(f.getMimeType()); if (mime.indexOf('image/') !== 0) continue;
    var m = String(f.getName()).trim().match(/^([A-Za-z0-9_-]+)\.[A-Za-z0-9]+$/); if (!m) continue;
    files.push({ code: m[1], id: f.getId(), name: f.getName(), mime: mime, size: f.getSize(), modified: f.getLastUpdated().getTime() });
  }
  return { ok: true, files: files };
}
function fsPhotoGet_(emp, q) {
  pageRoleNeed_(emp);
  var id = photoFolderId_(), file = DriveApp.getFileById(String(q.id || ''));
  var ok = false, ps = file.getParents(); while (ps.hasNext()) if (ps.next().getId() === id) ok = true;
  if (!ok) throw new Error('الصورة خارج فولدر الصور | The file is outside the photo folder');
  if (file.getSize() > 6 * 1024 * 1024) throw new Error('الصورة كبيرة | Photo too large');
  return { ok: true, mime: file.getMimeType(), modified: file.getLastUpdated().getTime(), b64: Utilities.base64Encode(file.getBlob().getBytes()) };
}
function fsStat_(emp, q) {
  var _pr = pageRoleNeed_(emp);
  var folder; try { folder = fsFolder_(q.path, false); } catch (e) { if (e.notFound) return { ok: true, file: null }; throw e; }
  var f = fsFind_(folder, fsName_(q.name)); if (f && !pageCanCat_(_pr, fsCat_(f.getName()), false)) f = null; return { ok: true, file: f ? fsMeta_(f) : null };
}
/* one piece of a file (4 MB at most per call) */
function fsGet_(emp, q) {
  pageRoleNeed_(emp);
  var id = String(q.id || ''), file = DriveApp.getFileById(id); fsInRoot_(file); pageCan_(emp, file.getName(), false);
  var size = file.getSize(), off = Math.max(0, +q.offset || 0), len = Math.min(FS_CHUNK_, Math.max(1, +q.length || FS_CHUNK_));
  if (off >= size) return { ok: true, b64: '', meta: fsMeta_(file) };
  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media&supportsAllDrives=true', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=' + off + '-' + Math.min(size - 1, off + len - 1) }, muteHttpExceptions: true });
  var code = r.getResponseCode(); if (code !== 200 && code !== 206) throw new Error('تعذر قراءة الملف من Google Drive | Drive ' + code + ': ' + r.getContentText().slice(0, 200));
  return { ok: true, b64: Utilities.base64Encode(r.getContent()), meta: fsMeta_(file) };
}
/* a copy of the old file before it is replaced; the last FS_BAK_KEEP_ copies of each file are kept */
function fsBackup_(file) {
  try {
    var bak = fsFolder_(['Backup'], true), name = file.getName(), m = name.match(/^(.*?)(\.[^.]+)?$/), stamp = Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd_HHmmss');
    file.makeCopy(m[1] + '.bak-' + stamp + (m[2] || ''), bak);
    var list = [], it = bak.getFiles(), pre = m[1] + '.bak-';
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && f.getName().indexOf(pre) === 0) list.push(f); }
    list.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
    list.slice(FS_BAK_KEEP_).forEach(function (f) { try { f.setTrashed(true); } catch (e) {} });
  } catch (e) { /* a backup that fails never stops the save */ }
}
function fsPutBegin_(emp, q) {
  pageCan_(emp, fsName_(q.name), true);
  var folder = fsFolder_(q.path, true), name = fsName_(q.name), size = Math.max(0, +q.size || 0), mime = fsMimeOf_(name, q.mime), file = fsFind_(folder, name);
  var lk = fsLockTake_(emp, folder, name);
  try {
  if (file && q.expect != null && +q.expect && +q.expect !== file.getLastUpdated().getTime())
    throw new Error('الملف «' + name + '» اتعدّل على Google Drive بعد ما البرنامج حمّله (من Google Sheets أو جهاز تاني): حمّله تاني من البرنامج.' + fsLastText_(file.getId()) + ' | The file "' + name + '" changed in Google Drive after it was loaded: reload it.');
  if (file && q.backup) fsBackup_(file);
  if (!size) {   /* an empty file */
    fsLockFree_(lk);
    if (file) { file.setContent(''); fsLastSet_(emp, file.getId()); return { ok: true, done: true, meta: fsMeta_(file) }; }
    var nf = folder.createFile(name, '', mime); fsLastSet_(emp, nf.getId()); return { ok: true, done: true, meta: fsMeta_(nf) };
  }
  var url = 'https://www.googleapis.com/upload/drive/v3/files' + (file ? '/' + file.getId() : '') + '?uploadType=resumable&supportsAllDrives=true';
  var r = UrlFetchApp.fetch(url, { method: file ? 'patch' : 'post', contentType: 'application/json; charset=UTF-8', payload: JSON.stringify(file ? {} : { name: name, parents: [folder.getId()], mimeType: mime }),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) }, muteHttpExceptions: true, followRedirects: false });
  if (r.getResponseCode() !== 200) throw new Error('تعذر الحفظ على Google Drive | Drive ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  var h = r.getAllHeaders(), loc = h.Location || h.location; if (!loc) throw new Error('تعذر بدء رفع الملف على Google Drive | Drive: no upload session');
  var up = Utilities.getUuid(); CacheService.getScriptCache().put('fsup:' + up, JSON.stringify({ loc: loc, size: size, mime: mime, by: codeOf_(emp), lk: lk }), 21600);
  return { ok: true, up: up, chunk: FS_CHUNK_ };
  } catch (e) { fsLockFree_(lk); throw e; }
}
function fsPutChunk_(emp, q) {
  pageRoleNeed_(emp);
  var c = JSON.parse(CacheService.getScriptCache().get('fsup:' + String(q.up || '')) || 'null');
  if (!c) throw new Error('انتهت جلسة الرفع، احفظ تاني | The upload session expired: save again');
  if (c.by && c.by !== codeOf_(emp)) throw new Error('جلسة الرفع دي مش بتاعتك | This upload session is not yours');
  var bytes = Utilities.base64Decode(String(q.b64 || '')), off = Math.max(0, +q.offset || 0);
  var r = UrlFetchApp.fetch(c.loc, { method: 'put', payload: bytes, contentType: c.mime, headers: { 'Content-Range': 'bytes ' + off + '-' + (off + bytes.length - 1) + '/' + c.size }, muteHttpExceptions: true, followRedirects: false });
  var code = r.getResponseCode();
  if (code === 308) return { ok: true, done: false };
  if (code === 200 || code === 201) {
    CacheService.getScriptCache().remove('fsup:' + q.up); fsLockFree_(c.lk);
    var j = JSON.parse(r.getContentText()); fsLastSet_(emp, j.id); return { ok: true, done: true, meta: fsMeta_(DriveApp.getFileById(j.id)) };
  }
  throw new Error('تعذر الحفظ على Google Drive | Drive ' + code + ': ' + r.getContentText().slice(0, 200));
}
function fsMkdir_(emp, q) {
  var r = pageRoleNeed_(emp), writer = r.role === 'admin' || !!(r.w && r.w.length);
  if (q.create && !writer) { try { fsFolder_(q.path, false); return { ok: true }; } catch (e) { if (e.notFound) return { ok: true, missing: true }; throw e; } }   /* a view-only role never creates folders */
  fsFolder_(q.path, !!q.create); return { ok: true };
}
function fsDelete_(emp, q) {
  pageCan_(emp, fsName_(q.name), true);
  var folder = fsFolder_(q.path, false), f = fsFind_(folder, fsName_(q.name));
  if (!f) throw new Error('الملف غير موجود | File not found');
  f.setTrashed(true); return { ok: true };
}

/* ======================================================================================
   HR APP ROLES: who may open the system files of the HR program from Drive, and which files each one may read or change.
   The portal admins (ADMIN_CODES / EXTRA_ADMINS) always have everything. Other HR staff get a role in the PageRoles tab
   (managed from the HR program: Portal settings > HR app roles). Checked here on every file call, not only in the page.
   ====================================================================================== */
var SHEET_PROLES = 'PageRoles', PROLE_HEADERS = ['EmpCode', 'Role', 'Plants', 'Active', 'AddedBy', 'AddedAt', 'Note'];
var PAGE_ROLES_ = {
  hrm:   { ar: 'مدير HR (كل الملفات)', en: 'HR manager (all files)', r: ['*'], w: ['*'] },
  rec:   { ar: 'أخصائي توظيف', en: 'Recruitment specialist', r: ['wf', 'other'], w: ['wf', 'other'] },
  pay:   { ar: 'أخصائي رواتب', en: 'Payroll specialist', r: ['pay', 'tm', 'wf', 'other'], w: ['pay', 'tm', 'other'] },
  tm:    { ar: 'أخصائي حضور وانصراف', en: 'Time & attendance specialist', r: ['tm', 'wf', 'other'], w: ['tm', 'other'] },
  pms:   { ar: 'أخصائي أداء وتدريب', en: 'Performance & training specialist', r: ['pms', 'wf', 'other'], w: ['pms', 'other'] },
  plant: { ar: 'مدير مصنع (عرض مصنعه)', en: 'Plant manager (own plant, view only)', r: ['wf', 'other'], w: [] },
  view:  { ar: 'عرض فقط (بدون الرواتب)', en: 'View only (no payroll)', r: ['wf', 'tm', 'pms', 'other'], w: [] }
};
function fsCat_(name) {
  var n = String(name || '').toLowerCase();
  if (/payroll|salary|مرتب/.test(n)) return 'pay';
  if (/time[\s_\-]*management|attendance|fingerprint|smartface|حضور/.test(n)) return 'tm';
  if (/performance[\s_\-]*management|appraisal|تقييم/.test(n)) return 'pms';
  if (/workforce|recruit/.test(n)) return 'wf';
  return 'other';
}
function pageRoleOf_(emp) {
  /* only an HR app account (signed in with its own password) may use the system files; a portal session never can */
  if (!APP_CUR_ || APP_CUR_.code !== codeOf_(emp)) return null;
  if (APP_CUR_.super) return { role: 'admin', plants: '' };
  var c = appCats_(APP_CUR_.perms); return { role: 'custom', plants: '', r: c.r, w: c.w };
}
function pageRoleBrief_(emp) {
  try { if (!APP_CUR_ || APP_CUR_.code !== codeOf_(emp)) return null; var m = appMeObj_(APP_CUR_.code); return { role: m.super ? 'admin' : 'custom', plants: '', ar: m.super ? 'سوبر أدمن' : 'أدمن', en: m.super ? 'Super admin' : 'Admin', r: m.r, w: m.w }; } catch (e) { return null; }
}
function pageRoleNeed_(emp) {
  var r = pageRoleOf_(emp);
  if (!r) throw new Error('ادخل برنامج HR بحسابك (الكود والباسورد) | Sign in to the HR app with your account (code and password)');
  return r;
}
function pageCanCat_(r, cat, write) {
  if (!r) return false; if (r.role === 'admin' || r.role === 'hrm') return true;
  var list = r.role === 'custom' ? (write ? r.w : r.r) : (PAGE_ROLES_[r.role] ? (write ? PAGE_ROLES_[r.role].w : PAGE_ROLES_[r.role].r) : []);
  return list.indexOf('*') >= 0 || list.indexOf(cat) >= 0;
}
function pageCan_(emp, name, write) {
  var r = pageRoleNeed_(emp), cat = fsCat_(name);
  if (!pageCanCat_(r, cat, write)) throw new Error(write ? 'صلاحيتك على الملف «' + name + '» عرض بس، مينفعش تعدّل فيه | You may only view "' + name + '", not change it' : 'مالكش صلاحية تفتح الملف «' + name + '» | You may not open "' + name + '"');
  return r;
}
function pageWriterNeed_(emp) {
  var r = pageRoleNeed_(emp);
  if (r.role !== 'admin' && !(r.w && r.w.length)) throw new Error('صلاحيتك عرض بس | Your access is view only');
  return r;
}
function pageMe_(emp) {
  var b = pageRoleBrief_(emp);
  return { ok: true, v: CODE_VERSION, page: b, roles: Object.keys(PAGE_ROLES_).map(function (k) { return { key: k, ar: PAGE_ROLES_[k].ar, en: PAGE_ROLES_[k].en, r: PAGE_ROLES_[k].r, w: PAGE_ROLES_[k].w }; }) };
}
function pageRolesList_(emp) {
  requireAdmin_(emp);
  var names = {};
  readSheet_(SHEET_EMP).forEach(function (e) { if (String(e.Active || '').trim().toLowerCase() === 'yes') names[String(e.EmpCode).trim()] = { NameAr: textOf_(e.NameAr), NameEn: textOf_(e.NameEn), Dept: textOf_(e.Dept) }; });
  var rows = safeRead_(SHEET_PROLES).map(function (r) { var c = String(r.EmpCode).trim().replace(/\.0+$/, ''), n = names[c] || {}; return { EmpCode: c, Role: String(r.Role || '').trim().toLowerCase(), Plants: String(r.Plants || '').trim(), Active: String(r.Active || 'Yes').trim().toLowerCase() !== 'no', Name: n.NameAr || n.NameEn || '', Dept: n.Dept || '', AddedBy: String(r.AddedBy || ''), AddedAt: String(r.AddedAt || ''), Note: String(r.Note || '') }; });
  return { ok: true, rows: rows, admins: adminCodes_(), roles: pageMe_(emp).roles, names: names };
}
function pageRoleSet_(emp, q) {
  requireAdmin_(emp);
  var code = String(q.code || '').trim().replace(/\.0+$/, ''), role = String(q.role || '').trim().toLowerCase();
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(code)) throw new Error('كود غير صالح | Bad code');
  if (!PAGE_ROLES_[role]) throw new Error('دور غير معروف | Unknown role');
  if (!findEmp_(code)) throw new Error('الموظف غير موجود أو مش نشط في البوابة | Employee not found or not active in the portal');
  var plants = splitList_(q.plants || '').map(function (p) { return p.toUpperCase(); }).filter(function (p) { return /^[A-Z0-9_-]{2,20}$/.test(p); }).join(',');
  if (role === 'plant' && !plants) throw new Error('مدير المصنع لازم يتحدد له مصنع | A plant manager needs a plant');
  var sh = ensureSheet_(SHEET_PROLES, PROLE_HEADERS), vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); });
  var iC = head.indexOf('EmpCode'), row = -1;
  for (var r = 1; r < vals.length; r++) if (String(vals[r][iC]).trim().replace(/\.0+$/, '') === code) { row = r; break; }
  var obj = { EmpCode: code, Role: role, Plants: plants, Active: q.active === false ? 'No' : 'Yes', AddedBy: codeOf_(emp), AddedAt: new Date().toISOString(), Note: String(q.note || '').slice(0, 200) };
  var line = head.map(function (h) { return obj[h] === undefined ? '' : cs_(obj[h]); });
  if (row < 0) sh.appendRow(line); else sh.getRange(row + 1, 1, 1, line.length).setValues([line]);
  READ_CACHE_ = READ_CACHE_ ? {} : null;
  logEvent_(codeOf_(emp), 'page-role', code + ' = ' + role + (plants ? ' (' + plants + ')' : '') + (obj.Active === 'No' ? ' off' : ''));
  return pageRolesList_(emp);
}
function pageRoleRemove_(emp, q) {
  requireAdmin_(emp);
  var code = String(q.code || '').trim(), sh = ensureSheet_(SHEET_PROLES, PROLE_HEADERS), vals = sh.getDataRange().getValues(), iC = vals[0].map(function (h) { return String(h).trim(); }).indexOf('EmpCode');
  for (var r = vals.length - 1; r >= 1; r--) if (String(vals[r][iC]).trim().replace(/\.0+$/, '') === code) sh.deleteRow(r + 1);
  READ_CACHE_ = READ_CACHE_ ? {} : null;
  logEvent_(codeOf_(emp), 'page-role-remove', code);
  return pageRolesList_(emp);
}
/* ----- the write lock: one person saves a file at a time; the last writer is remembered for the "changed in Drive" message ----- */
var FS_LOCK_SECONDS_ = 300;
function fsLockKey_(folder, name) { return 'fslock:' + folder.getId() + '/' + String(name).toLowerCase(); }
function fsLockTake_(emp, folder, name) {
  var c = CacheService.getScriptCache(), k = fsLockKey_(folder, name), me = codeOf_(emp), cur = null;
  try { cur = JSON.parse(c.get(k) || 'null'); } catch (e) { cur = null; }
  if (cur && cur.code !== me && Date.now() - (cur.at || 0) < FS_LOCK_SECONDS_ * 1000) {
    var mins = Math.max(1, Math.round((Date.now() - cur.at) / 60000));
    throw new Error('الملف «' + name + '» بيتحفظ دلوقتي من ' + (cur.name || cur.code) + ' (' + cur.code + ') من ' + mins + ' دقيقة. استنى لحد ما يخلص وحمّل الملف تاني | "' + name + '" is being saved right now by ' + (cur.name || cur.code) + ' (' + cur.code + '). Wait until it finishes and reload the file');
  }
  c.put(k, JSON.stringify({ code: me, name: textOf_(emp.NameAr) || textOf_(emp.NameEn) || me, at: Date.now() }), FS_LOCK_SECONDS_);
  return k;
}
function fsLockFree_(k) { try { if (k) CacheService.getScriptCache().remove(k); } catch (e) {} }
function fsLastSet_(emp, fileId) { try { PropertiesService.getScriptProperties().setProperty('fslast:' + fileId, JSON.stringify({ code: codeOf_(emp), name: textOf_(emp.NameAr) || textOf_(emp.NameEn) || codeOf_(emp), at: new Date().toISOString() })); } catch (e) {} }
function fsLastText_(fileId) {
  try { var x = JSON.parse(PropertiesService.getScriptProperties().getProperty('fslast:' + fileId) || 'null'); if (!x) return ''; return ' آخر حفظ كان من ' + x.name + ' (' + x.code + ') ' + Utilities.formatDate(new Date(x.at), TZ_, 'dd/MM HH:mm') + ' | Last saved by ' + x.name + ' (' + x.code + ').'; } catch (e) { return ''; }
}

/* ======================================================================================
   SCHEDULED HR ALERTS: one daily e-mail to HR with contracts and probations that end soon, documents that expire,
   and portal requests waiting too long. Switched on and set from the HR program (Portal settings > Scheduled alerts).
   ====================================================================================== */
function alertsCfg_() {
  var n = function (k, d, lo, hi) { var v = parseInt(settingText_(k), 10); return isFinite(v) && v >= lo && v <= hi ? v : d; };
  return { on: settingText_('ALERTS_AUTO') === 'Yes', hour: n('ALERTS_HOUR', 7, 0, 23), to: splitList_(settingText_('ALERTS_TO')).filter(function (x) { return EMAIL_RE_.test(x); }),
    ce: n('ALERTS_CE_DAYS', 30, 1, 180), pe: n('ALERTS_PE_DAYS', 14, 1, 90), doc: n('ALERTS_DOC_DAYS', 30, 1, 180), req: n('ALERTS_REQ_DAYS', 2, 1, 30) };
}
function alertsRecipients_(cfg) {
  if (cfg.to.length) return cfg.to;
  var out = []; adminCodes_().forEach(function (c) { var m = emailOfCode_(c); if (m && EMAIL_RE_.test(m) && out.indexOf(m) < 0) out.push(m); });
  if (!out.length) { try { var me = Session.getEffectiveUser().getEmail(); if (me) out.push(me); } catch (e) {} }
  return out;
}
function isoAddDays_(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function daysBetween_(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }
function hrAlertsCollect_(cfg) {
  cfg = cfg || alertsCfg_();
  var today = todayIso_(), out = { today: today, contracts: [], probation: [], docs: [], requests: [] };
  var emps = safeRead_(SHEET_EMP).filter(function (e) { return String(e.Active || '').trim().toLowerCase() === 'yes'; }), names = {};
  var docKeys = { NationalIDExpiry: ['انتهاء البطاقة', 'National ID'], IDExpiry: ['انتهاء البطاقة', 'ID'], PassportExpiry: ['انتهاء جواز السفر', 'Passport'], WorkPermitExpiry: ['انتهاء تصريح العمل', 'Work permit'], ResidencyExpiry: ['انتهاء الإقامة', 'Residency'], LicenseExpiry: ['انتهاء رخصة القيادة', 'Driving licence'], HealthCertExpiry: ['انتهاء الشهادة الصحية', 'Health certificate'] };
  emps.forEach(function (e) {
    var code = codeOf_(e), nm = textOf_(e.NameAr) || textOf_(e.NameEn) || code, dept = textOf_(e.Dept); names[code] = nm;
    var base = { code: code, name: nm, dept: dept };
    var ce = safeIso_(e.ContractEnd); if (ce && ce >= isoAddDays_(today, -7) && ce <= isoAddDays_(today, cfg.ce)) out.contracts.push(Object.assign({ date: ce, days: daysBetween_(today, ce) }, base));
    var pe = safeIso_(e.ProbationEnd); if (pe && pe >= isoAddDays_(today, -3) && pe <= isoAddDays_(today, cfg.pe)) out.probation.push(Object.assign({ date: pe, days: daysBetween_(today, pe) }, base));
    Object.keys(docKeys).forEach(function (k) { if (e[k] === undefined) return; var d = safeIso_(e[k]); if (d && d <= isoAddDays_(today, cfg.doc)) out.docs.push(Object.assign({ date: d, days: daysBetween_(today, d), doc: docKeys[k][0], docEn: docKeys[k][1] }, base)); });
  });
  var limit = isoAddDays_(today, -cfg.req);
  safeRead_(SHEET_REQ).forEach(function (r) {
    var sg = stageOf_(r); if (sg !== 'manager' && sg !== 'hr') return;
    var at = String(r.SubmittedAt || '').slice(0, 10); if (!at || at > limit) return;
    var c = String(r.EmpCode).trim(); out.requests.push({ id: String(r.ReqID), type: textOf_(r.Type), code: c, name: names[c] || c, stage: sg === 'manager' ? 'المدير | Manager' : 'HR', since: at, days: daysBetween_(at, today) });
  });
  safeRead_(SHEET_MGRREQ).forEach(function (r) {
    var st = String(r.Status || 'Pending').trim(); if (st !== 'Pending' && st !== '') return;
    var at = String(r.SubmittedAt || '').slice(0, 10); if (!at || at > limit) return;
    out.requests.push({ id: String(r.ReqID), type: textOf_(r.Kind), code: String(r.EmpCode).trim(), name: textOf_(r.EmpName) || String(r.EmpCode), stage: String(r.ManagerStatus || '') === 'Pending' ? 'المدير | Manager' : 'HR', since: at, days: daysBetween_(at, today) });
  });
  var byDate = function (a, b) { return String(a.date).localeCompare(String(b.date)); };
  out.contracts.sort(byDate); out.probation.sort(byDate); out.docs.sort(byDate); out.requests.sort(function (a, b) { return b.days - a.days; });
  try { out.tasks = taskOverdue_(today); } catch (e) { out.tasks = []; }
  out.total = out.contracts.length + out.probation.length + out.docs.length + out.requests.length + out.tasks.length;
  return out;
}
function hrAlertsHtml_(a) {
  var esc = function (t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var dmy = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : esc(iso); };
  var when = function (d) { return d < 0 ? '<b style="color:#B42318">عدّى من ' + (-d) + ' يوم</b>' : d === 0 ? '<b style="color:#B42318">النهارده</b>' : 'بعد ' + d + ' يوم'; };
  var tbl = function (title, head, rows) { if (!rows.length) return ''; return '<h3 style="font-size:15px;color:#1F3864;margin:18px 0 6px">' + title + ' (' + rows.length + ')</h3><table style="border-collapse:collapse;width:100%;font-size:13px" dir="rtl"><tr>' + head.map(function (h) { return '<th style="background:#EEF1F6;padding:6px 8px;text-align:right;border:1px solid #dde3ec">' + h + '</th>'; }).join('') + '</tr>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td style="padding:6px 8px;border:1px solid #dde3ec">' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'; };
  var h = '<div style="font-family:Tahoma,Arial,sans-serif;max-width:760px;margin:auto" dir="rtl"><div style="background:#1F3864;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0;font-weight:bold">Flex PET · تنبيهات HR اليومية · ' + dmy(a.today) + '</div><div style="border:1px solid #dde3ec;border-top:0;padding:12px 18px;border-radius:0 0 10px 10px">';
  h += tbl('عقود بتنتهي', ['الكود', 'الاسم', 'الإدارة', 'نهاية العقد', 'إمتى'], a.contracts.map(function (x) { return [esc(x.code), esc(x.name), esc(x.dept), dmy(x.date), when(x.days)]; }));
  h += tbl('فترات اختبار بتخلص', ['الكود', 'الاسم', 'الإدارة', 'نهاية الاختبار', 'إمتى'], a.probation.map(function (x) { return [esc(x.code), esc(x.name), esc(x.dept), dmy(x.date), when(x.days)]; }));
  h += tbl('مستندات بتنتهي', ['الكود', 'الاسم', 'المستند', 'تاريخ الانتهاء', 'إمتى'], a.docs.map(function (x) { return [esc(x.code), esc(x.name), esc(x.doc), dmy(x.date), when(x.days)]; }));
  h += tbl('طلبات مستنية من فترة', ['رقم الطلب', 'النوع', 'الموظف', 'مستني عند', 'من'], a.requests.map(function (x) { return [esc(x.id), esc(x.type), esc(x.name), esc(x.stage), x.days + ' يوم']; }));
  h += tbl('مهام متأخرة', ['المهمة', 'المسؤول', 'خصصها', 'الميعاد', 'متأخرة من'], (a.tasks || []).map(function (x) { return [esc(x.title) + (x.label ? '<br><small style="color:#666">' + esc(x.label) + '</small>' : ''), esc(x.owner), esc(x.by), dmy(x.date), x.days + ' يوم']; }));
  if (!a.total) h += '<p>مفيش حاجة مستحقة النهارده.</p>';
  var url = settingText_('PORTAL_URL');
  h += '<p style="font-size:11px;color:#888;margin:16px 0 0">رسالة آلية من خدمة البوابة (Code.gs). الإعدادات من برنامج HR > إعدادات البوابة > التنبيهات المجدولة.' + (url ? ' · <a href="' + esc(url) + '">البوابة</a>' : '') + '</p></div></div>';
  return h;
}
function hrAlertsSend_(a, why, force) {
  var cfg = alertsCfg_(), to = alertsRecipients_(cfg), sent = false, err = '';
  if ((a.total || force) && to.length) {
    try {
      if (MailApp.getRemainingDailyQuota() < 1) throw new Error('quota');
      MailApp.sendEmail({ to: to.join(','), subject: 'تنبيهات HR اليومية · Flex PET · ' + a.today + ' (' + a.total + ')', htmlBody: hrAlertsHtml_(a), name: 'Flex PET HR Portal',
        body: 'Contracts: ' + a.contracts.length + ' · Probation: ' + a.probation.length + ' · Documents: ' + a.docs.length + ' · Waiting requests: ' + a.requests.length + ' · Overdue tasks: ' + (a.tasks || []).length });
      sent = true;
    } catch (e) { err = String(e && e.message || e); }
  }
  var last = { at: new Date().toISOString(), why: why, total: a.total, contracts: a.contracts.length, probation: a.probation.length, docs: a.docs.length, requests: a.requests.length, tasks: (a.tasks || []).length, sent: sent, to: to, err: err };
  try { PropertiesService.getScriptProperties().setProperty('ALERTS_LAST', JSON.stringify(last)); } catch (e) {}
  logEvent_('system', 'hr-alerts', why + ': ' + a.total + (sent ? ' sent' : ' not sent') + (err ? ' ' + err : ''));
  return last;
}
/** The daily trigger (made from the HR program). Can also be run by hand from the Apps Script editor. */
function hrDailyAlerts() { READ_CACHE_ = {}; var a = hrAlertsCollect_(); return hrAlertsSend_(a, 'auto', false); }
function alertsGet_(emp) {
  requireAdmin_(emp);
  var cfg = alertsCfg_(), last = null; try { last = JSON.parse(PropertiesService.getScriptProperties().getProperty('ALERTS_LAST') || 'null'); } catch (e) {}
  var trig = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'hrDailyAlerts'; });
  return { ok: true, cfg: cfg, last: last, trigger: trig, recipients: alertsRecipients_(cfg) };
}
function alertsSave_(emp, q) {
  requireAdmin_(emp);
  var to = splitList_(q.to || ''), bad = to.filter(function (x) { return !EMAIL_RE_.test(x); });
  if (bad.length) throw new Error('إيميل غير صالح | Bad e-mail: ' + bad.join(', '));
  var num = function (v, lo, hi, name) { var n = parseInt(v, 10); if (!isFinite(n) || n < lo || n > hi) throw new Error('قيمة غير صالحة | Bad value: ' + name); return String(n); };
  var on = q.on === true;
  writeSettings_(codeOf_(emp), { ALERTS_AUTO: on ? 'Yes' : 'No', ALERTS_HOUR: num(q.hour, 0, 23, 'hour'), ALERTS_TO: to.join(', '), ALERTS_CE_DAYS: num(q.ce, 1, 180, 'contract days'), ALERTS_PE_DAYS: num(q.pe, 1, 90, 'probation days'), ALERTS_DOC_DAYS: num(q.doc, 1, 180, 'document days'), ALERTS_REQ_DAYS: num(q.req, 1, 30, 'request days') });
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'hrDailyAlerts') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('hrDailyAlerts').timeBased().everyDays(1).atHour(parseInt(q.hour, 10)).inTimezone(TZ_).create();
  logEvent_(codeOf_(emp), 'alerts-settings', (on ? 'on ' : 'off ') + q.hour);
  return alertsGet_(emp);
}
function alertsRun_(emp, q) {
  requireAdmin_(emp);
  var a = hrAlertsCollect_(), last = q.send ? hrAlertsSend_(a, 'manual by ' + codeOf_(emp), true) : null;
  return { ok: true, preview: a, last: last };
}

/* ======================================================================================
   HR APP ACCOUNTS (replaces the page lock password, the screen passwords and the old roles)
   - The super admin (the codes in ADMIN_CODES) creates an account for any employee and gives him a temporary code.
   - First sign-in: employee code + temporary code, then he sets his own password (kept as a keyed hash, never readable).
   - The super admin decides per screen: hidden / view / edit, and per action: export, delete, bulk actions, print, upload.
   - Files are read and written only through this service with the owner's Drive; the file rights follow the screens.
   ====================================================================================== */
var SHEET_AUSERS = 'AppUsers', AUSER_HEADERS = ['Code', 'Status', 'PassSalt', 'PassHash', 'TempSalt', 'TempHash', 'TempExpiry', 'MustChange', 'FailCount', 'LockedUntil', 'Perms', 'Template', 'CreatedBy', 'CreatedAt', 'LastLogin', 'PassChangedAt', 'Note'];
var SHEET_ASESS = 'AppSessions', ASESS_HEADERS = ['TokHash', 'Code', 'Created', 'Expires', 'Remember', 'Device'];
var SHEET_AAUDIT = 'AppAudit', AAUDIT_HEADERS = ['At', 'Code', 'Action', 'Detail', 'By'];
var APP_TEMP_DAYS = 2, APP_IDLE_SECONDS = 1800, APP_MAX_HOURS = 12, APP_REMEMBER_DAYS = 30, APP_MAX_FAILS = 5;
var APP_LOCK_MIN = [15, 60, 1440];
var APP_CUR_ = null;   /* the HR app account of the current request (set by appAuthed_) */
var APP_CAT_SCREENS_ = {
  pay: ['payengine', 'payslip', 'pay', 'payreview', 'payexc', 'payactions', 'paytrend', 'paycapa'],
  tm: ['tmx', 'att', 'leave', 'lvrecon', 'tmsettings', 'tmmonthly', 'tmleaves', 'shift'],
  pms: ['pmx', 'pms', 'train', 'appraisal']
};
var APP_ACTIONS_ = ['export', 'delete', 'bulk', 'print', 'upload'];
function superCodes_() {
  var list = String(ADMIN_CODES || '').split(',');
  try { list = list.concat(String(PropertiesService.getScriptProperties().getProperty('ADMIN_CODES') || '').split(',')); } catch (e) {}
  return list.map(function (x) { return String(x).trim(); }).filter(function (x) { return x; });
}
function appCatOf_(screen) { for (var k in APP_CAT_SCREENS_) if (APP_CAT_SCREENS_[k].indexOf(screen) >= 0) return k; return 'wf'; }
function appPermsParse_(txt) { var p = {}; try { p = JSON.parse(String(txt || '') || '{}') || {}; } catch (e) { p = {}; } p.v = p.v && typeof p.v === 'object' ? p.v : {}; p.a = p.a && typeof p.a === 'object' ? p.a : {}; return p; }
function appCats_(perms) {
  var r = { other: 1 }, w = {}, any = false;
  Object.keys(perms.v || {}).forEach(function (s) {
    var lev = perms.v[s]; if (lev !== 'r' && lev !== 'w') return; any = true;
    var c = appCatOf_(s); r[c] = 1; if (c === 'pay') r.tm = 1;
    if (lev === 'w') { w[c] = 1; w.other = 1; }
  });
  if (any) r.wf = 1;
  return { r: Object.keys(r), w: Object.keys(w) };
}
function appUsersRead_() { return safeRead_(SHEET_AUSERS); }
function appUserRow_(code) { code = String(code || '').trim(); return appUsersRead_().filter(function (u) { return String(u.Code).trim().replace(/\.0+$/, '') === code; })[0] || null; }
function appUserWrite_(code, fields) {
  var sh = ensureSheet_(SHEET_AUSERS, AUSER_HEADERS), vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); });
  AUSER_HEADERS.forEach(function (h) { if (head.indexOf(h) < 0) { sh.getRange(1, head.length + 1).setValue(h); head.push(h); } });
  var iC = head.indexOf('Code'), row = -1;
  for (var r = 1; r < vals.length; r++) if (String(vals[r][iC]).trim().replace(/\.0+$/, '') === String(code)) { row = r; break; }
  if (row < 0) { var line = head.map(function (h) { return h === 'Code' ? String(code) : (fields[h] === undefined ? '' : cs_(fields[h])); }); sh.appendRow(line); }
  else Object.keys(fields).forEach(function (k) { var i = head.indexOf(k); if (i >= 0) sh.getRange(row + 1, i + 1).setValue(cs_(fields[k])); });
  READ_CACHE_ = READ_CACHE_ ? {} : null;
}
function appAudit_(code, action, detail) {
  try { var sh = ensureSheet_(SHEET_AAUDIT, AAUDIT_HEADERS); sh.appendRow([new Date().toISOString(), String(code || ''), String(action), String(detail || '').slice(0, 300), APP_CUR_ ? APP_CUR_.code : '']); } catch (e) {}
}
function appTokHash_(tok) { return hashValue_('app-session', tok); }
function appNewToken_(code, remember, device) {
  var tok = 'A.' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''), h = appTokHash_(tok), now = Date.now();
  var exp = now + (remember ? APP_REMEMBER_DAYS * 86400000 : APP_MAX_HOURS * 3600000);
  ensureSheet_(SHEET_ASESS, ASESS_HEADERS).appendRow([h, String(code), new Date(now).toISOString(), new Date(exp).toISOString(), remember ? 'Yes' : 'No', String(device || '').slice(0, 80)]);
  CacheService.getScriptCache().put('asess:' + h, [code, now, remember ? 1 : 0, exp].join('|'), remember ? 21600 : APP_IDLE_SECONDS);
  return tok;
}
function appSessionsOf_(code) { return safeRead_(SHEET_ASESS).filter(function (s) { return String(s.Code).trim() === String(code) && dateMs_(s.Expires) > Date.now(); }); }
function appRevoke_(code, exceptHash) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ASESS); if (!sh) return 0;
  var vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); }), iC = head.indexOf('Code'), iH = head.indexOf('TokHash'), n = 0, c = CacheService.getScriptCache();
  for (var r = vals.length - 1; r >= 1; r--) {
    var exp = dateMs_(vals[r][head.indexOf('Expires')]);
    if ((String(vals[r][iC]).trim() === String(code) && vals[r][iH] !== exceptHash) || exp < Date.now() - 86400000) { c.remove('asess:' + vals[r][iH]); sh.deleteRow(r + 1); if (String(vals[r][iC]).trim() === String(code)) n++; }
  }
  return n;
}
var APP_EXPIRED_ = 'انتهت الجلسة، سجّل دخول تاني | Session expired, please sign in again';
function appAuthed_(token) {
  var h = appTokHash_(token), c = CacheService.getScriptCache(), v = c.get('asess:' + h), code, born, rem, exp;
  if (v) { var p = v.split('|'); code = p[0]; born = +p[1]; rem = p[2] === '1'; exp = +p[3]; }
  else {
    var row = safeRead_(SHEET_ASESS).filter(function (s) { return s.TokHash === h; })[0];
    if (!row || String(row.Remember) !== 'Yes') throw new Error(APP_EXPIRED_);
    code = String(row.Code).trim(); born = dateMs_(row.Created); rem = true; exp = dateMs_(row.Expires);
  }
  if (!code || Date.now() > exp) { c.remove('asess:' + h); throw new Error(APP_EXPIRED_); }
  c.put('asess:' + h, [code, born, rem ? 1 : 0, exp].join('|'), rem ? 21600 : APP_IDLE_SECONDS);
  var u = appUserRow_(code), sup = superCodes_().indexOf(code) >= 0;
  if (!u || String(u.Status || 'active') === 'disabled') { c.remove('asess:' + h); throw new Error('الحساب ده متوقف | This account is disabled'); }
  var emp = findEmp_(code); if (!emp) throw new Error(APP_EXPIRED_);
  APP_CUR_ = { code: code, super: sup, perms: appPermsParse_(u.Perms), hash: h };
  return emp;
}
function appRequireSuper_(emp) { if (!APP_CUR_ || !APP_CUR_.super || APP_CUR_.code !== codeOf_(emp)) throw new Error('الشاشة دي للسوبر أدمن بس | Super admin only'); }
function appNameOf_(code) { var e = findEmp_(code); return e ? (textOf_(e.NameAr) || textOf_(e.NameEn) || code) : code; }
function appMeObj_(code) {
  var sup = superCodes_().indexOf(code) >= 0, u = appUserRow_(code) || {}, perms = appPermsParse_(u.Perms), cats = sup ? { r: ['*'], w: ['*'] } : appCats_(perms);
  return { code: code, name: appNameOf_(code), super: sup, perms: sup ? null : perms, r: cats.r, w: cats.w, actions: APP_ACTIONS_ };
}
function appLockCheck_(u) { var t = dateMs_(u.LockedUntil); if (t > Date.now()) throw new Error('الحساب مقفول مؤقتاً بسبب محاولات غلط، حاول بعد ' + Math.ceil((t - Date.now()) / 60000) + ' دقيقة | Account locked for ' + Math.ceil((t - Date.now()) / 60000) + ' minutes after wrong tries'); }
function appFail_(code, u) {
  var n = num_(u.FailCount) + 1, f = { FailCount: n };
  if (n >= APP_MAX_FAILS) { var lv = num_(CacheService.getScriptCache().get('alockn:' + code)); f.LockedUntil = new Date(Date.now() + APP_LOCK_MIN[Math.min(lv, 2)] * 60000).toISOString(); f.FailCount = 0; CacheService.getScriptCache().put('alockn:' + code, String(lv + 1), 21600); appAudit_(code, 'locked', APP_LOCK_MIN[Math.min(lv, 2)] + ' min'); }
  appUserWrite_(code, f); failAlert_();
  throw new Error('الكود أو الباسورد غلط | Wrong code or password');
}
function appPwOk_(pw, code) {
  pw = String(pw || '');
  if (pw.length < 8) throw new Error('الباسورد لازم 8 حروف على الأقل | The password needs at least 8 characters');
  if (pw.indexOf(String(code)) >= 0) throw new Error('الباسورد مينفعش يكون فيه الكود | The password must not contain your code');
  if (!/[A-Za-z؀-ۿ]/.test(pw) || !/\d/.test(pw)) throw new Error('الباسورد لازم يكون فيه حروف وأرقام | The password needs letters and digits');
}
/* ----- the super admin sign-in: approved browsers, pairing codes, and wrong tries counted per browser ----- */
var APP_SUP_FAILS = 5, APP_SUP_LOCK_SEC = 900;
function appSupGate_(code, client, pair) {
  var tl = adminTrustGet_(code), c = CacheService.getScriptCache();
  if (tl.length && !(client && adminTrusted_(code, client))) {
    var pc = String(pair || '').trim().toUpperCase();
    if (!pc || !client) throw new Error('PAIR|الجهاز ده مش معتمد لدخول السوبر أدمن. اعمل كود ربط من جهاز معتمد (قايمة حسابك > أجهزة الدخول المعتمدة، أو إعدادات البوابة) واكتبه هنا | This browser is not approved for the super admin sign-in. Make a pairing code on an approved device (your account menu > Approved devices, or the portal settings) and enter it here');
    var want = c.get('apair:' + code), pf = num_(c.get('apairf:' + code));
    if (!want || pf >= 5 || pc !== want) {
      c.put('apairf:' + code, String(pf + 1), 600); if (pf + 1 >= 5) c.remove('apair:' + code);
      appAudit_(code, 'pair-failed', client.slice(0, 8));
      throw new Error('PAIR|كود الربط غلط أو انتهى. اعمل كود جديد من جهاز معتمد | The pairing code is wrong or expired. Make a new one on an approved device');
    }
    if (num_(c.get('afail:' + code + ':' + client)) >= APP_SUP_FAILS) throw new Error('محاولات كتير غلط من الجهاز ده، حاول بعد 15 دقيقة | Too many wrong tries from this device, try again in 15 minutes');
    return true;
  }
  if (client && num_(c.get('afail:' + code + ':' + client)) >= APP_SUP_FAILS) throw new Error('محاولات كتير غلط من الجهاز ده، حاول بعد 15 دقيقة | Too many wrong tries from this device, try again in 15 minutes');
  return !tl.length && !!client;   /* the very first sign-in approves that browser */
}
function appSupFail_(code, client) {
  var c = CacheService.getScriptCache(), k = 'afail:' + code + ':' + (client || 'none'), n = num_(c.get(k)) + 1;
  c.put(k, String(n), APP_SUP_LOCK_SEC); if (n === APP_SUP_FAILS) appAudit_(code, 'device-locked', (client || 'none').slice(0, 8)); failAlert_();
}
function appSupOk_(code, client, trustNew) {
  var c = CacheService.getScriptCache(); if (client) c.remove('afail:' + code + ':' + client);
  if (trustNew && client) { adminTrustAdd_(code, client); c.remove('apair:' + code); appAudit_(code, 'device-approved', client.slice(0, 6)); }
}
function appLogin_(q) {
  var code = String(q.code || '').trim().replace(/\.0+$/, ''), secret = String(q.password || '');
  if (!code || !secret) throw new Error('اكتب الكود والباسورد | Enter the code and password');
  var u = appUserRow_(code), sup = superCodes_().indexOf(code) >= 0;
  /* the super admin signs in only from a browser he approved (the same approved browsers as the portal admin sign-in),
     or with a one-time pairing code made on one. Tries from other browsers stop before the password is checked, and
     wrong passwords lock only the browser that typed them: nobody can guess his password or lock him out. */
  var client = /^[A-Za-z0-9_-]{8,64}$/.test(String(q.client || '')) ? String(q.client) : '', supTrustNew = false;
  if (sup) supTrustNew = appSupGate_(code, client, q.pair);
  var supNoPass = sup && u && !String(u.PassHash || '').trim() && !(u.TempHash && dateMs_(u.TempExpiry) > Date.now());
  if (sup && (!u || supNoPass)) {   /* the super admin's first sign-in (or a first sign-in that stopped before the password was set): with his portal PIN */
    var e0 = findEmp_(code); if (!e0 || !verifyPin_(secret, e0.PinSalt, e0.PinHash)) { appSupFail_(code, client); throw new Error('أول دخول للسوبر أدمن بيكون بالـ PIN بتاع البوابة | The super admin signs in the first time with his portal PIN'); }
    appSupOk_(code, client, supTrustNew);
    appUserWrite_(code, u ? { Status: 'active', MustChange: 'Yes' } : { Status: 'active', MustChange: 'Yes', Perms: '{}', CreatedBy: code, CreatedAt: new Date().toISOString(), Note: 'Super admin' });
    var st0 = Utilities.getUuid(); CacheService.getScriptCache().put('asetup:' + st0, code, 900); appAudit_(code, 'first-sign-in', 'super admin');
    return { ok: true, v: CODE_VERSION, mustChange: true, setup: st0, name: appNameOf_(code) };
  }
  if (!u) { failAlert_(); throw new Error('الكود أو الباسورد غلط | Wrong code or password'); }
  if (String(u.Status || 'active') === 'disabled') throw new Error('الحساب ده متوقف. كلّم السوبر أدمن | This account is disabled. Ask the super admin');
  if (!sup) appLockCheck_(u);
  var okPw = u.PassHash && verifyPin_(secret, u.PassSalt, u.PassHash);
  var okTemp = !okPw && u.TempHash && dateMs_(u.TempExpiry) > Date.now() && verifyPin_(secret, u.TempSalt, u.TempHash);
  if (!okPw && !okTemp) { if (sup) { appSupFail_(code, client); throw new Error('الكود أو الباسورد غلط | Wrong code or password'); } return appFail_(code, u); }
  if (sup) appSupOk_(code, client, supTrustNew);
  appUserWrite_(code, { FailCount: 0, LockedUntil: '' });
  if (okTemp || String(u.MustChange) === 'Yes') {
    var st = Utilities.getUuid(); CacheService.getScriptCache().put('asetup:' + st, code, 900); appAudit_(code, okTemp ? 'temp-code-used' : 'must-change', '');
    return { ok: true, v: CODE_VERSION, mustChange: true, setup: st, name: appNameOf_(code) };
  }
  appUserWrite_(code, { LastLogin: new Date().toISOString() });
  var tok = appNewToken_(code, q.remember === true, q.device); appAudit_(code, 'sign-in', q.remember ? 'remember device' : '');
  return { ok: true, v: CODE_VERSION, token: tok, me: appMeObj_(code) };
}
function appSetPassword_(q) {
  var code = CacheService.getScriptCache().get('asetup:' + String(q.setup || ''));
  if (!code) throw new Error('انتهت الخطوة دي، ادخل تاني بالكود المؤقت | This step expired, sign in again');
  appPwOk_(q.password, code);
  var salt = Utilities.getUuid();
  appUserWrite_(code, { PassSalt: salt, PassHash: pinHash_(salt, String(q.password)), TempSalt: '', TempHash: '', TempExpiry: '', MustChange: 'No', FailCount: 0, LockedUntil: '', PassChangedAt: new Date().toISOString(), LastLogin: new Date().toISOString() });
  CacheService.getScriptCache().remove('asetup:' + q.setup);
  appAudit_(code, 'password-set', '');
  var tok = appNewToken_(code, q.remember === true, q.device);
  return { ok: true, v: CODE_VERSION, token: tok, me: appMeObj_(code) };
}
function appChangePassword_(emp, q) {
  var code = codeOf_(emp), u = appUserRow_(code); if (!u) throw new Error(APP_EXPIRED_);
  if (!verifyPin_(String(q.old || ''), u.PassSalt, u.PassHash)) throw new Error('الباسورد الحالي غلط | The current password is wrong');
  appPwOk_(q.password, code); var salt = Utilities.getUuid();
  appUserWrite_(code, { PassSalt: salt, PassHash: pinHash_(salt, String(q.password)), PassChangedAt: new Date().toISOString() });
  appRevoke_(code, APP_CUR_ && APP_CUR_.hash); appAudit_(code, 'password-changed', 'other devices signed out');
  return { ok: true };
}
function appMe_(emp) { return { ok: true, v: CODE_VERSION, me: appMeObj_(codeOf_(emp)) }; }
function appLogout_(emp, q) {
  var code = codeOf_(emp);
  if (q && q.all) { var n = appRevoke_(code, ''); appAudit_(code, 'sign-out-all', n + ' devices'); return { ok: true, n: n }; }
  if (APP_CUR_) { CacheService.getScriptCache().remove('asess:' + APP_CUR_.hash); var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ASESS);
    if (sh) { var v = sh.getDataRange().getValues(); for (var r = v.length - 1; r >= 1; r--) if (v[r][0] === APP_CUR_.hash) sh.deleteRow(r + 1); } }
  appAudit_(code, 'sign-out', ''); return { ok: true };
}
/* ----- super admin: users, permissions, templates, devices, log ----- */
function appTemplates_() { try { var t = JSON.parse(PropertiesService.getScriptProperties().getProperty('APP_TEMPLATES') || '{}'); return t && typeof t === 'object' ? t : {}; } catch (e) { return {}; } }
function appUsersList_(emp) {
  appRequireSuper_(emp);
  var names = {}; readSheet_(SHEET_EMP).forEach(function (e) { if (String(e.Active || '').trim().toLowerCase() === 'yes') names[codeOf_(e)] = { n: textOf_(e.NameAr) || textOf_(e.NameEn), d: textOf_(e.Dept) }; });
  var sess = safeRead_(SHEET_ASESS).filter(function (s) { return dateMs_(s.Expires) > Date.now(); }), sup = superCodes_();
  var rows = appUsersRead_().map(function (u) {
    var c = String(u.Code).trim().replace(/\.0+$/, ''), n = names[c] || {};
    var st = String(u.Status || 'active') === 'disabled' ? 'disabled' : dateMs_(u.LockedUntil) > Date.now() ? 'locked' : (!u.PassHash ? 'pending' : 'active');
    return { code: c, name: n.n || appNameOf_(c), dept: n.d || '', super: sup.indexOf(c) >= 0, status: st, tempExpiry: u.TempHash ? String(u.TempExpiry || '') : '', lastLogin: String(u.LastLogin || ''), template: String(u.Template || ''), perms: appPermsParse_(u.Perms), devices: sess.filter(function (s) { return String(s.Code).trim() === c; }).map(function (s) { return { h: String(s.TokHash).slice(0, 10), created: String(s.Created), remember: String(s.Remember) === 'Yes', device: String(s.Device || '') }; }), note: String(u.Note || '') };
  });
  return { ok: true, rows: rows, names: names, templates: appTemplates_(), supers: sup, actions: APP_ACTIONS_ };
}
function appTempIssue_(code) {
  var t = String(Math.floor(100000 + Math.random() * 900000)) + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + String.fromCharCode(65 + Math.floor(Math.random() * 26)), salt = Utilities.getUuid(), exp = new Date(Date.now() + APP_TEMP_DAYS * 86400000).toISOString();
  appUserWrite_(code, { TempSalt: salt, TempHash: pinHash_(salt, t), TempExpiry: exp, MustChange: 'Yes', FailCount: 0, LockedUntil: '' });
  return { temp: t, expires: exp };
}
function appUserCreate_(emp, q) {
  appRequireSuper_(emp);
  var code = String(q.code || '').trim().replace(/\.0+$/, '');
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(code)) throw new Error('كود غير صالح | Bad code');
  if (!findEmp_(code)) throw new Error('الموظف مش موجود أو مش نشط في البوابة | Employee not found or not active in the portal');
  if (appUserRow_(code)) throw new Error('الموظف ده عنده حساب بالفعل | This employee already has an account');
  var perms = q.perms && typeof q.perms === 'object' ? q.perms : (q.template && appTemplates_()[q.template]) || { v: {}, a: {} };
  appUserWrite_(code, { Status: 'active', Perms: JSON.stringify(appPermsClean_(perms)), Template: String(q.template || ''), CreatedBy: codeOf_(emp), CreatedAt: new Date().toISOString(), Note: String(q.note || '').slice(0, 200) });
  var t = appTempIssue_(code); appAudit_(code, 'account-created', q.template || '');
  var out = appUsersList_(emp); out.issued = { code: code, name: appNameOf_(code), temp: t.temp, expires: t.expires }; return out;
}
function appPermsClean_(p) {
  var out = { v: {}, a: {} };
  Object.keys((p && p.v) || {}).forEach(function (k) { if (/^[A-Za-z0-9_]{1,30}$/.test(k) && /^(h|r|w)$/.test(p.v[k])) out.v[k] = p.v[k]; });
  APP_ACTIONS_.forEach(function (k) { if (p && p.a && p.a[k]) out.a[k] = 1; });
  return out;
}
function appUserSet_(emp, q) {
  appRequireSuper_(emp);
  var code = String(q.code || '').trim(); if (!appUserRow_(code)) throw new Error('الحساب مش موجود | No such account');
  if (superCodes_().indexOf(code) >= 0 && (q.status === 'disabled')) throw new Error('مينفعش توقف السوبر أدمن | The super admin cannot be disabled');
  var f = {};
  if (q.perms) f.Perms = JSON.stringify(appPermsClean_(q.perms));
  if (q.template !== undefined) f.Template = String(q.template || '');
  if (q.status === 'disabled' || q.status === 'active') f.Status = q.status;
  if (q.unlock) { f.LockedUntil = ''; f.FailCount = 0; }
  appUserWrite_(code, f);
  if (q.status === 'disabled') appRevoke_(code, '');
  appAudit_(code, q.perms ? 'permissions-changed' : q.status ? 'status-' + q.status : 'updated', q.template || '');
  return appUsersList_(emp);
}
function appUserTemp_(emp, q) {
  appRequireSuper_(emp);
  var code = String(q.code || '').trim(); if (!appUserRow_(code)) throw new Error('الحساب مش موجود | No such account');
  var t = appTempIssue_(code); appRevoke_(code, ''); appAudit_(code, 'temp-code-issued', 'devices signed out');
  var out = appUsersList_(emp); out.issued = { code: code, name: appNameOf_(code), temp: t.temp, expires: t.expires }; return out;
}
function appUserRevoke_(emp, q) { appRequireSuper_(emp); var n = appRevoke_(String(q.code || '').trim(), ''); appAudit_(q.code, 'devices-signed-out', n + ''); return appUsersList_(emp); }
function appUserDelete_(emp, q) {
  appRequireSuper_(emp);
  var code = String(q.code || '').trim(); if (superCodes_().indexOf(code) >= 0) throw new Error('مينفعش تحذف السوبر أدمن | The super admin cannot be deleted');
  appRevoke_(code, '');
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_AUSERS);
  if (sh) { var v = sh.getDataRange().getValues(), i = v[0].map(function (h) { return String(h).trim(); }).indexOf('Code'); for (var r = v.length - 1; r >= 1; r--) if (String(v[r][i]).trim().replace(/\.0+$/, '') === code) sh.deleteRow(r + 1); }
  READ_CACHE_ = READ_CACHE_ ? {} : null; appAudit_(code, 'account-deleted', ''); return appUsersList_(emp);
}
function appTemplateSave_(emp, q) {
  appRequireSuper_(emp);
  var name = String(q.name || '').trim().slice(0, 40), t = appTemplates_();
  if (!name) throw new Error('اكتب اسم القالب | Name the template');
  if (q.remove) delete t[name]; else t[name] = appPermsClean_(q.perms || {});
  PropertiesService.getScriptProperties().setProperty('APP_TEMPLATES', JSON.stringify(t)); appAudit_('', q.remove ? 'template-deleted' : 'template-saved', name);
  return appUsersList_(emp);
}
function appAuditList_(emp) {
  appRequireSuper_(emp);
  var rows = safeRead_(SHEET_AAUDIT).slice(-300).reverse().map(function (r) { return { at: String(r.At), code: String(r.Code), action: String(r.Action), detail: String(r.Detail || ''), by: String(r.By || '') }; });
  return { ok: true, rows: rows };
}

/* ======================================================================================
   HR APP TASKS (the "My day" card and "My tasks" in the HR program)
   - Every task is one row in AppTasks: a title, a time, a reminder, a repeat over a period, a linked screen and/or record.
   - Owner = the HR app account that does it; By = who made it. Only the super admin gives tasks to other people.
   - A user sees the tasks he owns and the ones he gave; the super admin can see all of them.
   - Done is kept per day (a repeating task is done for one day at a time).
   ====================================================================================== */
var SHEET_ATASKS = 'AppTasks', ATASK_HEADERS = ['ID', 'Title', 'Owner', 'By', 'RecKey', 'RecLabel', 'View', 'Start', 'Time', 'Rem', 'Rep', 'End', 'Done', 'Paused', 'Status', 'CreatedAt', 'UpdatedAt', 'Note'];
var TASK_REMS_ = [-1, 0, 5, 15, 30], TASK_REPS_ = ['once', 'daily', 'workdays', 'weekly', 'every', 'monthly'];
/* tasks: the HR program (A. token) or the employee portal (own tasks only, never the super admin powers) */
function taskTok_(token) { if (/^A\./.test(String(token || ''))) return appOnly_(token); APP_CUR_ = null; return authed_(String(token || '')); }
function appOnly_(token) { if (!/^A\./.test(String(token || ''))) throw new Error('سجّل دخول برنامج HR الأول | Sign in to the HR program first'); return appAuthed_(String(token)); }
function taskSheet_() {
  var sh = ensureSheet_(SHEET_ATASKS, ATASK_HEADERS);
  try { if (sh.getRange(1, 1).getNumberFormat() !== '@') sh.getRange(1, 1, sh.getMaxRows(), ATASK_HEADERS.length).setNumberFormat('@'); } catch (e) {}   /* dates and times stay as typed text */
  return sh;
}
function taskIso_(v) { if (v instanceof Date) return Utilities.formatDate(v, TZ_, 'yyyy-MM-dd'); var s = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : (safeIso_(v) || ''); }
function taskHm_(v) { if (v instanceof Date) return Utilities.formatDate(v, TZ_, 'HH:mm'); var m = /^(\d{1,2}):(\d{2})/.exec(String(v || '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? ('0' + (+m[1])).slice(-2) + ':' + m[2] : ''; }
function taskJson_(v, d) { try { var o = JSON.parse(String(v || '')); return o && typeof o === 'object' ? o : d; } catch (e) { return d; } }
function taskNames_() { var n = {}; safeRead_(SHEET_EMP).forEach(function (e) { n[codeOf_(e)] = textOf_(e.NameAr) || textOf_(e.NameEn) || codeOf_(e); }); return n; }
function taskObj_(r, names) {
  var o = String(r.Owner || '').trim().replace(/\.0+$/, ''), b = String(r.By || '').trim().replace(/\.0+$/, '');
  return { id: String(r.ID), title: String(r.Title || ''), owner: o, ownerName: names[o] || o, by: b, byName: names[b] || b, key: String(r.RecKey || ''), label: String(r.RecLabel || ''), v: String(r.View || ''),
    start: taskIso_(r.Start), time: taskHm_(r.Time), rem: TASK_REMS_.indexOf(+r.Rem) >= 0 && String(r.Rem) !== '' ? +r.Rem : -1, rep: taskJson_(r.Rep, { type: 'once' }), end: taskJson_(r.End, { type: 'never' }),
    done: taskJson_(r.Done, {}), paused: String(r.Paused) === 'Yes', created: String(r.CreatedAt || ''), updated: String(r.UpdatedAt || ''), note: String(r.Note || '') };
}
function taskRows_() { return safeRead_(SHEET_ATASKS).filter(function (r) { return String(r.ID || '').trim() && String(r.Status || 'active') !== 'deleted'; }); }
function taskUsers_() {
  var names = taskNames_(), sup = superCodes_(), seen = {};
  var app = appUsersRead_().filter(function (u) { return String(u.Status || 'active') !== 'disabled'; }).map(function (u) { var c = String(u.Code).trim().replace(/\.0+$/, ''); seen[c] = 1; return { code: c, name: names[c] || appNameOf_(c), super: sup.indexOf(c) >= 0 }; })
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  /* then every other active employee: the task shows in "My day" on his employee portal */
  var emps = activeEmps_().map(function (e) { var c = codeOf_(e); return seen[c] ? null : { code: c, name: names[c] || c, super: false, portal: true }; }).filter(Boolean)
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  return app.concat(emps);
}
function taskList_(emp, q) {
  var me = codeOf_(emp), sup = !!(APP_CUR_ && APP_CUR_.super), all = sup && q && q.all, names = taskNames_();
  var rows = taskRows_().filter(function (r) { var o = String(r.Owner).trim().replace(/\.0+$/, ''), b = String(r.By).trim().replace(/\.0+$/, ''); return all || o === me || b === me; }).map(function (r) { return taskObj_(r, names); });
  return { ok: true, v: CODE_VERSION, me: me, super: sup, tasks: rows, users: sup ? taskUsers_() : [{ code: me, name: names[me] || me, super: false }], at: new Date().toISOString() };
}
function taskClean_(t, me, sup) {
  var title = String(t.title || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!title) throw new Error('اكتب اسم المهمة | Enter the task name');
  var owner = String(t.owner || me).trim().replace(/\.0+$/, '');
  if (owner !== me) { if (!sup) throw new Error('تخصيص المهام لحد تاني للسوبر أدمن بس | Only the super admin gives tasks to other people'); var u = appUserRow_(owner); if ((!u || String(u.Status || 'active') === 'disabled') && !findEmp_(owner)) throw new Error('الكود ده مش لموظف على رأس العمل | This code is not an active employee'); }
  var start = taskIso_(t.start) || todayIso_(), rep = t.rep && typeof t.rep === 'object' ? t.rep : { type: 'once' }, r = { type: TASK_REPS_.indexOf(rep.type) >= 0 ? rep.type : 'once' };
  if (r.type === 'weekly') { r.days = (rep.days || []).map(Number).filter(function (d) { return d >= 0 && d <= 6; }); if (!r.days.length) throw new Error('اختار يوم واحد على الأقل | Pick at least one day'); }
  if (r.type === 'every') r.n = Math.max(1, Math.min(365, parseInt(rep.n, 10) || 1));
  if (r.type === 'monthly') r.dom = Math.max(1, Math.min(31, parseInt(rep.dom, 10) || 1));
  var e0 = t.end && typeof t.end === 'object' ? t.end : { type: 'never' }, e = { type: r.type === 'once' ? 'never' : (['never', 'date', 'count'].indexOf(e0.type) >= 0 ? e0.type : 'never') };
  if (e.type === 'date') { e.date = taskIso_(e0.date); if (!e.date || e.date < start) throw new Error('تاريخ النهاية غلط | Bad end date'); }
  if (e.type === 'count') e.count = Math.max(1, Math.min(999, parseInt(e0.count, 10) || 1));
  var time = taskHm_(t.time), rem = TASK_REMS_.indexOf(+t.rem) >= 0 ? +t.rem : -1; if (!time) rem = -1;
  var key = String(t.key || '').trim(); if (key && !/^(emp|cand|req):[^\s]{1,60}$/.test(key)) key = '';
  return { Title: title, Owner: owner, RecKey: key, RecLabel: key ? String(t.label || '').slice(0, 200) : '', View: /^[A-Za-z0-9_]{0,30}$/.test(String(t.v || '')) ? String(t.v || '') : '',
    Start: start, Time: time, Rem: String(rem), Rep: JSON.stringify(r), End: JSON.stringify(e), Paused: t.paused ? 'Yes' : 'No', Note: String(t.note || '').slice(0, 1000) };
}
function taskWrite_(id, fields) {
  var sh = taskSheet_(), vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); });
  ATASK_HEADERS.forEach(function (h) { if (head.indexOf(h) < 0) { sh.getRange(1, head.length + 1).setValue(h); head.push(h); } });
  var iId = head.indexOf('ID'), row = -1;
  for (var r = 1; r < vals.length; r++) if (String(vals[r][iId]) === String(id)) { row = r; break; }
  if (row < 0) sh.appendRow(head.map(function (h) { return h === 'ID' ? String(id) : (fields[h] === undefined ? '' : String(cs_(fields[h]))); }));
  else Object.keys(fields).forEach(function (k) { var i = head.indexOf(k); if (i >= 0) sh.getRange(row + 1, i + 1).setValue(String(cs_(fields[k]))); });
  READ_CACHE_ = READ_CACHE_ ? {} : null;
}
function taskFind_(id) { return taskRows_().filter(function (r) { return String(r.ID) === String(id); })[0] || null; }
function taskCanEdit_(r, me, sup) { return sup || String(r.By).trim().replace(/\.0+$/, '') === me; }
function taskCanTick_(r, me, sup) { return sup || String(r.By).trim().replace(/\.0+$/, '') === me || String(r.Owner).trim().replace(/\.0+$/, '') === me; }
function taskMailNew_(owner, byName, f) {
  var to = emailOfCode_(owner); if (!to) return false;
  var when = f.Start + (f.Time ? ' ' + f.Time : '');
  var u = appUserRow_(owner), inApp = !!(u && String(u.Status || 'active') !== 'disabled'), whereAr = inApp ? 'في برنامج HR' : 'في بوابة الموظف (يومي)', whereEn = inApp ? 'in the HR program' : 'in the employee portal ("My day")';
  return sendMail_(owner, to, 'مهمة جديدة من ' + byName + ' · New task from ' + byName, 'اتخصصت لك مهمة جديدة ' + whereAr + ': «' + f.Title + '» · الميعاد: ' + when + (f.RecLabel ? ' · ' + f.RecLabel : ''),
    'You have a new task ' + whereEn + ': "' + f.Title + '" · Due: ' + when + (f.RecLabel ? ' · ' + f.RecLabel : ''), 'task');
}
function taskSave_(emp, q) {
  var me = codeOf_(emp), sup = !!(APP_CUR_ && APP_CUR_.super), list = Array.isArray(q.tasks) ? q.tasks : (q.task ? [q.task] : []), mailed = 0, byName = appNameOf_(me);
  if (!list.length) throw new Error('مفيش مهمة | No task'); if (list.length > 300) throw new Error('كتير قوي مرة واحدة | Too many at once');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    list.forEach(function (t) {
      var f = taskClean_(t, me, sup), now = new Date().toISOString(), old = t.id ? taskFind_(t.id) : null;
      if (old) {
        if (!taskCanEdit_(old, me, sup)) throw new Error('المهمة دي مش إنت اللي عاملها، تقدر تعلّم إنها خلصت بس | You did not make this task, you can only mark it done');
        f.UpdatedAt = now; taskWrite_(old.ID, f);
        if (q.notify && f.Owner !== me && f.Owner !== String(old.Owner).trim() && taskMailNew_(f.Owner, byName, f)) mailed++;
      } else {
        var id = 'T' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
        f.By = me; f.Done = '{}'; f.Status = 'active'; f.CreatedAt = now; f.UpdatedAt = now; taskWrite_(id, f);
        if (q.notify && f.Owner !== me && taskMailNew_(f.Owner, byName, f)) mailed++;
      }
    });
  } finally { lock.releaseLock(); }
  appAudit_(me, 'task-saved', list.length + (mailed ? ' · mailed ' + mailed : ''));
  var out = taskList_(emp, q); out.mailed = mailed; return out;
}
function taskDone_(emp, q) {
  var me = codeOf_(emp), sup = !!(APP_CUR_ && APP_CUR_.super), day = taskIso_(q.date) || todayIso_();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var r = taskFind_(q.id); if (!r) throw new Error('المهمة اتمسحت | The task was deleted');
    if (!taskCanTick_(r, me, sup)) throw new Error('مش مسموح | Not allowed');
    var d = taskJson_(r.Done, {}); if (q.done) d[day] = { at: new Date().toISOString(), by: me }; else delete d[day];
    var keys = Object.keys(d).sort(); while (keys.length > 400) delete d[keys.shift()];
    taskWrite_(r.ID, { Done: JSON.stringify(d), UpdatedAt: new Date().toISOString() });
  } finally { lock.releaseLock(); }
  return taskList_(emp, q);
}
function taskDelete_(emp, q) {
  var me = codeOf_(emp), sup = !!(APP_CUR_ && APP_CUR_.super), r = taskFind_(q.id); if (!r) return taskList_(emp, q);
  if (!taskCanEdit_(r, me, sup)) throw new Error('المهمة دي مش إنت اللي عاملها | You did not make this task');
  taskWrite_(r.ID, { Status: 'deleted', UpdatedAt: new Date().toISOString() }); appAudit_(me, 'task-deleted', String(r.Title).slice(0, 80));
  return taskList_(emp, q);
}
function taskPause_(emp, q) {
  var me = codeOf_(emp), sup = !!(APP_CUR_ && APP_CUR_.super), r = taskFind_(q.id); if (!r) throw new Error('المهمة اتمسحت | The task was deleted');
  if (!taskCanEdit_(r, me, sup)) throw new Error('المهمة دي مش إنت اللي عاملها | You did not make this task');
  taskWrite_(r.ID, { Paused: q.paused ? 'Yes' : 'No', UpdatedAt: new Date().toISOString() }); return taskList_(emp, q);
}
/* the daily HR alerts e-mail: one-time tasks whose day passed and are not done */
function taskOverdue_(today) {
  var names = taskNames_();
  return taskRows_().filter(function (r) { return String(r.Paused) !== 'Yes'; }).map(function (r) { return taskObj_(r, names); }).filter(function (t) {
    return (t.rep || {}).type === 'once' && t.start && t.start < today && !(t.done || {})[t.start];
  }).map(function (t) { return { title: t.title, owner: t.ownerName, by: t.byName, date: t.start, days: daysBetween_(t.start, today), label: t.label }; }).sort(function (a, b) { return b.days - a.days; });
}

/* ======================================================================================
   MOBILE CLOCK-IN (portal): office staff punch IN / OUT from their own phone inside the plant area.
   - Who: the employees whose MPUNCH_FIELD (default Category) is one of MPUNCH_VALUES (default White), plus MPUNCH_INCLUDE, minus MPUNCH_EXCLUDE.
   - Where: the nearest site in MPUNCH_SITES ([{id,name,lat,lng,r}]); outside it (or with a weak / no location) the punch is kept
     as "Review" with the employee's reason, for HR to approve or reject in the HR program.
   - The time is the server's, never the phone's. Only from the employee's registered phone (portal fingerprint sign-in) when MPUNCH_DEVICE is on.
   ====================================================================================== */
var SHEET_MPUNCH = 'MobilePunches', MPUNCH_HEADERS = ['PunchID', 'EmpCode', 'EmpName', 'Dept', 'Plant', 'Kind', 'At', 'Date', 'Time', 'Lat', 'Lng', 'Accuracy', 'Site', 'Distance', 'Status', 'Flags', 'Reason', 'DeviceId', 'Selfie', 'DecidedBy', 'DecidedAt', 'DecisionNote', 'ExportedAt'];
var MP_FLAG_TEXT_ = { 'outside': ['برّه نطاق المصنع', 'outside the plant area'], 'low-accuracy': ['دقة الموقع ضعيفة', 'weak location accuracy'], 'no-location': ['الموقع مش متاح', 'no location'], 'no-site': ['مفيش موقع مصنع متسجل', 'no plant site set'] };
function mpCfg_() {
  var sites = jsonSetting_('MPUNCH_SITES', []); if (!Array.isArray(sites)) sites = [];
  sites = sites.filter(function (s) { return s && isFinite(+s.lat) && isFinite(+s.lng) && Math.abs(+s.lat) <= 90 && Math.abs(+s.lng) <= 180 && +s.r > 0; })
    .map(function (s) { return { id: String(s.id || '').slice(0, 20), name: String(s.name || '').slice(0, 60), lat: +s.lat, lng: +s.lng, r: Math.max(20, Math.min(5000, Math.round(+s.r))) }; });
  var acc = parseInt(settingText_('MPUNCH_MAX_ACC'), 10);
  return { on: settingText_('MPUNCH_ON') === 'Yes', sites: sites, field: settingText_('MPUNCH_FIELD') || 'Category', values: splitList_(settingText_('MPUNCH_VALUES') || 'White'),
    include: splitList_(settingText_('MPUNCH_INCLUDE')), exclude: splitList_(settingText_('MPUNCH_EXCLUDE')), device: settingText_('MPUNCH_DEVICE') !== 'No',
    selfie: false /* the selfie option was removed */, maxAcc: isFinite(acc) && acc >= 20 && acc <= 1000 ? acc : 150 };
}
function mpEligible_(emp, cfg) {
  var code = codeOf_(emp); if (cfg.exclude.indexOf(code) >= 0) return false; if (cfg.include.indexOf(code) >= 0) return true;
  var v = textOf_(emp[cfg.field]).toLowerCase(); if (!v) return false;
  return cfg.values.some(function (x) { return String(x).trim().toLowerCase() === v; });
}
function mpDist_(a, b, c, d) { var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2); return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h)))); }
function mpDeviceOk_(emp, deviceId, secret) {
  deviceId = String(deviceId || '').trim(); secret = String(secret || '').trim(); if (!deviceId || !secret) return false;
  var row = safeRead_(SHEET_DEV).filter(function (r) { return String(r.DeviceId).trim() === deviceId; })[0];
  return !!(row && String(row.Active).trim().toLowerCase() === 'yes' && String(row.EmpCode).trim() === codeOf_(emp) && verifyHash_(secret, row.TokenSalt, row.TokenHash));
}
function mpSheet_() { var sh = ensureSheet_(SHEET_MPUNCH, MPUNCH_HEADERS); try { if (sh.getRange(1, 1).getNumberFormat() !== '@') sh.getRange(1, 1, sh.getMaxRows(), MPUNCH_HEADERS.length).setNumberFormat('@'); } catch (e) {} return sh; }
function mpRows_() { return safeRead_(SHEET_MPUNCH).filter(function (r) { return String(r.PunchID || '').trim(); }); }
function mpView_(r) {
  return { id: String(r.PunchID), code: String(r.EmpCode).trim().replace(/\.0+$/, ''), name: String(r.EmpName || ''), dept: String(r.Dept || ''), plant: String(r.Plant || ''), kind: String(r.Kind || ''),
    at: String(r.At || ''), date: taskIso_(r.Date), time: (function (v) { if (v instanceof Date) return Utilities.formatDate(v, TZ_, 'HH:mm:ss'); return String(v || ''); })(r.Time),
    lat: r.Lat === '' ? null : +r.Lat, lng: r.Lng === '' ? null : +r.Lng, acc: r.Accuracy === '' ? null : +r.Accuracy, site: String(r.Site || ''), dist: r.Distance === '' ? null : +r.Distance,
    status: String(r.Status || ''), flags: String(r.Flags || '').split(',').filter(String), reason: String(r.Reason || ''), device: String(r.DeviceId || '').slice(0, 8), selfie: !!String(r.Selfie || ''),
    decidedBy: String(r.DecidedBy || ''), decidedAt: String(r.DecidedAt || ''), note: String(r.DecisionNote || ''), exported: String(r.ExportedAt || '') };
}
function mpToday_(code) { var d = todayIso_(); return mpRows_().filter(function (r) { return String(r.EmpCode).trim() === code && taskIso_(r.Date) === d; }).map(mpView_); }
function mpunchInfo_(emp) {
  var cfg = mpCfg_(), ok = cfg.on && mpEligible_(emp, cfg);
  return { ok: true, on: cfg.on, eligible: ok, device: cfg.device, selfie: cfg.selfie, sites: ok ? cfg.sites.map(function (s) { return { name: s.name, r: s.r }; }) : [], today: ok ? mpToday_(codeOf_(emp)) : [] };
}
function mpSelfieFolder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('MPUNCH_SELFIE_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('Flex PET Mobile Punch Selfies'); p.setProperty('MPUNCH_SELFIE_FOLDER', f.getId()); return f;
}
function mpunchSubmit_(emp, q) {
  var cfg = mpCfg_(), code = codeOf_(emp);
  if (!cfg.on) throw new Error('البصمة من الموبايل مقفولة | Mobile clock-in is turned off');
  if (!mpEligible_(emp, cfg)) throw new Error('البصمة من الموبايل مش متاحة ليك | Mobile clock-in is not available for you');
  if (cfg.device && !mpDeviceOk_(emp, q.deviceId, q.deviceSecret)) throw new Error('NODEV|البصمة من الموبايل بتشتغل من موبايلك المسجّل بس. فعّل «الدخول بالبصمة» من البيانات الشخصية على الموبايل ده الأول | Mobile clock-in works only from your registered phone. Turn on fingerprint sign-in in your personal data on this phone first');
  var kind = q.kind === 'Out' ? 'Out' : q.kind === 'In' ? 'In' : ''; if (!kind) throw new Error('اختار حضور أو انصراف | Choose in or out');
  var c = CacheService.getScriptCache(), rk = 'mpr:' + code + ':' + kind;
  if (c.get(rk)) throw new Error('اتسجلت ' + (kind === 'In' ? 'حضور' : 'انصراف') + ' من أقل من دقيقتين | You punched ' + kind.toLowerCase() + ' less than two minutes ago');
  var lat = q.lat === null || q.lat === undefined || q.lat === '' ? null : +q.lat, lng = q.lng === null || q.lng === undefined || q.lng === '' ? null : +q.lng, acc = q.acc === null || q.acc === undefined || q.acc === '' ? null : Math.round(+q.acc);
  if (lat !== null && (!isFinite(lat) || Math.abs(lat) > 90)) lat = null; if (lng !== null && (!isFinite(lng) || Math.abs(lng) > 180)) lng = null; if (lat === null || lng === null) { lat = null; lng = null; }
  if (acc !== null && (!isFinite(acc) || acc < 0)) acc = null;
  var flags = [], best = null;
  if (lat === null) flags.push('no-location');
  else if (!cfg.sites.length) flags.push('no-site');
  else {
    cfg.sites.forEach(function (s) { var d = mpDist_(lat, lng, s.lat, s.lng); if (!best || d < best.d) best = { s: s, d: d }; });
    if (best.d > best.s.r) flags.push('outside');
    if (acc === null || acc > cfg.maxAcc) flags.push('low-accuracy');
  }
  var status = flags.length ? 'Review' : 'OK', reason = String(q.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  var flagText = flags.map(function (f) { return MP_FLAG_TEXT_[f][0]; }).join('، ') + ' | ' + flags.map(function (f) { return MP_FLAG_TEXT_[f][1]; }).join(', ');
  if (status === 'Review' && reason.length < 3) return { ok: true, needReason: true, flags: flags, flagText: flagText, dist: best ? best.d : null, site: best ? best.s.name : '' };
  var selfieId = '';
  if (cfg.selfie) {
    var b64 = String(q.selfie || '').replace(/^data:image\/jpeg;base64,/, '');
    if (!b64) throw new Error('SELFIE|لازم تصوّر سيلفي مع البصمة | A selfie is needed with the punch');
    if (b64.length > 2000000) throw new Error('الصورة كبيرة | The photo is too large');
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', code + '_' + Utilities.formatDate(new Date(), TZ_, 'yyyyMMdd_HHmmss') + '_' + kind + '.jpg');
    selfieId = mpSelfieFolder_().createFile(blob).getId();
  }
  var now = new Date(), id = 'MP' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    mpSheet_();
    appendObj_(SHEET_MPUNCH, { PunchID: id, EmpCode: code, EmpName: textOf_(emp.NameAr) || textOf_(emp.NameEn), Dept: textOf_(emp.Dept), Plant: plantOfEmp_(emp), Kind: kind, At: now.toISOString(),
      Date: Utilities.formatDate(now, TZ_, 'yyyy-MM-dd'), Time: Utilities.formatDate(now, TZ_, 'HH:mm:ss'), Lat: lat === null ? '' : lat, Lng: lng === null ? '' : lng, Accuracy: acc === null ? '' : acc,
      Site: best ? best.s.name : '', Distance: best ? best.d : '', Status: status, Flags: flags.join(','), Reason: reason, DeviceId: String(q.deviceId || '').slice(0, 20), Selfie: selfieId,
      DecidedBy: '', DecidedAt: '', DecisionNote: '', ExportedAt: '' });
  } finally { lock.releaseLock(); }
  c.put(rk, '1', 120); logEvent_(code, 'mobile-punch', kind + ' ' + status + (best ? ' ' + best.d + 'm' : ''));
  var out = mpunchInfo_(emp); out.saved = { id: id, kind: kind, status: status, time: Utilities.formatDate(now, TZ_, 'HH:mm'), flagText: flags.length ? flagText : '', dist: best ? best.d : null };
  return out;
}
/* ----- HR side (HR program: screen "mpunch"; the super admin, the portal admins, or an account with that screen) ----- */
function mpCan_(emp, write) {
  if (APP_CUR_) { if (APP_CUR_.super) return; var l = (APP_CUR_.perms && APP_CUR_.perms.v || {}).mpunch; if (l === 'w' || (!write && l === 'r')) return; throw new Error('مش مسموح | Not allowed'); }
  requireAdmin_(emp);
}
function mpunchList_(emp, q) {
  mpCan_(emp, false);
  var from = taskIso_(q.from) || isoAddDays_(todayIso_(), -30), to = taskIso_(q.to) || todayIso_(), st = String(q.status || '');
  var all = mpRows_().map(mpView_).filter(function (r) { return r.date >= from && r.date <= to; });
  var byDev = {}, byDay = {}; all.forEach(function (r) { if (r.device) { (byDev[r.device + '|' + r.date] = byDev[r.device + '|' + r.date] || {})[r.code] = 1; } var k = r.code + '|' + r.date; byDay[k] = (byDay[k] || 0) + 1; });
  all.forEach(function (r) { var w = [];
    if (r.device && Object.keys(byDev[r.device + '|' + r.date] || {}).length > 1) w.push('shared-device');
    if (r.dist !== null && r.dist > 5000) w.push('far');
    if (byDay[r.code + '|' + r.date] > 4) w.push('many');
    r.warn = w; });
  var rows = all.filter(function (r) { return !st || (st === 'warn' ? r.warn.length : r.status === st); }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  var cnt = { OK: 0, Review: 0, Approved: 0, Rejected: 0, warn: 0 }; all.forEach(function (r) { cnt[r.status] = (cnt[r.status] || 0) + 1; if (r.warn.length) cnt.warn++; });
  return { ok: true, rows: rows.slice(0, 2000), count: cnt, from: from, to: to, canWrite: (function () { try { mpCan_(emp, true); return true; } catch (e) { return false; } })() };
}
function mpWrite_(ids, fields) {
  var sh = ensureSheet_(SHEET_MPUNCH, MPUNCH_HEADERS), vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); }), iId = head.indexOf('PunchID'), n = 0, want = {};
  ids.forEach(function (x) { want[String(x)] = 1; });
  for (var r = 1; r < vals.length; r++) if (want[String(vals[r][iId])]) { Object.keys(fields).forEach(function (k) { var i = head.indexOf(k); if (i >= 0) sh.getRange(r + 1, i + 1).setValue(fields[k]); }); n++; }
  READ_CACHE_ = READ_CACHE_ ? {} : null; return n;
}
function mpunchDecide_(emp, q) {
  mpCan_(emp, true);
  var ids = (Array.isArray(q.ids) ? q.ids : []).map(String).slice(0, 500), dec = q.decision === 'Approved' ? 'Approved' : q.decision === 'Rejected' ? 'Rejected' : '';
  if (!ids.length || !dec) throw new Error('اختار البصمات والقرار | Choose the punches and the decision');
  var note = String(q.note || '').trim().slice(0, 300); if (dec === 'Rejected' && note.length < 3) throw new Error('اكتب سبب الرفض | Write the reason for rejecting');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { mpWrite_(ids, { Status: dec, DecidedBy: codeOf_(emp), DecidedAt: new Date().toISOString(), DecisionNote: note }); } finally { lock.releaseLock(); }
  logEvent_(codeOf_(emp), 'mobile-punch-' + dec.toLowerCase(), ids.length + '');
  return mpunchList_(emp, q);
}
function mpunchMark_(emp, q) {
  mpCan_(emp, true);
  var ids = (Array.isArray(q.ids) ? q.ids : []).map(String).slice(0, 5000); if (!ids.length) return mpunchList_(emp, q);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { mpWrite_(ids, { ExportedAt: new Date().toISOString() }); } finally { lock.releaseLock(); }
  return mpunchList_(emp, q);
}
function mpunchSelfie_(emp, q) {
  mpCan_(emp, false);
  var r = mpRows_().filter(function (x) { return String(x.PunchID) === String(q.id || ''); })[0]; if (!r || !String(r.Selfie || '')) throw new Error('مفيش صورة | No photo');
  var b = DriveApp.getFileById(String(r.Selfie)).getBlob(); return { ok: true, b64: Utilities.base64Encode(b.getBytes()), mime: b.getContentType() };
}
function mpunchCfgGet_(emp) {
  mpCan_(emp, false); var cfg = mpCfg_();
  return { ok: true, cfg: { on: cfg.on, sites: cfg.sites, field: cfg.field, values: cfg.values, include: cfg.include, exclude: cfg.exclude, device: cfg.device, selfie: cfg.selfie, maxAcc: cfg.maxAcc },
    fields: ['Category', 'Classification', 'Dept', 'Section', 'Position'], eligible: safeRead_(SHEET_EMP).filter(function (e) { return String(e.Active || '').trim().toLowerCase() === 'yes' && mpEligible_(e, cfg); }).length };
}
function mpunchCfgSave_(emp, q) {
  if (APP_CUR_ && !APP_CUR_.super) throw new Error('الإعدادات دي للسوبر أدمن بس | These settings are for the super admin only'); if (!APP_CUR_) requireAdmin_(emp);
  var c = q.cfg || {}, sites = (Array.isArray(c.sites) ? c.sites : []).slice(0, 10).map(function (s, i) {
    var lat = +s.lat, lng = +s.lng, r = Math.round(+s.r);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('إحداثيات غلط في الموقع ' + (i + 1) + ' | Bad coordinates for site ' + (i + 1));
    if (!isFinite(r) || r < 20 || r > 5000) throw new Error('نصف القطر لازم بين 20 و5000 متر | The radius must be 20 to 5000 m');
    return { id: String(s.id || ('S' + (i + 1))).slice(0, 20), name: String(s.name || ('Site ' + (i + 1))).slice(0, 60), lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, r: r };
  });
  var field = ['Category', 'Classification', 'Dept', 'Section', 'Position'].indexOf(c.field) >= 0 ? c.field : 'Category';
  var codes = function (l) { return (Array.isArray(l) ? l : splitList_(l || '')).map(function (x) { return String(x).trim().replace(/\.0+$/, ''); }).filter(function (x) { return /^[A-Za-z0-9_-]{1,20}$/.test(x); }); };
  var acc = parseInt(c.maxAcc, 10); if (!isFinite(acc) || acc < 20 || acc > 1000) acc = 150;
  if (c.on && !sites.length) throw new Error('ضيف موقع المصنع الأول | Add the plant site first');
  writeSettings_(codeOf_(emp), { MPUNCH_ON: c.on ? 'Yes' : 'No', MPUNCH_SITES: JSON.stringify(sites), MPUNCH_FIELD: field,
    MPUNCH_VALUES: (Array.isArray(c.values) ? c.values : splitList_(c.values || '')).map(function (x) { return String(x).trim().slice(0, 40); }).filter(String).join(', ') || 'White',
    MPUNCH_INCLUDE: codes(c.include).join(', '), MPUNCH_EXCLUDE: codes(c.exclude).join(', '), MPUNCH_DEVICE: c.device === false ? 'No' : 'Yes', MPUNCH_SELFIE: 'No', MPUNCH_MAX_ACC: String(acc) });
  try { CacheService.getScriptCache().remove(SETTINGS_CACHE_KEY_); } catch (e) {} SETTINGS_ = null;
  return mpunchCfgGet_(emp);
}

function route_(b) {
  if (b.token && b.action !== 'login' && b.action !== 'logout' && b.action !== 'ping') {
    var _by = impBy_(b.token);
    if (_by) {
      if (IMP_BLOCKED_[b.action]) throw new Error('مش متاح وانت داخل بحساب موظف تاني | Not available while you are signed in as someone else');
      if (IMP_LOGGED_.test(String(b.action))) { try { logEvent_(String(CacheService.getScriptCache().get('sess:' + b.token)).split('|')[0], 'imp-action', b.action + ' by ' + _by); } catch (e) { /* ignore */ } }
    }
  }
  switch (b.action) {
    case 'impersonate': return impersonate_(authed_(b.token), b.request || {});
    case 'appLogin': return appLogin_(b.request || {});
    case 'appSetPassword': return appSetPassword_(b.request || {});
    case 'appMe': return appMe_(authed_(b.token));
    case 'appLogout': return appLogout_(authed_(b.token), b.request || {});
    case 'appChangePassword': return appChangePassword_(authed_(b.token), b.request || {});
    case 'appUsersList': return appUsersList_(authed_(b.token));
    case 'appUserCreate': return appUserCreate_(authed_(b.token), b.request || {});
    case 'appUserSet': return appUserSet_(authed_(b.token), b.request || {});
    case 'appUserTemp': return appUserTemp_(authed_(b.token), b.request || {});
    case 'appUserRevoke': return appUserRevoke_(authed_(b.token), b.request || {});
    case 'appUserDelete': return appUserDelete_(authed_(b.token), b.request || {});
    case 'appTemplateSave': return appTemplateSave_(authed_(b.token), b.request || {});
    case 'appAuditList': return appAuditList_(authed_(b.token));
    case 'taskList': return taskList_(taskTok_(b.token), b.request || {});
    case 'pushCfg': return pushCfg_(taskTok_(b.token));
    case 'pushReg': return pushReg_(taskTok_(b.token), b.request || {});
    case 'pushUnreg': return pushUnreg_(taskTok_(b.token), b.request || {});
    case 'pushTest': return pushTest_(taskTok_(b.token));
    case 'pushAct': return pushAct_(b.request || {});
    case 'mpunchInfo': return mpunchInfo_(authed_(b.token));
    case 'mpunchSubmit': return mpunchSubmit_(authed_(b.token), b.request || {});
    case 'mpunchList': return mpunchList_(authed_(b.token), b.request || {});
    case 'mpunchDecide': return mpunchDecide_(authed_(b.token), b.request || {});
    case 'mpunchMark': return mpunchMark_(authed_(b.token), b.request || {});
    case 'mpunchSelfie': return mpunchSelfie_(authed_(b.token), b.request || {});
    case 'mpunchCfgGet': return mpunchCfgGet_(authed_(b.token));
    case 'mpunchCfgSave': return mpunchCfgSave_(authed_(b.token), b.request || {});
    case 'taskSave': return taskSave_(taskTok_(b.token), b.request || {});
    case 'taskDone': return taskDone_(taskTok_(b.token), b.request || {});
    case 'taskDelete': return taskDelete_(taskTok_(b.token), b.request || {});
    case 'taskPause': return taskPause_(taskTok_(b.token), b.request || {});
    case 'login': return login_(b.empCode, b.secret, b.client, b.pair);
    case 'adminPair': return adminPair_(authed_(b.token));
    case 'adminTrust': return adminTrustList_(authed_(b.token));
    case 'adminTrustRemove': return adminTrustRemove_(authed_(b.token), b.request || {});
    case 'fsList': return fsList_(authed_(b.token), b.request || {});
    case 'pageMe': return pageMe_(authed_(b.token));
    case 'pageRolesList': return pageRolesList_(authed_(b.token));
    case 'pageRoleSet': return pageRoleSet_(authed_(b.token), b.request || {});
    case 'pageRoleRemove': return pageRoleRemove_(authed_(b.token), b.request || {});
    case 'alertsGet': return alertsGet_(authed_(b.token));
    case 'alertsSave': return alertsSave_(authed_(b.token), b.request || {});
    case 'alertsRun': return alertsRun_(authed_(b.token), b.request || {});
    case 'fsStat': return fsStat_(authed_(b.token), b.request || {});
    case 'fsGet': return fsGet_(authed_(b.token), b.request || {});
    case 'fsPhotoList': return fsPhotoList_(authed_(b.token), b.request || {});
    case 'fsPhotoGet': return fsPhotoGet_(authed_(b.token), b.request || {});
    case 'fsPutBegin': return fsPutBegin_(authed_(b.token), b.request || {});
    case 'fsPutChunk': return fsPutChunk_(authed_(b.token), b.request || {});
    case 'fsMkdir': return fsMkdir_(authed_(b.token), b.request || {});
    case 'fsDelete': return fsDelete_(authed_(b.token), b.request || {});
    case 'setPin': return setPin_(b.setupToken, b.pin);
    case 'deviceLogin': return deviceLogin_(b.deviceId, b.secret);
    case 'enrollDevice': return enrollDevice_(authed_(b.token), b.label);
    case 'devices': return listDevices_(authed_(b.token));
    case 'removeDevice': return removeDevice_(authed_(b.token), b.deviceId);
    case 'logout': CacheService.getScriptCache().remove('sess:' + String(b.token || '')); return { ok: true };
    case 'me': return b.target ? staffMe_(authed_(b.token), b.target) : me_(authed_(b.token), b.token);
    case 'staff': return staff_(authed_(b.token));
    case 'salary': return salary_(authed_(b.token));
    case 'requests': return requests_(authed_(b.token));
    case 'submit': return submit_(authed_(b.token), b.request || {});
    case 'photoSet': return photoSet_(authed_(b.token), b.file || {});
    case 'photoDelete': return photoDelete_(authed_(b.token));
    case 'photo': return photo_(b.target ? viewTarget_(authed_(b.token), b.target, false) : authed_(b.token));
    case 'org': return org_(b.target ? viewTarget_(authed_(b.token), b.target, false) : authed_(b.token));
    case 'attendance': return attendance_(b.target ? viewTarget_(authed_(b.token), b.target, false) : authed_(b.token));
    case 'performance': return performance_(b.target ? viewTarget_(authed_(b.token), b.target, false) : authed_(b.token));
    case 'staffLeave': return staffLeave_(authed_(b.token), b.target);
    case 'experience': return experience_(b.target ? viewTarget_(authed_(b.token), b.target, false) : authed_(b.token));
    case 'hrInbox': return hrInbox_(authed_(b.token));
    case 'settingsGet': return settingsGet_(authed_(b.token));
    case 'settingsSave': return settingsSave_(authed_(b.token), b.request || {});
    case 'leaveTypesSave': return leaveTypesSave_(authed_(b.token), b.request || {});
    case 'accountsList': return accountsList_(authed_(b.token));
    case 'accountAction': return accountAction_(authed_(b.token), b.request || {});
    case 'annList': return annList_(authed_(b.token));
    case 'annPost': return annPost_(authed_(b.token), b.request || {});
    case 'annToggle': return annToggle_(authed_(b.token), b.request || {});
    case 'backupNow': return backupNow_(authed_(b.token));
    case 'archiveNow': return archiveNow_(authed_(b.token));
    case 'backupList': return backupList_(authed_(b.token));
    case 'backupAuto': return backupAuto_(authed_(b.token), b.request || {});
    case 'exportAll': return exportAll_(authed_(b.token));
    case 'auditLog': return auditLog_(authed_(b.token), b.request || {});
    case 'emailTest': return emailTest_(authed_(b.token), b.request || {});
    case 'delegMine': return delegMine_(authed_(b.token));
    case 'delegSave': return delegSave_(authed_(b.token), b.request || {});
    case 'delegCancel': return delegCancel_(authed_(b.token), b.request || {});
    case 'delegAdmin': return delegAdmin_(authed_(b.token));
    case 'wfPreview': return wfPreview_(authed_(b.token), b.request || {});
    case 'actionAttach': return actionAttach_(authed_(b.token), b.reqId, b.file || {});
    case 'portalReport': return portalReport_(authed_(b.token), b.request || {});
    case 'expApplied': return expApplied_(authed_(b.token), b.reqId);
    case 'rosterInit': return rosterInit_(authed_(b.token), b.request || {});
    case 'rosterSubmit': return rosterSubmit_(authed_(b.token), b.request || {});
    case 'rosterWithdraw': return rosterWithdraw_(authed_(b.token), b.request || {});
    case 'rosterList': return rosterList_(authed_(b.token), b.request || {});
    case 'rosterGet': return rosterGet_(authed_(b.token), b.request || {});
    case 'rosterDecide': return rosterDecide_(authed_(b.token), b.request || {});
    case 'rosterEffective': return rosterEffective_(authed_(b.token), b.request || {});
    case 'profApplied': return profApplied_(authed_(b.token), b.reqId);
    case 'hrDecide': return hrDecide_(authed_(b.token), b.source, b.reqId, b.decision, b.note);
    case 'approversList': return approversList_(authed_(b.token));
    case 'syncSheet': return syncSheet_(authed_(b.token), b.request || {});
    case 'approversSave': return approversSave_(authed_(b.token), b.request || {});
    case 'notes': return notes_(authed_(b.token));
    case 'surveysMine': return surveysMine_(authed_(b.token));
    case 'surveySubmit': return surveySubmit_(authed_(b.token), b.request || {});
    case 'svList': return svList_(authed_(b.token));
    case 'svSave': return svSave_(authed_(b.token), b.request || {});
    case 'svToggle': return svToggle_(authed_(b.token), b.request || {});
    case 'svResults': return svResults_(authed_(b.token), b.request || {});
    case 'greetPending': return greetPending_(authed_(b.token));
    case 'greetSeen': return greetSeen_(authed_(b.token), b.id);
    case 'greetImage': return greetImage_(authed_(b.token), b);
    case 'grList': return grList_(authed_(b.token));
    case 'grSave': return grSave_(authed_(b.token), b.request || {});
    case 'grToggle': return grToggle_(authed_(b.token), b.request || {});
    case 'grUpload': return grUpload_(authed_(b.token), b.file || {});
    case 'assets': return assetsMine_(b.target ? viewTarget_(authed_(b.token), b.target, false) : authed_(b.token));
    case 'assetAck': return assetAck_(authed_(b.token), b.id);
    case 'asList': return asList_(authed_(b.token));
    case 'asSave': return asSave_(authed_(b.token), b.request || {});
    case 'asReturn': return asReturn_(authed_(b.token), b.request || {});
    case 'asDelete': return asDelete_(authed_(b.token), b.request || {});
    case 'asImport': return asImport_(authed_(b.token), b.request || {});
    case 'notesRead': return notesRead_(authed_(b.token), b.ids);
    case 'announce': return announce_(authed_(b.token), b.request || {});
    case 'feedbackSubmit': return feedbackSubmit_(authed_(b.token), b.request || {});
    case 'feedbackMine': return feedbackMine_(authed_(b.token));
    case 'feedbackTrack': return feedbackTrack_(authed_(b.token), b.ids);
    case 'mgrOptions': return mgrOptions_(authed_(b.token));
    case 'mgrSubmit': return mgrSubmit_(authed_(b.token), b.request || {});
    case 'mgrMine': return mgrMine_(authed_(b.token));
    case 'mgrInbox': return mgrInbox_(authed_(b.token));
    case 'mgrDecide': return mgrDecide_(authed_(b.token), b.reqId, b.decision, b.note);
    case 'types': authed_(b.token); return { ok: true, types: leaveTypes_() };
    case 'leaveDays': return leaveDays_(authed_(b.token), b.request || {});
    case 'team': return team_(authed_(b.token));
    case 'decide': return decide_(authed_(b.token), b.reqId, b.decision, b.note);
    case 'reqAttach': return reqAttach_(authed_(b.token), b.reqId, b.file || {});
    case 'reqThread': return reqThread_(authed_(b.token), b.request || {});
    case 'myDocs': return myDocs_(authed_(b.token));
    case 'myDocGet': return myDocGet_(authed_(b.token), b.request || {});
    case 'calendar': return calendar_(authed_(b.token), b.request || {});
    case 'reqComment': return reqComment_(authed_(b.token), b.request || {});
    case 'reqFile': return reqFile_(authed_(b.token), b.source || 'Requests', b.reqId, b.fileId);
    case 'missingDays': return missingDays_(authed_(b.token), b.exclude);
    case 'reqEdit': return reqEdit_(authed_(b.token), b.source, b.reqId, b.request || {});
    case 'reqWithdraw': return reqWithdraw_(authed_(b.token), b.source, b.reqId, b.reason);
    case 'withdrawDecide': return withdrawDecide_(authed_(b.token), b.source, b.reqId, b.decision, b.note);
    default: return { ok: false, error: 'طلب غير معروف | Unknown request' };
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- login, PIN and sessions ---------- */

function login_(empCode, secret, client, pair) {
  var code = String(empCode || '').trim();
  secret = String(secret || '').trim();
  client = /^[A-Za-z0-9_-]{8,64}$/.test(String(client || '')) ? String(client) : '';
  if (!code || !secret) throw new Error(GENERIC_LOGIN_ERROR);
  /* S2: an admin signs in with the PIN only from a browser he approved before (or with a one-time pairing code made on one).
     Tries from other browsers are refused before the PIN is checked: they cannot guess the admin PIN and cannot lock the admin out. */
  var adminTrustNew = false;
  if (adminCodes_().indexOf(code) >= 0) {
    var tl = adminTrustGet_(code);
    if (tl.length && !(client && adminTrusted_(code, client))) {
      var pc = String(pair || '').trim().toUpperCase();
      if (!pc || !client) throw new Error('PAIR|الجهاز ده مش معتمد لدخول الأدمن. اعمل كود ربط من جهاز معتمد (إعدادات البوابة > الاتصال > أجهزة دخول الأدمن) واكتبه هنا | This browser is not approved for the admin sign-in. Make a pairing code on an approved device (Portal settings > Connection > Admin sign-in devices) and enter it here');
      var pcache = CacheService.getScriptCache(), want = pcache.get('apair:' + code), pf = num_(pcache.get('apairf:' + code));
      if (!want || pf >= 5 || pc !== want) {
        pcache.put('apairf:' + code, String(pf + 1), 600);
        if (pf + 1 >= 5) pcache.remove('apair:' + code);
        if (logBudget_('apf')) logEvent_(code, 'admin-pair-failed', client.slice(0, 8));
        throw new Error('PAIR|كود الربط غلط أو انتهى. اعمل كود جديد من جهاز معتمد | The pairing code is wrong or expired. Make a new one on an approved device');
      }
      adminTrustNew = true;
    } else if (!tl.length && client) adminTrustNew = true;   // the very first admin sign-in after this update approves that browser
  }
  if (client && num_(CacheService.getScriptCache().get('cfail:' + code + ':' + client)) >= MAX_FAILS) {
    throw new Error('محاولات كتير غلط من الجهاز ده، حاول بعد ' + LOCK_MINUTES + ' دقيقة | Too many wrong tries from this device, try again in ' + LOCK_MINUTES + ' minutes');
  }
  var emp = findEmp_(code);
  if (!emp) { if (logBudget_('lu')) logEvent_(code.slice(0, 20), 'login-unknown', ''); throw new Error(GENERIC_LOGIN_ERROR); }
  if (isLocked_(emp)) {
    if (logBudget_('ll:' + code)) logEvent_(code, 'login-locked', '');
    throw new Error('الحساب مقفول مؤقتاً، حاول بعد شوية | Account temporarily locked, try again later');
  }

  if (!String(emp.PinHash || '').trim()) {
    // first time (or after an HR reset): the secret is the temporary code from HR
    /* S3: a temporary code works for CODE_VALID_DAYS days from when it was issued (codes issued before this update: from their first use) */
    var issuedMs = dateMs_(emp.CodeIssuedAt);
    if (!issuedMs) { try { ensureCols_(SHEET_EMP, ['CodeIssuedAt']); updateEmp_(code, { CodeIssuedAt: new Date().toISOString() }); } catch (e) { /* ignore */ } }
    else if (Date.now() - issuedMs > CODE_VALID_DAYS * 86400000) throw new Error('الكود المؤقت انتهت صلاحيته (' + CODE_VALID_DAYS + ' أيام). اطلب كود جديد من HR | The temporary code has expired (' + CODE_VALID_DAYS + ' days). Ask HR for a new code');
    if (!verifyPin_(secret, emp.CodeSalt, emp.CodeHash)) return failLogin_(emp, client);
    var setupToken = Utilities.getUuid();
    CacheService.getScriptCache().put('setup:' + setupToken, code, SETUP_SECONDS);
    logEvent_(code, 'code-verified', '');
    return { ok: true, needsPin: true, setupToken: setupToken };
  }

  if (!verifyPin_(secret, emp.PinSalt, emp.PinHash)) return failLogin_(emp, client);
  var fix = {};
  if (num_(emp.FailedAttempts) || String(emp.LockedUntil || '').trim()) { fix.FailedAttempts = 0; fix.LockedUntil = ''; }
  if (String(emp.PinHash).indexOf('v2$') !== 0) fix.PinHash = pinHash_(emp.PinSalt, secret);   // upgrade an old PIN hash
  if (Object.keys(fix).length) updateEmp_(code, fix);
  if (client) CacheService.getScriptCache().remove('cfail:' + code + ':' + client);
  CacheService.getScriptCache().removeAll(['afail:' + code, 'lockn:' + code]);
  if (adminTrustNew && client) { adminTrustAdd_(code, client); CacheService.getScriptCache().removeAll(['apair:' + code, 'apairf:' + code]); logEvent_(code, 'admin-device-approved', client.slice(0, 8)); }
  return startSession_(emp, 'login');
}

function setPin_(setupToken, pin) {
  var cache = CacheService.getScriptCache();
  var code = cache.get('setup:' + String(setupToken || ''));
  if (!code) throw new Error('انتهت خطوة التفعيل، ادخل الكود المؤقت من جديد | Activation step expired, enter the temporary code again');
  pin = String(pin || '').trim();
  if (!/^\d{6,8}$/.test(pin)) throw new Error('الـ PIN لازم يكون من 6 إلى 8 أرقام | The PIN must be 6 to 8 digits');
  if (/^(\d)\1+$/.test(pin) || pin === '123456' || pin === '12345678') throw new Error('اختار PIN أصعب من كده | Choose a stronger PIN');
  var emp = findEmp_(code);
  if (!emp) throw new Error(GENERIC_LOGIN_ERROR);
  var strong = adminCodes_().indexOf(code) >= 0; try { if (!strong) strong = !!approverScope_(emp).approver; } catch (e) { /* ignore */ }
  if (strong && pin.length < 8) throw new Error('حسابك له صلاحيات اعتماد، فالـ PIN لازم يكون 8 أرقام | Your account can approve requests, so the PIN must be 8 digits');
  var salt = Utilities.getUuid();
  updateEmp_(code, {
    PinSalt: salt,
    PinHash: pinHash_(salt, pin),
    CodeSalt: '',
    CodeHash: '',
    FailedAttempts: 0,
    LockedUntil: '',
    ResetPin: ''
  });
  cache.remove('setup:' + String(setupToken));
  try { if (dateMs_(emp.CodeIssuedAt)) updateEmp_(code, { CodeIssuedAt: '' }); } catch (e) { /* ignore */ }
  issuedForget_(code);
  logEvent_(code, 'pin-set', '');
  return startSession_(findEmp_(code), 'pin-set');
}

/* ---------- fingerprint sign-in: a secret that belongs to one phone ----------
 * The phone checks the fingerprint (WebAuthn) and then sends its device secret. The secret is long and random,
 * stored here only as a salted hash, and HR can cut a device any time (Devices tab, Active = No).
 * Resetting an employee's PIN also cuts all of that employee's devices. */

function devicesSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_DEV);
  if (!sh) { sh = ss.insertSheet(SHEET_DEV); sh.appendRow(DEV_HEADERS); }
  return sh;
}

function newSecret_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function enrollDevice_(emp, label) {
  var code = String(emp.EmpCode).trim();
  devicesSheet_();
  var mine = safeRead_(SHEET_DEV).filter(function (r) {
    return String(r.EmpCode).trim() === code && String(r.Active).trim().toLowerCase() === 'yes';
  });
  /* the same browser enrolling again (same label) replaces its old entry; at the limit, the device used least recently is turned off */
  var lab = String(label || '').slice(0, 60).trim();
  if (lab) mine.filter(function (r) { return textOf_(r.Label) === lab; }).forEach(function (r) { updateDevice_(String(r.DeviceId).trim(), { Active: 'No' }); logEvent_(code, 'device-replaced', String(r.DeviceId).trim().slice(0, 8)); });
  mine = mine.filter(function (r) { return !lab || textOf_(r.Label) !== lab; });
  if (mine.length >= MAX_DEVICES_PER_EMP) {
    mine.sort(function (x, y) { return (dateMs_(x.LastUsed) || dateMs_(x.CreatedAt) || 0) - (dateMs_(y.LastUsed) || dateMs_(y.CreatedAt) || 0); });
    mine.slice(0, mine.length - MAX_DEVICES_PER_EMP + 1).forEach(function (r) { updateDevice_(String(r.DeviceId).trim(), { Active: 'No' }); logEvent_(code, 'device-retired', String(r.DeviceId).trim().slice(0, 8)); });
  }
  var deviceId = 'D' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  var secret = newSecret_();
  var salt = Utilities.getUuid();
  appendObj_(SHEET_DEV, {
    EmpCode: code, DeviceId: deviceId, TokenSalt: salt, TokenHash: hashValue_(salt, secret),
    Label: String(label || '').slice(0, 60), CreatedAt: new Date().toISOString(), LastUsed: '', Active: 'Yes'
  });
  logEvent_(code, 'device-enrolled', deviceId);
  return { ok: true, deviceId: deviceId, secret: secret };
}

function deviceLogin_(deviceId, secret) {
  deviceId = String(deviceId || '').trim();
  secret = String(secret || '').trim();
  var bad = 'الجهاز غير مفعّل، سجّل دخول بالـ PIN | This device is not active, sign in with your PIN';
  if (!deviceId || !secret) throw new Error(bad);
  var cache = CacheService.getScriptCache();
  var fails = num_(cache.get('dfail:' + deviceId));
  if (fails >= MAX_FAILS) throw new Error('الحساب مقفول مؤقتاً، حاول بعد شوية | Account temporarily locked, try again later');
  var row = safeRead_(SHEET_DEV).filter(function (r) { return String(r.DeviceId).trim() === deviceId; })[0];
  var ok = row && String(row.Active).trim().toLowerCase() === 'yes' && verifyHash_(secret, row.TokenSalt, row.TokenHash);
  var emp = ok ? findEmp_(row.EmpCode) : null;
  // the employee must still have a PIN: a reset by HR (PinHash cleared) cuts every device
  if (!emp || !String(emp.PinHash || '').trim()) {
    cache.put('dfail:' + deviceId, String(fails + 1), LOCK_MINUTES * 60);
    if (logBudget_('df')) logEvent_(row ? String(row.EmpCode).trim() : '', 'device-failed', deviceId.slice(0, 8));
    throw new Error(bad);
  }
  // M1: a fingerprint device unused for DEVICE_IDLE_DAYS stops working (sign in with the PIN and add it again)
  var lastUse = dateMs_(row.LastUsed) || dateMs_(row.CreatedAt);
  if (lastUse && Date.now() - lastUse > DEVICE_IDLE_DAYS * 86400000) {
    updateDevice_(deviceId, { Active: 'No' });
    logEvent_(String(row.EmpCode).trim(), 'device-expired', deviceId.slice(0, 8));
    throw new Error('الجهاز ده ما اتستخدمش من ' + DEVICE_IDLE_DAYS + ' يوم، سجّل دخول بالـ PIN وفعّل البصمة تاني | This device was not used for ' + DEVICE_IDLE_DAYS + ' days, sign in with your PIN and turn the fingerprint on again');
  }
  // an account lock (wrong PINs) does not stop the fingerprint: the device secret cannot be guessed
  cache.remove('dfail:' + deviceId);
  deferWrite_('dev', { id: deviceId, changes: { LastUsed: new Date().toISOString() } });
  return startSession_(emp, 'device');
}

function listDevices_(emp) {
  var code = String(emp.EmpCode).trim();
  var rows = safeRead_(SHEET_DEV).filter(function (r) {
    return String(r.EmpCode).trim() === code && String(r.Active).trim().toLowerCase() === 'yes';
  }).map(function (r) {
    return { DeviceId: String(r.DeviceId).trim(), Label: textOf_(r.Label), CreatedAt: safeIso_(r.CreatedAt), LastUsed: safeIso_(r.LastUsed) };
  });
  return { ok: true, devices: rows, max: MAX_DEVICES_PER_EMP };
}

function removeDevice_(emp, deviceId) {
  var code = String(emp.EmpCode).trim();
  deviceId = String(deviceId || '').trim();
  var row = safeRead_(SHEET_DEV).filter(function (r) { return String(r.DeviceId).trim() === deviceId && String(r.EmpCode).trim() === code; })[0];
  if (!row) throw new Error('الجهاز غير موجود | Device not found');
  updateDevice_(deviceId, { Active: 'No' });
  logEvent_(code, 'device-removed', deviceId);
  return { ok: true };
}

/** Cuts every device of an employee (used when HR resets the PIN). */
function revokeDevices_(code) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DEV);
  if (!sh) return;
  var vals = sh.getDataRange().getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var cEmp = headers.indexOf('EmpCode'), cAct = headers.indexOf('Active');
  if (cEmp < 0 || cAct < 0) return;
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][cEmp]).trim() === String(code).trim() && String(vals[r][cAct]).trim().toLowerCase() === 'yes') sh.getRange(r + 1, cAct + 1).setValue('No');
  }
}

function updateDevice_(deviceId, changes) {
  var sh = sheetOrThrow_(SHEET_DEV);
  var vals = sh.getDataRange().getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var cId = headers.indexOf('DeviceId');
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][cId]).trim() !== String(deviceId).trim()) continue;
    Object.keys(changes).forEach(function (k) {
      var c = headers.indexOf(k);
      if (c >= 0) sh.getRange(r + 1, c + 1).setValue(cs_(changes[k]));
    });
    return;
  }
}

function startSession_(emp, why) {
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('sess:' + token, String(emp.EmpCode).trim() + '|' + Date.now(), SESSION_SECONDS);
  deferWrite_('log', { ts: new Date().toISOString(), code: String(emp.EmpCode).trim(), action: 'session-start', detail: why });
  return { ok: true, v: CODE_VERSION, token: token, profile: profileOf_(emp), leave: leaveStats_(emp), manager: managerInfo_(emp), cfg: portalCfg_(), page: pageRoleBrief_(emp) };
}

function failLogin_(emp, client) {
  var code = String(emp.EmpCode).trim();
  if (client) {   // this browser waits after 5 wrong tries; the account itself only after 20 from all browsers
    var c = CacheService.getScriptCache(), k = 'cfail:' + code + ':' + client;
    c.put(k, String(num_(c.get(k)) + 1), LOCK_MINUTES * 60);
  }
  /* S1/S4: the count lives in the cache (no sheet write per wrong PIN, so nobody can flood the sheets);
     every new lock within 6 hours is longer: 15 minutes, then 1 hour, then 24 hours */
  var cc = CacheService.getScriptCache(), fails = num_(cc.get('afail:' + code)) + 1;
  failAlert_();
  if (fails >= (client ? MAX_FAILS_ACCOUNT : MAX_FAILS)) {
    var lv = num_(cc.get('lockn:' + code)), mins = LOCK_STEPS_MIN[Math.min(lv, LOCK_STEPS_MIN.length - 1)];
    cc.put('lockn:' + code, String(lv + 1), 21600); cc.remove('afail:' + code);
    updateEmp_(code, { FailedAttempts: 0, LockedUntil: new Date(Date.now() + mins * 60000).toISOString() });
    logEvent_(code, 'locked', 'too many failed attempts, ' + mins + ' minutes');
  } else {
    cc.put('afail:' + code, String(fails), 21600);
    if (logBudget_('lf')) logEvent_(code, 'login-failed', 'attempt ' + fails);
  }
  throw new Error(GENERIC_LOGIN_ERROR);
}
var LOCK_STEPS_MIN = [15, 60, 1440];
var CODE_VALID_DAYS = 7;
var FAIL_ALERT_PER_HOUR = 40;   // wrong PINs from everyone in one hour before the owner gets an e-mail (at most one an hour)
/** S1: one e-mail to the script owner when wrong PINs pile up (someone may be guessing PINs) */
function failAlert_() {
  try {
    var c = CacheService.getScriptCache(), h = Math.floor(Date.now() / 3600000), k = 'gfail:' + h, n = num_(c.get(k)) + 1;
    c.put(k, String(n), 7200);
    if (n !== FAIL_ALERT_PER_HOUR || c.get('galert:' + h)) return;
    c.put('galert:' + h, '1', 7200);
    var to = Session.getEffectiveUser().getEmail(); if (!to) return;
    MailApp.sendEmail({ to: to, name: 'Flex PET HR Portal', subject: 'تنبيه أمان: محاولات دخول غلط كتير في البوابة | Security alert: many wrong sign-ins',
      body: 'في آخر ساعة حصل ' + n + ' محاولة دخول بـ PIN غلط على بوابة الموظفين. ممكن حد بيحاول يخمّن الـ PIN. راجع إعدادات البوابة > السجل (المحاولات الفاشلة والقفل).\n\n' +
            n + ' wrong PIN sign-ins happened in the last hour on the employee portal. Someone may be guessing PINs. Check Portal settings > Audit log (Failed attempts & locks).' });
  } catch (e) { /* ignore */ }
}
/** S3: removes the plain-text temporary codes of an employee from the Issued sheet once the PIN is set */
function issuedForget_(code) {
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ISSUED); if (!sh) return;
    var vals = sh.getDataRange().getValues();
    for (var r = vals.length - 1; r >= 1; r--) if (String(vals[r][0]).trim() === String(code).trim()) sh.deleteRow(r + 1);
  } catch (e) { /* ignore */ }
}
/* S2: browsers approved for the admin sign-in (kept as hashes in the Script properties) */
function adminTrustGet_(code) { try { var v = JSON.parse(PropertiesService.getScriptProperties().getProperty('ADMIN_TRUST_' + code) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function adminTrustPut_(code, list) { PropertiesService.getScriptProperties().setProperty('ADMIN_TRUST_' + code, JSON.stringify(list.slice(-10))); }
function adminTrusted_(code, client) { var h = hashValue_('admin-trust', client); return adminTrustGet_(code).some(function (x) { return x.h === h; }); }
function adminTrustAdd_(code, client) {
  var h = hashValue_('admin-trust', client), l = adminTrustGet_(code).filter(function (x) { return x.h !== h; });
  l.push({ h: h, id: client.slice(0, 6), at: new Date().toISOString() }); adminTrustPut_(code, l);
}
function adminPair_(emp) {
  requireAdmin_(emp);
  var code = codeOf_(emp), p = Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
  CacheService.getScriptCache().put('apair:' + code, p, 600); CacheService.getScriptCache().remove('apairf:' + code);
  logEvent_(code, 'admin-pair-code', '');
  return { ok: true, code: p, minutes: 10 };
}
function adminTrustList_(emp) {
  requireAdmin_(emp);
  return { ok: true, rows: adminTrustGet_(codeOf_(emp)).map(function (x) { return { h: x.h, id: x.id, at: x.at }; }) };
}
function adminTrustRemove_(emp, q) {
  requireAdmin_(emp);
  var code = codeOf_(emp), h = String(q.h || ''), l = adminTrustGet_(code).filter(function (x) { return x.h !== h; });
  if (!l.length) throw new Error('لازم يفضل جهاز معتمد واحد على الأقل | At least one approved device must stay');
  adminTrustPut_(code, l); logEvent_(code, 'admin-device-removed', h.slice(0, 8));
  return adminTrustList_(emp);
}

var IMP_MAX_HOURS = 1;        // an 'enter as' session by HR ends after one hour in all
var SESSION_MAX_HOURS = 12;   // a session is extended by every request (30 minutes of inactivity end it), up to 12 hours in all
function authed_(token) {
  if (/^A\./.test(String(token || ''))) return appAuthed_(String(token));
  var cache = CacheService.getScriptCache(), key = 'sess:' + String(token || ''), val = cache.get(key);
  if (!val) throw new Error('انتهت الجلسة، سجّل دخول تاني | Session expired, please sign in again');
  var parts = String(val).split('|'), code = parts[0], born = Number(parts[1]) || Date.now(), by = parts[2] || '';
  if (Date.now() - born > (by ? IMP_MAX_HOURS : SESSION_MAX_HOURS) * 3600000) { cache.remove(key); throw new Error('انتهت الجلسة، سجّل دخول تاني | Session expired, please sign in again'); }
  cache.put(key, code + '|' + born + (by ? '|' + by : ''), SESSION_SECONDS);
  var emp = findEmp_(code);
  if (!emp) throw new Error('انتهت الجلسة، سجّل دخول تاني | Session expired, please sign in again');
  return emp;
}

function isLocked_(emp) {
  var t = dateMs_(emp.LockedUntil);
  return t > Date.now();
}

/* ---------- data actions (always for the logged-in employee only) ---------- */

function me_(emp, token) {
  var _by = token ? impBy_(token) : '';
  if (_by) { var _a = findEmp_(_by); return { ok: true, v: CODE_VERSION, profile: profileOf_(emp), leave: leaveStats_(emp), manager: managerInfo_(emp), cfg: portalCfg_(), imp: { by: _by, byName: _a ? (textOf_(_a.NameAr) || textOf_(_a.NameEn) || _by) : _by } }; }
  return { ok: true, v: CODE_VERSION, profile: profileOf_(emp), leave: leaveStats_(emp), manager: managerInfo_(emp), cfg: portalCfg_() };
}

function profileOf_(emp) {
  return {
    EmpCode: String(emp.EmpCode),
    NameAr: emp.NameAr || '',
    NameEn: emp.NameEn || '',
    Dept: emp.Dept || '',
    Position: emp.Position || '',
    Manager: emp.Manager || '',
    HireDate: safeIso_(emp.HireDate),
    Phone: textOf_(emp.Phone),
    Gender: textOf_(emp.Gender),
    Classification: textOf_(emp.Classification),
    Category: textOf_(emp.Category),
    Section: textOf_(emp.Section),
    Unit: textOf_(emp.Unit),
    JobGrade: textOf_(emp.JobGrade),
    JobCode: textOf_(emp.JobCode),
    ContractType: textOf_(emp.ContractType),
    ContractStart: safeIso_(emp.ContractStart),
    ContractEnd: safeIso_(emp.ContractEnd),
    ProbationEnd: safeIso_(emp.ProbationEnd),
    NationalIdMask: maskId_(emp.NationalID),
    IdKind: textOf_(emp.NationalID) && !birthOf_(emp.NationalID) ? 'passport' : 'national',
    BirthDate: birthOf_(emp.NationalID) || safeIso_(emp.BirthDate),
    Age: ageOf_(birthOf_(emp.NationalID) || safeIso_(emp.BirthDate)),
    Address: firstOf_(emp, ['Address', 'العنوان']),
    SocialInsuranceNo: firstOf_(emp, ['SocialInsuranceNo', 'SocialInsuranceNumber', 'SocialInsurance', 'InsuranceNo', 'الرقم التأميني']),
    PlantID: textOf_(emp.PlantID),
    ServiceEnd: safeIso_(emp.ServiceEnd),
    ServiceEndReason: textOf_(emp.ServiceEndReason),
    PositionAr: textOf_(emp.PositionAr),
    DeptAr: textOf_(emp.DeptAr),
    QualificationAr: textOf_(emp.QualificationAr),
    SectionAr: textOf_(emp.SectionAr),
    UnitAr: textOf_(emp.UnitAr),
    ManagerAr: textOf_(emp.ManagerAr),
    Nationality: textOf_(emp.Nationality),
    NationalityAr: textOf_(emp.NationalityAr),
    UniversityAr: textOf_(emp.UniversityAr), SpecializationAr: textOf_(emp.SpecializationAr),
    Insured: textOf_(emp.Insured),
    ScheduleType: textOf_(emp.ScheduleType),
    Qualification: textOf_(emp.Qualification),
    University: textOf_(emp.University),
    Specialization: textOf_(emp.Specialization),
    GraduationYear: textOf_(emp.GraduationYear),
    Email: profCurrent_(emp, 'Email'), MaritalStatus: profCurrent_(emp, 'MaritalStatus'),
    EmergencyName: profCurrent_(emp, 'EmergencyName'), EmergencyRelation: profCurrent_(emp, 'EmergencyRelation'), EmergencyPhone: profCurrent_(emp, 'EmergencyPhone'),
    OverallGrade: textOf_(emp.OverallGrade),
    Status: statusOf_(emp),
    HasPhoto: !!String(emp.PhotoUrl || '').trim() || !!photoFolderId_()
  };
}

/** First non-empty value among several possible column names (tolerates renamed headers). */
/** Date of birth (YYYY-MM-DD) read from a 14-digit Egyptian national ID, or '' when the number is not valid. */
function birthOf_(v) {
  var id = String(v == null ? '' : v).replace(/\.0+$/, '').replace(/\s/g, '');
  if (!/^[23]\d{13}$/.test(id)) return '';
  var y = (id.charAt(0) === '2' ? 1900 : 2000) + Number(id.slice(1, 3)), m = Number(id.slice(3, 5)), d = Number(id.slice(5, 7));
  var dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}

function ageOf_(iso) {
  if (!iso) return '';
  var b = new Date(iso + 'T00:00:00Z'), n = new Date();
  var age = n.getUTCFullYear() - b.getUTCFullYear();
  if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) age--;
  return age >= 0 && age < 120 ? age : '';
}

/** Previous jobs of the employee (sheet WorkExperience), newest first. */
function experience_(emp) {
  var code = String(emp.EmpCode).trim();
  var rows = safeRead_(SHEET_WX).filter(function (r) { return String(r.EmpCode).trim().replace(/\.0+$/, '') === code; }).map(function (r) {
    return { Employer: textOf_(r.Employer), Position: textOf_(r.Position), From: safeIso_(r.From), To: safeIso_(r.To), Notes: textOf_(r.Notes) };
  }).filter(function (r) { return r.Employer || r.Position; });
  rows.sort(function (a, b) { return a.From < b.From ? 1 : -1; });
  // the employee's own experience requests still waiting for HR, or approved and not in the Workforce data yet
  var since = new Date(Date.now() - 90 * 86400000).toISOString(), norm = function (x) { return String(x || '').trim().toLowerCase(); };
  var pending = safeRead_(SHEET_REQ).filter(function (r) { return String(r.EmpCode).trim() === code && String(r.Type) === 'Experience'; }).map(function (r) {
    var sg = stageOf_(r), x = expView_(r);
    if (sg === 'approved') {
      if (String(r.SubmittedAt || '') < since) return null;
      var there = rows.some(function (w) { return norm(w.Employer) === norm(x.Employer) && w.From === safeIso_(r.From) && norm(w.Position) === norm(x.Position) && w.To === safeIso_(r.To); });
      if (there) return null;
    } else if (sg !== 'hr' && sg !== 'manager') return null;
    return { ReqID: String(r.ReqID), Stage: sg, SubType: textOf_(r.SubType), Employer: x.Employer, Position: x.Position, From: safeIso_(r.From), To: safeIso_(r.To),
             Notes: textOf_(r.Reason), Old: x.Old, Files: attList_(r).length, CanEdit: untouched_(r) };
  }).filter(Boolean);
  return { ok: true, rows: rows, pending: pending };
}
/** Experience fields of a request row (empty for other types). */
function expView_(r) {
  if (String(r.Type) !== 'Experience') return null;
  var old = null; try { old = r.ExpOld ? JSON.parse(String(r.ExpOld)) : null; } catch (e) { old = null; }
  return { Employer: textOf_(r.ExpEmployer), Position: textOf_(r.ExpPosition), Old: old, Applied: textOf_(r.ExpApplied) };
}
/** HR app: marks an approved experience request as added to the Workforce file. */
function expApplied_(emp, reqId) {
  var sc = approverScope_(emp);
  if (!sc.approver) throw new Error('غير مصرح | Not authorized');
  var hit = hrItems_().filter(function (r) { return r.Source === 'Requests' && r.ReqID === String(reqId || ''); })[0];
  if (!hit || hit.Type !== 'Experience' || !scopeAllows_(sc, hit.Type, hit.Dept, hit.Cls)) throw new Error('الطلب غير موجود | Request not found');
  if (hit.Stage !== 'approved') throw new Error('الطلب لسه ما اتعتمدش | The request is not approved yet');
  ensureCols_(SHEET_REQ, EXP_COLS_);
  var stamp = new Date().toISOString() + ' ' + codeOf_(emp);
  updateRowIn_(SHEET_REQ, hit.ReqID, { ExpApplied: stamp });
  logEvent_(codeOf_(emp), 'exp-applied', hit.ReqID + ' for ' + hit.EmpCode);
  return { ok: true, applied: stamp };
}

function firstOf_(row, names) {
  for (var i = 0; i < names.length; i++) {
    var v = textOf_(row[names[i]]);
    if (v) return v;
  }
  return '';
}

function textOf_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return safeIso_(v);
  return String(v).trim();
}

/** The full national ID never leaves the server: only the last 4 digits are shown. */
function maskId_(v) {
  var raw = textOf_(v).replace(/\.0+$/, '').replace(/\s/g, ''), d = raw.replace(/\D/g, '');
  if (/^[23]\d{13}$/.test(raw)) return '\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ' + d.slice(-4);
  return raw.length >= 4 ? '\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ' + raw.slice(-4).toUpperCase() : '';   // passport number (letters + digits)
}

/** Probation while ProbationEnd is still in the future, otherwise on staff. */
function statusOf_(emp) {
  var pe = safeIso_(emp.ProbationEnd);
  var today = Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd');
  return (pe && pe >= today) ? 'Probation' : 'Active';
}

/* ---------- photo (read privately from Drive, only for the logged-in employee) ---------- */

function driveId_(v) {
  var m = String(v).match(/\/d\/([A-Za-z0-9_-]{20,})/) || String(v).match(/[?&]id=([A-Za-z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{25,}$/.test(String(v).trim()) ? String(v).trim() : '';
}

function photo_(emp) {
  var code0 = String(emp.EmpCode).trim();
  if (photoRemoved_(code0)) return { ok: true, photo: '' };
  /* a photo the employee uploaded in the portal (or HR put in the photo folder) wins over the PhotoUrl link */
  try { var own = photoFolderId_() && /^[A-Za-z0-9_-]+$/.test(code0) ? photoFileOf_(code0) : null; if (own) { var ob = photoBlob_(own); if (ob) return { ok: true, photo: ob }; } } catch (e) { /* fall back to the link */ }
  var v = String(emp.PhotoUrl || '').trim();
  if (!v) return photoFromFolder_(emp);
  var id = driveId_(v);
  if (!id) return { ok: true, photo: '', url: /^https:\/\//i.test(v) ? v : '' };
  try {
    var out = photoBlob_(DriveApp.getFileById(id));
    if (out) return { ok: true, photo: out };
  } catch (err) {
    logEvent_(String(emp.EmpCode).trim(), 'photo-error', 'could not read photo link');
  }
  return photoFromFolder_(emp);   // a broken link falls back to the photo folder
}

var PHOTO_MAX_BYTES = 1500000;
/** A data: URL for a Drive image; a large photo (or HEIC) is sent as Drive's small preview instead. */
function photoBlob_(file) {
  var type = String(file.getMimeType() || '').toLowerCase();
  if (type.indexOf('image/') !== 0) return '';
  var blob = null;
  if (/^image\/(jpeg|png|webp|gif)$/.test(type) && file.getSize() <= PHOTO_MAX_BYTES) blob = file.getBlob();
  if (!blob) blob = file.getThumbnail();
  if (!blob) return '';
  var bytes = blob.getBytes();
  if (!bytes.length || bytes.length > PHOTO_MAX_BYTES) return '';
  var ct = String(blob.getContentType() || 'image/jpeg');
  if (ct.indexOf('image/') !== 0) ct = 'image/jpeg';
  return 'data:' + ct + ';base64,' + Utilities.base64Encode(bytes);
}

/** The photo folder (and the folders inside it, 2 levels): any image whose name starts with the employee code,
 *  e.g. 31276.jpg, 31276.JPEG, 31276.png, "31276 - Mohamed.jpg" (31276 does not match 312760.jpg). */
function photoFileOf_(code) {
  var cache = CacheService.getScriptCache(), key = 'photoid_' + code, hit = cache.get(key);
  if (hit) { try { var f0 = DriveApp.getFileById(hit); if (!f0.isTrashed()) return f0; } catch (e) { /* search again */ } }
  var re = new RegExp('^' + code + '(?![0-9])'), found = null;
  (function walk(folder, depth) {
    if (found) return;
    var it = folder.searchFiles('title contains "' + code + '" and trashed = false');
    var best = null;
    while (it.hasNext()) {
      var f = it.next();
      if (!re.test(String(f.getName()).trim()) || String(f.getMimeType()).indexOf('image/') !== 0) continue;
      if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f;   // the newest photo wins
    }
    if (best) { found = best; return; }
    if (depth >= 2) return;
    var subs = folder.getFolders();
    while (subs.hasNext() && !found) { var sf = subs.next(); if (/^old$/i.test(String(sf.getName()).trim())) continue; walk(sf, depth + 1); }
  })(DriveApp.getFolderById(photoFolderId_()), 0);
  if (found) cache.put(key, found.getId(), 21600);
  return found;
}

function photoFromFolder_(emp) {
  if (!photoFolderId_()) return { ok: true, photo: '' };
  var code = String(emp.EmpCode).trim();
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return { ok: true, photo: '' };
  try {
    var f = photoFileOf_(code);
    return { ok: true, photo: f ? photoBlob_(f) : '' };
  } catch (err) {
    logEvent_(code, 'photo-error', 'could not read photo folder: ' + String(err && err.message || err).slice(0, 120));
    return { ok: true, photo: '' };
  }
}

/* ---------- organization, attendance and performance (read-only, own data) ---------- */

function safeRead_(name) {
  try { return readSheet_(name); } catch (err) { return []; }   // optional tabs may not exist
}

/** Organisation chart of the employee's own department only: names, positions and who reports to whom. */
function org_(emp) {
  var code = String(emp.EmpCode).trim();
  var dept = textOf_(emp.Dept), sec = textOf_(emp.Section);
  var all = readSheet_(SHEET_EMP).filter(function (r) {
    return String(r.Active || '').trim().toLowerCase() === 'yes';
  });
  var mates = dept ? all.filter(function (r) { return textOf_(r.Dept) === dept; }) : all.filter(function (r) { return String(r.EmpCode).trim() === code; });
  var others = mates.filter(function (r) { return String(r.EmpCode).trim() !== code; });
  var secMates = (dept && sec) ? others.filter(function (r) { return textOf_(r.Section) === sec; }) : [];
  var reports = all.filter(function (r) { return String(r.ManagerCode || '').trim() === code; }).map(function (r) {
    return { EmpCode: String(r.EmpCode).trim(), NameEn: textOf_(r.NameEn), NameAr: textOf_(r.NameAr), Position: textOf_(r.Position) };
  });
  var members = mates.map(function (r) {
    return {
      EmpCode: String(r.EmpCode).trim(),
      NameEn: textOf_(r.NameEn), NameAr: textOf_(r.NameAr),
      Position: textOf_(r.Position), PositionAr: textOf_(r.PositionAr),
      Section: textOf_(r.Section), SectionAr: textOf_(r.SectionAr),
      Unit: textOf_(r.Unit), UnitAr: textOf_(r.UnitAr),
      ManagerCode: String(r.ManagerCode || '').trim()
    };
  });
  var mp = manpowerOf_(dept, mates);
  return { ok: true, dept: dept, deptAr: textOf_(emp.DeptAr), me: code, members: members,
           colleagues: others.length, sectionColleagues: sec ? secMates.length : null, directReports: reports,
           manpower: mp.stats, vacancies: mp.vacancies };
}

/** Rows of the Manpower sheet that belong to the plant managers work with (MANPOWER_PLANT). */
function manpowerRows_() {
  return safeRead_(SHEET_MANPOWER).filter(function (r) {
    var p = textOf_(r.Plant).toLowerCase();   // the corporate departments (Plant CORPORATE, formerly CENTRAL) serve every plant, so they are always shown
    return !MANPOWER_PLANT || !('Plant' in r) || p === MANPOWER_PLANT.toLowerCase() || p === 'corporate' || p === 'central';
  });
}

/** Manpower plan of one department (sheet 'Manpower', exported from the HR app): totals, per-section figures and the vacant positions. */
function manpowerOf_(dept, mates) {
  var rows = dept ? manpowerRows_().filter(function (r) { return textOf_(r.Dept).toLowerCase() === dept.toLowerCase(); }) : [];
  if (!rows.length) return { stats: null, vacancies: [] };
  var tot = { approved: 0, current: 0, vacant: 0 }, secs = {}, order = [], vacancies = [];
  rows.forEach(function (r) {
    var ap = num_(r.Approved), cu = num_(r.Current), vc = Math.max(0, num_(r.Vacancies));
    tot.approved += ap; tot.current += cu; tot.vacant += vc;
    var key = textOf_(r.Section);
    if (!secs[key]) { secs[key] = { Section: key, SectionAr: textOf_(r.SectionAr), Approved: 0, Current: 0, Vacant: 0 }; order.push(key); }
    secs[key].Approved += ap; secs[key].Current += cu; secs[key].Vacant += vc;
    if (!secs[key].SectionAr) secs[key].SectionAr = textOf_(r.SectionAr);
    // parent of a vacant position: whoever manages an employee with the same position in this department
    var pos = textOf_(r.Position).toLowerCase(), parent = '';
    mates.forEach(function (m) {
      if (!parent && textOf_(m.Position).toLowerCase() === pos && String(m.ManagerCode || '').trim()) {
        var mc = String(m.ManagerCode).trim();
        if (mates.some(function (x) { return String(x.EmpCode).trim() === mc; })) parent = mc;
      }
    });
    for (var i = 0; i < vc && vacancies.length < 200; i++) {
      vacancies.push({ Position: textOf_(r.Position), PositionAr: textOf_(r.PositionAr), Section: key, SectionAr: textOf_(r.SectionAr),
                       Unit: textOf_(r.Unit), UnitAr: textOf_(r.UnitAr), Grade: textOf_(r.Grade), ParentCode: parent });
    }
  });
  var sections = order.map(function (k) { return secs[k]; }).filter(function (x) { return x.Section; });
  return { stats: { Approved: tot.approved, Current: tot.current, Vacant: tot.vacant, Completion: tot.approved ? Math.round(tot.current / tot.approved * 100) : null, Sections: sections },
           vacancies: vacancies };
}

function attendance_(emp) {
  var code = String(emp.EmpCode).trim();
  var abs = safeRead_(SHEET_ABS).filter(function (r) { return String(r.EmpCode).trim() === code; }).map(function (r) {
    return { Month: isoMonth_(r.Month), Days: num_(r.Days) };
  }).sort(function (a, b) { return a.Month < b.Month ? -1 : 1; });
  var total = abs.reduce(function (t, r) { return t + r.Days; }, 0);
  var leaves = safeRead_(SHEET_LEAVES).filter(function (r) { return String(r.EmpCode).trim() === code; }).map(function (r) {
    return { Type: textOf_(r.Type), From: safeIso_(r.From), To: safeIso_(r.To), Days: num_(r.Days) };
  }).sort(function (a, b) { return a.From < b.From ? 1 : -1; });
  var monthly = safeRead_(SHEET_MATT).filter(function (r) { return String(r.EmpCode).trim() === code; }).map(function (r) {
    var o = { Month: isoMonth_(r.Month) || isoMonth_(r.PeriodTo), PeriodFrom: safeIso_(r.PeriodFrom), PeriodTo: safeIso_(r.PeriodTo),
              Days: textOf_(r.Days).split(',').map(function (x) { return x.trim(); }) };
    MATT_TOTALS_.forEach(function (f) { o[f] = num_(r[f]); });
    return o;
  }).sort(function (a, b) { return a.PeriodTo < b.PeriodTo ? 1 : -1; });
  var daily = dailyOf_(code);
  return { ok: true, v: CODE_VERSION, absences: abs, totalAbsent: total, leaves: leaves, monthly: monthly, daily: daily, roster: rosterMine_(emp), shifts: rosShifts_() };
}

/* ---------- daily attendance index ----------
   DailyAttendance grows by about 6,000 rows a month and reading it whole for one employee gets slow. After every push of
   DailyAttendance the first attendance request builds DailyIndex (one row per employee: EmpCode | Json of the last 400 days),
   and every request after it reads only the employee's own row. */
var SHEET_DIDX = 'DailyIndex', DAILY_KEEP_ = 400, DIDX_MAX_CHARS_ = 48000;
function dailyRow_(r) {
  return { Day: safeIso_(r.Day), Shift: textOf_(r.Shift), In: timeOf_(r.FirstIn), Out: timeOf_(r.LastOut),
           Hours: r.Hours === '' || r.Hours === null || r.Hours === undefined ? null : num_(r.Hours),
           Late: r.LateMin === '' || r.LateMin === null || r.LateMin === undefined ? null : num_(r.LateMin),
           Early: r.EarlyMin === '' || r.EarlyMin === null || r.EarlyMin === undefined ? null : num_(r.EarlyMin), Status: textOf_(r.Status) };
}
function dailyFromSheet_(code) {
  return safeRead_(SHEET_DAILY).filter(function (r) { return String(r.EmpCode).trim() === code; }).map(dailyRow_)
    .filter(function (r) { return r.Day; }).sort(function (a, b) { return a.Day < b.Day ? 1 : -1; }).slice(0, DAILY_KEEP_);
}
function buildDailyIndex_() {
  var by = {};
  safeRead_(SHEET_DAILY).forEach(function (r) {
    var c = String(r.EmpCode).trim().replace(/\.0+$/, ''); if (!c) return;
    var o = dailyRow_(r); if (!o.Day) return;
    (by[c] = by[c] || []).push(o);
  });
  var rows = [['EmpCode', 'Json']];
  Object.keys(by).forEach(function (c) {
    var list = by[c].sort(function (a, b) { return a.Day < b.Day ? 1 : -1; }).slice(0, DAILY_KEEP_), json = JSON.stringify(list);
    while (json.length > DIDX_MAX_CHARS_ && list.length > 1) { list = list.slice(0, Math.floor(list.length * 0.9)); json = JSON.stringify(list); }   // a cell holds 50,000 characters
    rows.push([c, json]);
  });
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(SHEET_DIDX) || ss.insertSheet(SHEET_DIDX);
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  try { sh.hideSheet(); } catch (e) {}
}
function dailyOf_(code) {
  try {
    var props = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.getActiveSpreadsheet();
    var dirty = props.getProperty('DAILY_DIRTY'), idx = ss.getSheetByName(SHEET_DIDX);
    if (!ss.getSheetByName(SHEET_DAILY)) return [];
    if (dirty || !idx) {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) return dailyFromSheet_(code);   // another request is building it
      try {
        var mark = props.getProperty('DAILY_DIRTY');
        if (mark || !ss.getSheetByName(SHEET_DIDX)) {
          buildDailyIndex_();
          if (props.getProperty('DAILY_DIRTY') === mark) props.deleteProperty('DAILY_DIRTY');   // a push during the build keeps it dirty
        }
      } finally { lock.releaseLock(); }
      idx = ss.getSheetByName(SHEET_DIDX);
    }
    var hit = idx.getRange(1, 1, Math.max(1, idx.getLastRow()), 1).createTextFinder(code).matchEntireCell(true).findNext();
    if (!hit) return [];
    return JSON.parse(String(idx.getRange(hit.getRow(), 2).getValue() || '[]'));
  } catch (e) {
    return dailyFromSheet_(code);
  }
}

var MATT_TOTALS_ = ['Attended', 'Absent', 'Rest', 'Holiday', 'Annual', 'Casual', 'Sick', 'OtherPaid', 'UnpaidLeave', 'Mission', 'LateDays', 'EarlyDays', 'MissingPunch', 'UnpaidDays', 'OTHours'];

var PERF_FIELDS_ = ['GoalCheck', 'KPIs', 'KRAs', 'FinalScore', 'Rating', 'Outcome', 'ApprovalStatus', 'TrainingNeedsKPI', 'CompetencyGaps', 'TrainingAll', 'TrainingOpen'];

function performance_(emp) {
  var code = String(emp.EmpCode).trim();
  var hit = safeRead_(SHEET_PERF).filter(function (r) { return String(r.EmpCode).trim() === code; })[0];
  if (!hit) return { ok: true, row: null };
  var row = {};
  PERF_FIELDS_.forEach(function (f) { row[f] = textOf_(hit[f]); });
  return { ok: true, row: row };
}

var PAY_FIELDS_ = ['DaysWorked', 'SalaryMonth', 'Conveyance', 'HRA', 'Uniform', 'Meal', 'Overtime', 'OtherAdditions', 'TargetNet',
  'Gross', 'EmpSI', 'IncomeTax', 'SSC', 'NetSalary', 'Medical', 'OtherDeductions', 'SalaryPayable', 'AdvanceMonth', 'AdvanceSick',
  'ProfitDeduction', 'NetAdvance', 'TotalPaid', 'InsuredWage', 'EmployerSI', 'BasicSalary', 'Allowances', 'Deductions'];

/** Payslip rows of the employee (newest month first). Full = the sheet has the complete payslip columns. */
function salary_(emp) {
  var code = String(emp.EmpCode).trim();
  var rows = readSheet_(SHEET_PAY).filter(function (r) {
    return String(r.EmpCode).trim() === code;
  }).map(function (r) {
    var o = { Month: isoMonth_(r.Month), PaymentMode: textOf_(r.PaymentMode), Full: r.TotalPaid !== undefined && r.SalaryPayable !== undefined };
    PAY_FIELDS_.forEach(function (f) { o[f] = num_(r[f]); });
    return o;
  });
  rows.sort(function (a, b) { return a.Month < b.Month ? 1 : (a.Month > b.Month ? -1 : 0); });
  logEvent_(code, 'view-salary', '');
  return { ok: true, rows: rows };
}

function requests_(emp) {
  var code = String(emp.EmpCode).trim();
  var rows = readSheet_(SHEET_REQ).filter(function (r) {
    return String(r.EmpCode).trim() === code;
  }).map(function (r) {
    var o = {
      ReqID: String(r.ReqID),
      SubmittedAt: String(r.SubmittedAt || ''),
      Type: r.Type || '',
      SubType: r.SubType || '',
      From: safeIso_(r.From),
      To: safeIso_(r.To),
      Hours: num_(r.Hours),
      Days: num_(r.Days),
      Reason: r.Reason || '',
      Status: r.Status || 'Pending',
      Note: r.Note || '',
      ManagerStatus: r.ManagerStatus || 'NA',
      ManagerNote: r.ManagerNote || '',
      Stage: stageOf_(r),
      PunchIn: timeOf_(r.PunchIn), PunchOut: timeOf_(r.PunchOut),
      Steps: stepsView_(r, namesMap_()),
      Exp: expView_(r), Prof: profView_(r)
    };
    return wdFields_(r, o);
  });
  rows.sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; });
  return { ok: true, rows: rows };
}

function prepareReq_(emp, q) {
  var code = String(emp.EmpCode).trim();
  var type = String(q.type || '');
  if (type !== 'Leave' && type !== 'Permission' && type !== 'Mission' && type !== 'Letter' && type !== 'MissingPunch' && type !== 'Experience' && type !== 'Profile') throw new Error('نوع الطلب غير صحيح | Invalid request type');
  typeOnOrThrow_(type);
  var types = leaveTypes_();

  var reason = String(q.reason || '').trim();
  if (reason.length > 300) throw new Error('السبب طويل، اختصره | The reason is too long, shorten it');
  // the reason is required for permissions, missions, letters and for casual / sick / unpaid leave (checked below for leave)
  if (type !== 'Leave' && type !== 'Experience' && type !== 'Profile' && reason.length < 3) throw new Error('اكتب سبب الطلب | Write the reason');

  var row = {
    ReqID: 'R' + Date.now() + '-' + Utilities.getUuid().slice(0, 4),
    SubmittedAt: new Date().toISOString(),
    EmpCode: code,
    Type: type,
    SubType: '',
    From: '',
    To: '',
    Hours: '',
    Days: '',
    Reason: reason,
    Status: 'Pending',
    Note: '',
    ManagerCode: '',
    ManagerStatus: 'NA',
    ManagerNote: ''
  };

  if (type === 'Letter') {
    // HR letters go straight to HR (no manager step)
    var lsub = String(q.subType || '');
    if (LETTER_TYPES.indexOf(lsub) < 0) throw new Error('نوع الخطاب غير صحيح | Invalid letter type');
    var addressee = String(q.to || '').trim();
    if (addressee.length > 100) throw new Error('اسم الجهة طويل | The addressee is too long');
    if (countPending_(emp) >= MAX_PENDING_PER_EMP) throw new Error('عندك طلبات معلقة كتير، استنى ردّ HR | You have too many pending requests, wait for HR');
    row.SubType = lsub;
    if (addressee) row.Reason = '[' + addressee + '] ' + reason;
    return { row: row, mgr: null };
  }

  if (type === 'Profile') {
    // personal data change: goes to HR; the Workforce-file fields are written by the HR app, the portal-only ones on applying
    var given = q.changes && typeof q.changes === 'object' ? q.changes : {}, list = [];
    Object.keys(PROF_FIELDS_).forEach(function (f) {
      if (given[f] === undefined || given[f] === null) return;
      var nu = profClean_(f, given[f]), old = profCurrent_(emp, f);
      if (nu !== old) list.push({ f: f, old: old, nu: nu });
    });
    if (!list.length) throw new Error('مفيش أي تغيير عن بياناتك الحالية | Nothing differs from your current data');
    if (safeRead_(SHEET_REQ).some(function (r) { return String(r.EmpCode).trim() === code && String(r.Type) === 'Profile' && String(r.ReqID) !== SKIP_REQ_ID && ['hr', 'manager'].indexOf(stageOf_(r)) >= 0; }))
      throw new Error('عندك طلب تعديل بيانات لسه تحت المراجعة، عدّله بدل ما تقدّم جديد | You already have a data change under review; edit it instead of sending a new one');
    if (countPending_(emp) >= MAX_PENDING_PER_EMP) throw new Error('عندك طلبات معلقة كتير، استنى ردّ HR | You have too many pending requests, wait for HR');
    row.SubType = 'Edit'; row.ProfChanges = JSON.stringify(list);
    return { row: row, mgr: null };
  }

  if (type === 'Experience') {
    // previous experience (add / edit): goes to HR, who adds it to the Workforce file from the HR app after approving
    var esub = String(q.subType || '') === 'Edit' ? 'Edit' : 'Add';
    var employer = String(q.employer || '').trim(), position = String(q.position || '').trim();
    if (employer.length < 2) throw new Error('اكتب اسم جهة العمل | Write the employer name');
    if (position.length < 2) throw new Error('اكتب الوظيفة | Write the position');
    if (employer.length > 100 || position.length > 100) throw new Error('الاسم طويل، اختصره | The name is too long, shorten it');
    var ef = isoDate_(q.from), et = isoDate_(q.to), hire = safeIso_(emp.HireDate);
    if (et < ef) throw new Error('تاريخ النهاية قبل تاريخ البداية | End date is before start date');
    if (et > todayIso_()) throw new Error('تاريخ النهاية لسه مجاش | The end date is in the future');
    if (hire && ef >= hire) throw new Error('الخبرة السابقة لازم تبدأ قبل تاريخ التعيين | Previous experience must start before the hire date');
    if (esub === 'Edit') {
      var o = q.old || {}, oe = String(o.Employer || '').trim(), of = String(o.From || '').slice(0, 10);
      var cur = experience_(emp).rows.filter(function (x) { return x.Employer === oe && x.From === of; })[0];
      if (!cur) throw new Error('الخبرة اللي بتعدّلها مش موجودة، حدّث الصفحة | The experience you are editing is not there; refresh the page');
      row.ExpOld = JSON.stringify({ Employer: cur.Employer, Position: cur.Position, From: cur.From, To: cur.To, Notes: cur.Notes });
    }
    if (countPending_(emp) >= MAX_PENDING_PER_EMP) throw new Error('عندك طلبات معلقة كتير، استنى ردّ HR | You have too many pending requests, wait for HR');
    row.SubType = esub; row.From = ef; row.To = et; row.ExpEmployer = employer; row.ExpPosition = position;
    return { row: row, mgr: null };
  }

  var mgr = managerOf_(emp);
  if (mgr) {
    requireCols_(SHEET_REQ, ['ManagerCode', 'ManagerStatus', 'ManagerNote']);
    row.ManagerCode = String(mgr.EmpCode).trim();
    row.ManagerStatus = 'Pending';
  }

  if (countPending_(emp) >= MAX_PENDING_PER_EMP) throw new Error('عندك طلبات معلقة كتير، استنى ردّ HR | You have too many pending requests, wait for HR');

  if (type === 'MissingPunch') {
    var mday = isoDate_(q.from);
    var info = missingDays_(emp, SKIP_REQ_ID);
    var dd = info.days.filter(function (x) { return x.Day === mday; })[0];
    if (!dd) throw new Error('اليوم ده مش من أيام البصمة الناقصة المسموح بيها | This day is not one of the allowed missing-punch days');
    if (info.used >= MP_PER_PERIOD && periodKey_(mday) === periodKey_(todayIso_())) throw new Error('الحد الأقصى ' + MP_PER_PERIOD + ' طلبات بصمة مفقودة في فترة الرواتب | At most ' + MP_PER_PERIOD + ' missing-punch requests per payroll period');
    if (periodUsedMp_(emp, periodKey_(mday)) >= MP_PER_PERIOD) throw new Error('الحد الأقصى ' + MP_PER_PERIOD + ' طلبات بصمة مفقودة في فترة الرواتب | At most ' + MP_PER_PERIOD + ' missing-punch requests per payroll period');
    var pin = dd.In ? dd.In : hhmm_(q.punchIn), pout = dd.Out ? dd.Out : hhmm_(q.punchOut);
    row.SubType = dd.Missing; row.From = mday; row.To = mday; row.PunchIn = pin; row.PunchOut = pout;
    return { row: row, mgr: mgr };
  }

  var sub = String(q.subType || '');
  var def = types.filter(function (t) { return t.Type === sub && t.Kind === type; })[0];
  if (!def) throw new Error('نوع ' + (type === 'Permission' ? 'الإذن' : type === 'Mission' ? 'المأمورية' : 'الإجازة') + ' غير صحيح | Invalid ' + (type === 'Permission' ? 'permission' : type === 'Mission' ? 'mission' : 'leave') + ' type');
  row.SubType = sub;

  if (type === 'Leave' || type === 'Mission') {
    var from = isoDate_(q.from);
    var to = isoDate_(q.to);
    if (to < from) throw new Error('تاريخ النهاية قبل تاريخ البداية | End date is before start date');
    var days = daysBetween_(from, to) + 1;
    var rule0 = type === 'Leave' ? leaveRule_(def) : '';
    if (rule0 !== 'maternity' && days > MAX_LEAVE_DAYS) throw new Error('الحد الأقصى ' + MAX_LEAVE_DAYS + ' يوم في الطلب | Maximum ' + MAX_LEAVE_DAYS + ' days per request');
    var rule = type === 'Leave' ? leaveRule_(def) : '', today = todayIso_();
    if (type === 'Leave') {
      // rest days and official holidays inside the leave are not counted (limits and balances use the counted days)
      var cnt = leaveDayCount_(emp, from, to, rule);
      if (cnt.days < 1) throw new Error('الفترة كلها أيام راحة أو إجازات رسمية | The whole period is rest days or official holidays');
      days = cnt.days;
    }
    if (rule === 'hajj' && leaveCountEver_(emp, 'hajj') >= 1) throw new Error('إجازة الحج مرة واحدة طول مدة الخدمة | Hajj leave is once during the whole service');
    if (rule === 'maternity' && leaveCountEver_(emp, 'maternity') >= MATERNITY_TIMES) throw new Error('إجازة الوضع بحد أقصى ' + MATERNITY_TIMES + ' مرات طول مدة الخدمة | Maternity leave is at most ' + MATERNITY_TIMES + ' times during the whole service');
    if (type === 'Leave' && /^(casual|sick|unpaid)$/.test(rule) && reason.length < 3) throw new Error('اكتب سبب الإجازة | Write the reason for the leave');
    if (from < today) {
      if (rule === 'sick') { if (daysBetween_(from, today) > SICK_BACK_DAYS) throw new Error('الإجازة المرضية تتقدّم بحد أقصى ' + SICK_BACK_DAYS + ' أيام بعد بدايتها | Sick leave can start at most ' + SICK_BACK_DAYS + ' days before today'); }
      else if (rule === 'unpaid') {
        // unpaid leave may be requested for past days of the CURRENT payroll period only (26th -> 25th); anything outside it is refused
        var upk = periodKey_(today), ups = periodStart_(upk), upe = periodEnd_(upk);
        if (from < ups || to > upe) throw new Error('الإجازة بدون مرتب بتاريخ فات مسموحة داخل فترة الرواتب الحالية بس (' + ups + ' إلى ' + upe + ') | Unpaid leave with a past date is allowed only inside the current payroll period (' + ups + ' to ' + upe + ')');
      }
      else if (rule !== 'casual' && rule !== 'unpaid') throw new Error('مينفعش تقدّم الطلب ده بتاريخ فات، العارضة بس (والمرضية لحد ' + SICK_BACK_DAYS + ' أيام) | This request cannot start in the past; only casual leave (and sick leave up to ' + SICK_BACK_DAYS + ' days) can');
    }
    if (LEAVE_MAX_[rule] && days > LEAVE_MAX_[rule]) throw new Error((def.NameAr || sub) + ' بحد أقصى ' + LEAVE_MAX_[rule] + ' يوم في الطلب | ' + sub + ' is at most ' + LEAVE_MAX_[rule] + ' day(s) per request');
    if (rule === 'maternity') {
      var mEnd = new Date(from + 'T00:00:00Z'); mEnd.setUTCMonth(mEnd.getUTCMonth() + MATERNITY_MONTHS); mEnd.setUTCDate(mEnd.getUTCDate() - 1);
      if (to > mEnd.toISOString().slice(0, 10)) throw new Error('إجازة الوضع بحد أقصى ' + MATERNITY_MONTHS + ' شهور | Maternity leave is at most ' + MATERNITY_MONTHS + ' months');
    }
    if (rule === 'bereavement') {
      var deg = String(q.degree || '');
      if (!BEREAVE_DAYS_[deg]) throw new Error('اختار درجة القرابة | Choose the degree of kinship');
      if (days > BEREAVE_DAYS_[deg]) throw new Error('إجازة ' + BEREAVE_AR_[deg] + ' بحد أقصى ' + BEREAVE_DAYS_[deg] + (BEREAVE_DAYS_[deg] === 1 ? ' يوم' : ' أيام') + ' | Bereavement (' + (deg === '1' ? 'first' : 'second') + ' degree) is at most ' + BEREAVE_DAYS_[deg] + ' day(s)');
      row.Reason = '[' + BEREAVE_AR_[deg] + '] ' + reason;
    }
    if (rule === 'annual' && days > ANNUAL_MAX_PER_REQ) throw new Error('الإجازة الاعتيادية بحد أقصى ' + ANNUAL_MAX_PER_REQ + ' أيام في الطلب | Annual leave is at most ' + ANNUAL_MAX_PER_REQ + ' days per request');
    if (rule === 'casual') {
      if (days > CASUAL_MAX_PER_REQ) throw new Error('الإجازة العارضة بحد أقصى ' + CASUAL_MAX_PER_REQ + ' أيام في المرة | Casual leave is at most ' + CASUAL_MAX_PER_REQ + ' days at a time');
      var cu = casualUsed_(emp, from.slice(0, 4));
      if (cu + days > CASUAL_YEAR_MAX) throw new Error('العارضة بحد أقصى ' + CASUAL_YEAR_MAX + ' أيام في السنة، والمستخدم والمعلّق ' + cu + ' | Casual leave is at most ' + CASUAL_YEAR_MAX + ' days a year; used and pending: ' + cu);
    }
    overlapCheck_(emp, from, to);
    if (def.DeductsAnnual || rule === 'casual') {
      var st = leaveStats_(emp);
      var available = st.balance - st.pendingAnnual;
      if (days > available) throw new Error('الرصيد غير كافٍ. المتاح: ' + available + ' يوم | Insufficient balance. Available: ' + available + ' days');
    }
    if (rule === 'comp') {
      var cs = compStats_(emp);
      if (!cs.has) throw new Error('مفيش رصيد أيام تعويضية | You have no compensatory-days balance');
      if (days > cs.available) throw new Error('رصيد الأيام التعويضية غير كافٍ. المتاح: ' + cs.available + ' يوم | Insufficient compensatory balance. Available: ' + cs.available + ' days');
    }
    if (def.YearlyLimit > 0) {
      var used = usedThisYear_(emp, sub, from.slice(0, 4));
      if (used + days > def.YearlyLimit) {
        throw new Error('الحد السنوي لـ ' + (def.NameAr || sub) + ' هو ' + def.YearlyLimit + ' يوم، والمستخدم والمعلق ' + used + ' يوم | Yearly limit for ' + sub + ' is ' + def.YearlyLimit + ' days; used and pending: ' + used + ' days');
      }
    }
    row.From = from;
    row.To = to;
    row.Days = days;
  } else {
    var pdate = isoDate_(q.from);
    if (onLeaveDay_(emp, pdate)) throw new Error('اليوم ده عليه إجازة، مينفعش إذن فيه | You have a leave on this day, so no permission is needed');
    var hours = Number(q.hours);
    if (!(hours >= PERM_MIN_HOURS && hours <= PERM_MONTH_MAX)) throw new Error('الإذن لا يقل عن ' + PERM_MIN_HOURS + ' ساعات ولا يزيد عن ' + PERM_MONTH_MAX + ' ساعات | A permission is at least ' + PERM_MIN_HOURS + ' hours and at most ' + PERM_MONTH_MAX + ' hours');
    var usedPerm = permHoursUsed_(code, pdate.slice(0, 7));
    if (usedPerm + hours > PERM_MONTH_MAX) throw new Error('تعدّيت عدد ساعات الإذن المسموح بها شهريًا (' + PERM_MONTH_MAX + ' ساعات). المستخدم والمعلّق في هذا الشهر: ' + usedPerm + ' ساعة | You exceeded the permission hours allowed per month (' + PERM_MONTH_MAX + ' hours). Used and pending this month: ' + usedPerm + ' hours');
    var timing = String(q.timing || '');
    if (timing && PERMISSION_TIMING.indexOf(timing) < 0) throw new Error('توقيت الإذن غير صحيح | Invalid permission timing');
    if (timing) row.Reason = '[' + PERMISSION_TIMING_AR[PERMISSION_TIMING.indexOf(timing)] + '] ' + reason;
    row.From = pdate;
    row.To = pdate;
    row.Hours = hours;
  }

  return { row: row, mgr: mgr };
}

function submit_(emp, q) {
  // the checks (balance, overlap, limits) and the new row are done under one lock, so two requests sent together cannot both pass
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return submitLocked_(emp, q); } finally { lock.releaseLock(); }
}
function submitLocked_(emp, q) {
  var code = String(emp.EmpCode).trim();
  var prep = prepareReq_(emp, q), row = prep.row, mgr = prep.mgr;
  if (row.Type === 'MissingPunch') ensureCols_(SHEET_REQ, ['PunchIn', 'PunchOut']);
  if (row.Type === 'Experience') ensureCols_(SHEET_REQ, EXP_COLS_);
  if (row.Type === 'Profile') ensureCols_(SHEET_REQ, PROF_COLS_);
  var first = applyChain_(emp, row, row.Type, SHEET_REQ);
  appendObj_(SHEET_REQ, row);
  logEvent_(code, 'submit', row.Type + ' ' + row.SubType + ' ' + row.ReqID + (first.lv !== 'hr' ? ' -> ' + first.lv + ' ' + row.ManagerCode : ' -> HR'));
  var who = textOf_(emp.NameAr) || textOf_(emp.NameEn);
  if (first.lv !== 'hr') notifyStep_(row.ManagerCode, row.ReqID, row.Type, who, textOf_(emp.NameEn) || who);
  else mailHr_(row.Type, textOf_(emp.Dept), who, code);
  return { ok: true, reqId: row.ReqID, goesTo: first.lv };
}

/** Permission hours of an employee in a month (YYYY-MM), counting pending and approved requests (rejected ones are free). */
function permHoursUsed_(code, ym) {
  var total = 0;
  readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || r.Type !== 'Permission' || String(r.ReqID) === SKIP_REQ_ID) return;
    if (safeIso_(r.From).slice(0, 7) !== ym) return;
    var sg = stageOf_(r); if (sg.indexOf('rejected') === 0 || sg === 'withdrawn') return;
    total += num_(r.Hours);
  });
  return total;
}

/* ---------- approval chain (manager first, then HR) ---------- */

function managerOf_(emp) {
  var code = String(emp.EmpCode).trim();
  var mc = String(emp.ManagerCode || '').trim();
  if (!mc || mc === code) return null;
  return findEmp_(mc);   // null when the manager is not an active employee -> request goes straight to HR
}

function stageOf_(r) {
  var ms = r.ManagerStatus || 'NA';
  var st = r.Status || 'Pending';
  if (st === 'Withdrawn') return 'withdrawn';
  if (ms === 'Rejected') return 'rejected_manager';
  if (st === 'Rejected') return 'rejected_hr';
  if (st === 'Approved') return 'approved';
  if (ms === 'Pending') return 'manager';
  return 'hr';
}

function managerInfo_(emp) {
  var code = String(emp.EmpCode).trim();
  var isManager = readSheet_(SHEET_EMP).some(function (r) {
    return String(r.Active || '').trim().toLowerCase() === 'yes' &&
           String(r.ManagerCode || '').trim() === code && String(r.EmpCode).trim() !== code;
  });
  var waiting = function (r, type) {
    if (stageOf_(r) === 'manager' && canActFor_(code, String(r.ManagerCode || '').trim(), type) && String(r.EmpCode).trim() !== code) return true;
    return wdPending_(r) && canActFor_(code, wdApprover_(r), type);
  };
  var pending = 0, mgrPending = 0;
  readSheet_(SHEET_REQ).forEach(function (r) { if (waiting(r, String(r.Type))) pending++; });
  safeRead_(SHEET_MGRREQ).forEach(function (r) { if (waiting(r, String(r.Kind))) mgrPending++; });
  var actingFor = delegatorsOf_(code, '').length > 0;
  var sc = approverScope_(emp);
  return { isManager: isManager, pending: pending, mgrPending: mgrPending, isAdmin: sc.admin, isApprover: sc.approver, hrPending: sc.approver ? hrInbox_(emp).pending : 0,
           inbox: isManager || pending > 0 || mgrPending > 0 || actingFor || isChainPerson_(code), actingFor: actingFor, canDelegate: canDelegate_(emp) };
}

/* ---------- notifications, announcements, complaints and suggestions ---------- */

var SHEET_NOTES = 'Notifications';
var NOTE_HEADERS = ['NoteID', 'EmpCode', 'At', 'Kind', 'TextAr', 'TextEn', 'Ref', 'Read'];
var SHEET_ANN = 'Announcements';
var ANN_HEADERS = ['AnnID', 'PostedAt', 'Target', 'Title', 'Body', 'FromCode', 'FromName', 'Active'];
var SHEET_FB = 'Feedback';
var FB_HEADERS = ['FbID', 'SubmittedAt', 'Kind', 'Anonymous', 'EmpCode', 'EmpName', 'Dept', 'Subject', 'Details', 'Status', 'Reply', 'RepliedAt'];
var NOTE_DAYS = 45;
var FB_PER_DAY = 5;
var ANN_PER_DAY = 10;

function ensureSheet_(name, headers) {
  READ_CACHE_ = READ_CACHE_ ? {} : null;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(headers); }
  return sh;
}

var TYPE_NAMES_ = { Leave: ['إجازة', 'leave'], Permission: ['إذن', 'permission'], Mission: ['مأمورية', 'mission'], Letter: ['خطاب HR', 'HR letter'], MissingPunch: ['بصمة مفقودة', 'missing punch'],
                    Hiring: ['توظيف', 'hiring'], Overtime: ['تكليف بعمل إضافي', 'overtime assignment'] , Action: ['إجراء إداري', 'HR action'], Experience: ['خبرة سابقة', 'previous experience'], Profile: ['تعديل بيانات شخصية', 'personal data change'], Roster: ['جدول العمل الشهري', 'monthly work schedule'] };
function typeNames_(t) { return TYPE_NAMES_[t] || [String(t || ''), String(t || '')]; }

/** Adds a notice for an employee (never throws: a failed notice must not break the request itself). */
function notify_(code, kind, ref, ar, en) {
  try {
    ensureSheet_(SHEET_NOTES, NOTE_HEADERS);
    appendObj_(SHEET_NOTES, { NoteID: 'N' + Date.now() + '-' + Utilities.getUuid().slice(0, 4), EmpCode: String(code).trim(), At: new Date().toISOString(),
                              Kind: kind, TextAr: ar, TextEn: en, Ref: ref || '', Read: '' });
  } catch (e) { /* ignore */ }
  mailNote_(code, kind, ar, en);
}

function dayKey_(code, what) { return what + ':' + code + ':' + new Date().toISOString().slice(0, 10); }
/** Daily counter kept only in the cache (not written to any sheet, so anonymous posts stay unlinkable). */
function bump_(key, max) {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get(key) || 0);
  if (n >= max) return false;
  cache.put(key, String(n + 1), 21600);
  return true;
}

/** Brings the employee's notices up to date: HR decisions made in the sheets, announcements and complaint replies. */
function syncNotes_(emp) {
  var code = String(emp.EmpCode).trim();
  ensureSheet_(SHEET_NOTES, NOTE_HEADERS);
  var have = {};
  safeRead_(SHEET_NOTES).forEach(function (n) { if (String(n.EmpCode).trim() === code) have[n.Kind + '|' + n.Ref] = 1; });
  var since = new Date(Date.now() - NOTE_DAYS * 86400000).toISOString();
  function decided(rows, isMgr) {
    rows.forEach(function (r) {
      if (String(r.EmpCode).trim() !== code || String(r.SubmittedAt || '') < since) return;
      var st = String(r.Status || '');
      if ((st !== 'Approved' && st !== 'Rejected') || String(r.ManagerStatus || '') === 'Rejected') return;
      var kind = st === 'Approved' ? 'hr-approved' : 'hr-rejected', ref = String(r.ReqID);
      if (have[kind + '|' + ref]) return;
      var tn = typeNames_(isMgr ? r.Kind : r.Type), note = textOf_(r.Note);
      have[kind + '|' + ref] = 1;
      notify_(code, kind, ref,
        (st === 'Approved' ? 'وافق HR على طلب ' : 'رفض HR طلب ') + tn[0] + (note ? ': ' + note : ''),
        'HR ' + (st === 'Approved' ? 'approved' : 'rejected') + ' your ' + tn[1] + ' request' + (note ? ': ' + note : ''));
    });
  }
  decided(safeRead_(SHEET_REQ), false);
  decided(safeRead_(SHEET_MGRREQ), true);
  // announcements addressed to this employee
  var dept = textOf_(emp.Dept).toLowerCase(), mgr = String(emp.ManagerCode || '').trim();
  safeRead_(SHEET_ANN).forEach(function (a) {
    var id = textOf_(a.AnnID);
    if (!id || /^(no|n|false|0|لا)$/i.test(textOf_(a.Active)) || have['ann|' + id]) return;
    var posted = a.PostedAt instanceof Date ? a.PostedAt.toISOString() : String(a.PostedAt || '');
    if (posted && posted < since) return;   // old announcements are not delivered to new notices
    var t = textOf_(a.Target).toLowerCase(), hit = false;
    if (!t || t === 'all' || t === 'الكل') hit = true;
    else if (t === code.toLowerCase()) hit = true;
    else if (t.indexOf('team:') === 0) hit = t.slice(5).trim() === mgr.toLowerCase() && !!mgr;
    else if (t.indexOf('dept:') === 0) hit = t.slice(5).trim() === dept;
    else hit = t === dept;
    if (!hit || String(a.FromCode || '').trim() === code) return;
    var from = textOf_(a.FromName) || 'HR', title = textOf_(a.Title), body = textOf_(a.Body);
    have['ann|' + id] = 1;
    var txt = title + (body ? ' — ' + body : '');
    notify_(code, 'ann', id, 'إعلان من ' + from + ': ' + txt, 'Announcement from ' + from + ': ' + txt);
  });
  // replies to the employee's own (non-anonymous) complaints and suggestions
  safeRead_(SHEET_FB).forEach(function (f) {
    var id = textOf_(f.FbID);
    if (String(f.EmpCode || '').trim() !== code || !textOf_(f.Reply) || have['fb-reply|' + id]) return;
    have['fb-reply|' + id] = 1;
    notify_(code, 'fb-reply', id, 'رد HR على ' + (textOf_(f.Kind) === 'Suggestion' ? 'اقتراحك' : 'شكواك') + ' (' + id + '): ' + textOf_(f.Reply),
            'HR replied to your ' + (textOf_(f.Kind) === 'Suggestion' ? 'suggestion' : 'complaint') + ' (' + id + '): ' + textOf_(f.Reply));
  });
  // surveys, polls and quizzes that just opened for this employee
  try {
    var snow = nowLocal_();
    if (typesOff_().indexOf('Surveys') < 0) svRows_().forEach(function (sv) {
      var id = textOf_(sv.SurveyID);
      if (have['survey|' + id] || svState_(sv, snow) !== 'active' || !targetHit_(sv.Target, emp)) return;
      have['survey|' + id] = 1;
      var k = textOf_(sv.Kind), lb = k === 'Quiz' ? ['اختبار جديد', 'New quiz'] : k === 'Poll' ? ['استطلاع رأي جديد', 'New poll'] : ['استبيان جديد', 'New survey'], en = stamp_(sv.EndAt).replace('T', ' ');
      var tt = textOf_(sv.Title), cut = tt.indexOf(' | '), ta = cut < 0 ? tt : tt.slice(0, cut), te = cut < 0 ? tt : tt.slice(cut + 3);
      notify_(code, 'survey', id, lb[0] + ': ' + ta + (en ? ' (متاح لحد ' + en + ')' : ''), lb[1] + ': ' + te + (en ? ' (open until ' + en + ')' : ''));
    });
  } catch (e) { /* a broken survey row must not stop the notices */ }
}

function notes_(emp) {
  var code = String(emp.EmpCode).trim();
  syncNotes_(emp);
  var mine = safeRead_(SHEET_NOTES).filter(function (n) { return String(n.EmpCode).trim() === code; });
  var unread = mine.filter(function (n) { return !textOf_(n.Read); }).length;
  mine.sort(function (a, b) { return String(a.At) < String(b.At) ? 1 : -1; });
  return { ok: true, unread: unread, rows: mine.slice(0, 40).map(function (n) {
    return { NoteID: textOf_(n.NoteID), At: String(n.At || ''), Kind: textOf_(n.Kind), TextAr: textOf_(n.TextAr), TextEn: textOf_(n.TextEn), Ref: textOf_(n.Ref), Read: !!textOf_(n.Read) };
  }) };
}

function notesRead_(emp, ids) {
  var code = String(emp.EmpCode).trim();
  var all = ids === 'all', set = {};
  (Array.isArray(ids) ? ids : []).forEach(function (i) { set[String(i)] = 1; });
  var sh = ensureSheet_(SHEET_NOTES, NOTE_HEADERS);
  var vals = sh.getDataRange().getValues();
  var h = vals[0].map(function (x) { return String(x).trim(); });
  var iId = h.indexOf('NoteID'), iEmp = h.indexOf('EmpCode'), iRead = h.indexOf('Read');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    for (var r = 1; r < vals.length; r++) {
      if (String(vals[r][iEmp]).trim() !== code || String(vals[r][iRead] || '') !== '') continue;
      if (all || set[String(vals[r][iId])]) sh.getRange(r + 1, iRead + 1).setValue('Yes');
    }
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/** A manager messages his direct team or his whole department. */
function announce_(emp, q) {
  requireManager_(emp);
  var code = String(emp.EmpCode).trim();
  var title = String(q.title || '').trim(), body = String(q.body || '').trim();
  if (title.length < 3 || title.length > 80) throw new Error('اكتب عنوانًا من 3 إلى 80 حرفًا | Title must be 3 to 80 characters');
  if (body.length > 500) throw new Error('النص طويل، اختصره | The text is too long');
  var scope = String(q.scope || 'team');
  if (scope !== 'team' && scope !== 'dept') throw new Error('الجمهور غير صحيح | Invalid audience');
  var dept = textOf_(emp.Dept);
  if (scope === 'dept' && !dept) throw new Error('إدارتك غير محددة | Your department is not set');
  if (!bump_(dayKey_(code, 'ann'), ANN_PER_DAY)) throw new Error('وصلت للحد اليومي للرسائل | Daily message limit reached');
  ensureSheet_(SHEET_ANN, ANN_HEADERS);
  var count = scope === 'team' ? reportsOf_(emp).length : deptMates_(emp).length;
  appendObj_(SHEET_ANN, { AnnID: 'A' + Date.now() + '-' + Utilities.getUuid().slice(0, 4), PostedAt: new Date().toISOString(), Target: scope === 'team' ? 'Team:' + code : 'Dept:' + dept,
    Title: title, Body: body, FromCode: code, FromName: textOf_(emp.NameAr) || textOf_(emp.NameEn), Active: 'Yes' });
  logEvent_(code, 'announce', scope + ' ' + count);
  return { ok: true, recipients: count };
}

/** Complaint or suggestion to HR. Anonymous posts store no name or code; the sender keeps the tracking number. */
function feedbackSubmit_(emp, q) {
  var code = String(emp.EmpCode).trim();
  typeOnOrThrow_('Feedback');
  var kind = String(q.kind || '');
  if (kind !== 'Complaint' && kind !== 'Suggestion') throw new Error('النوع غير صحيح | Invalid type');
  var subject = String(q.subject || '').trim(), details = String(q.details || '').trim();
  if (subject.length < 3 || subject.length > 100) throw new Error('اكتب موضوعًا من 3 إلى 100 حرف | Subject must be 3 to 100 characters');
  if (details.length < 5) throw new Error('اكتب التفاصيل | Write the details');
  if (details.length > 1500) throw new Error('التفاصيل طويلة، اختصرها | The details are too long');
  var anon = q.anonymous === true || q.anonymous === 'true';
  if (!bump_(dayKey_(code, 'fb'), FB_PER_DAY)) throw new Error('وصلت للحد اليومي (' + FB_PER_DAY + ' رسائل) | Daily limit reached (' + FB_PER_DAY + ' messages)');
  ensureSheet_(SHEET_FB, FB_HEADERS);
  var id = 'F' + Date.now().toString(36).toUpperCase() + Utilities.getUuid().slice(0, 3).toUpperCase();
  appendObj_(SHEET_FB, { FbID: id, SubmittedAt: anon ? todayIso_() : new Date().toISOString(), Kind: kind, Anonymous: anon ? 'Yes' : 'No',
    EmpCode: anon ? '' : code, EmpName: anon ? '' : (textOf_(emp.NameAr) || textOf_(emp.NameEn)), Dept: anon ? '' : textOf_(emp.Dept),
    Subject: subject, Details: details, Status: 'New', Reply: '', RepliedAt: '' });
  if (!anon) logEvent_(code, 'feedback', kind + ' ' + id);   // anonymous posts are never logged against a code
  return { ok: true, id: id, anonymous: anon };
}

function fbRow_(f) {
  return { FbID: textOf_(f.FbID), SubmittedAt: String(f.SubmittedAt || ''), Kind: textOf_(f.Kind), Anonymous: textOf_(f.Anonymous) === 'Yes',
           Subject: textOf_(f.Subject), Details: textOf_(f.Details), Status: textOf_(f.Status) || 'New', Reply: textOf_(f.Reply) };
}

function feedbackMine_(emp) {
  var code = String(emp.EmpCode).trim();
  var rows = safeRead_(SHEET_FB).filter(function (f) { return String(f.EmpCode || '').trim() === code; }).map(fbRow_);
  rows.sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; });
  return { ok: true, rows: rows };
}

/** Status and reply of anonymous posts, looked up by the tracking numbers the sender kept. */
function feedbackTrack_(emp, ids) {
  var want = {};
  (Array.isArray(ids) ? ids : []).slice(0, 30).forEach(function (i) { want[String(i)] = 1; });
  var rows = safeRead_(SHEET_FB).filter(function (f) { return want[textOf_(f.FbID)] && textOf_(f.Anonymous) === 'Yes'; }).map(fbRow_);
  rows.sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; });
  return { ok: true, rows: rows };
}

/* ---------- manager requests: hiring requisitions and overtime assignments (requester's manager, then HR) ---------- */

function mgrSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_MGRREQ);
  if (!sh) { sh = ss.insertSheet(SHEET_MGRREQ); sh.appendRow(MGR_HEADERS); }
  return sh;
}

function requireManager_(emp) {
  if (!managerInfo_(emp).isManager) throw new Error('غير مصرح | Not authorized');
}

function deptMates_(emp) {
  var code = String(emp.EmpCode).trim(), dept = textOf_(emp.Dept).toLowerCase();
  return readSheet_(SHEET_EMP).filter(function (r) {
    return String(r.Active || '').trim().toLowerCase() === 'yes' && dept && textOf_(r.Dept).toLowerCase() === dept && String(r.EmpCode).trim() !== code;
  });
}

/** Positions of the manager's own department only: from the Manpower plan, or (if it has none) from the department's employees. */
function deptPositions_(emp) {
  var dept = textOf_(emp.Dept);
  if (!dept) return [];
  var rows = manpowerRows_().filter(function (r) { return textOf_(r.Dept).toLowerCase() === dept.toLowerCase(); }).map(function (r) {
    return { Position: textOf_(r.Position), PositionAr: textOf_(r.PositionAr), Section: textOf_(r.Section), SectionAr: textOf_(r.SectionAr),
             Unit: textOf_(r.Unit), UnitAr: textOf_(r.UnitAr), Grade: textOf_(r.Grade), Code: textOf_(r.Code),
             Approved: num_(r.Approved), Current: num_(r.Current), Vacant: Math.max(0, num_(r.Vacancies)) };
  }).filter(function (r) { return r.Position; });
  if (rows.length) return rows;
  var seen = {}, out = [];
  deptMates_(emp).concat([emp]).forEach(function (m) {
    var k = [textOf_(m.Position), textOf_(m.Section), textOf_(m.Unit)].join('|').toLowerCase();
    if (!textOf_(m.Position) || seen[k]) return;
    seen[k] = 1;
    out.push({ Position: textOf_(m.Position), PositionAr: textOf_(m.PositionAr), Section: textOf_(m.Section), SectionAr: textOf_(m.SectionAr),
               Unit: textOf_(m.Unit), UnitAr: textOf_(m.UnitAr), Grade: textOf_(m.JobGrade), Code: textOf_(m.JobCode), Approved: 0, Current: 0, Vacant: 0 });
  });
  return out;
}

/** Choices for the manager's forms: the department's planned positions and its active employees. */
function mgrOptions_(emp) {
  requireManager_(emp);
  var dept = textOf_(emp.Dept);
  var positions = deptPositions_(emp);
  var people = deptMates_(emp).map(function (r) {
    return { EmpCode: String(r.EmpCode).trim(), NameAr: textOf_(r.NameAr), NameEn: textOf_(r.NameEn), Position: textOf_(r.Position), PositionAr: textOf_(r.PositionAr) };
  });
  var me = codeOf_(emp), subs = activeEmps_().filter(function (x) { return codeOf_(x) !== me && isUnder_(x, me); }).map(function (r) { return { EmpCode: codeOf_(r), NameAr: textOf_(r.NameAr), NameEn: textOf_(r.NameEn) }; });
  return { ok: true, dept: dept, deptAr: textOf_(emp.DeptAr), positions: positions, employees: people, reasons: HIRE_REASONS, actions: actionOptions_(), actionEmployees: subs };
}

function hhmm_(v) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('الوقت غير صحيح | Invalid time');
  return ('0' + m[1]).slice(-2) + ':' + m[2];
}

function prepareMgr_(emp, q) {
  requireManager_(emp);
  var code = String(emp.EmpCode).trim();
  var kind = String(q.kind || '');
  if (kind !== 'Hiring' && kind !== 'Overtime' && kind !== 'Action') throw new Error('نوع الطلب غير صحيح | Invalid request type');
  typeOnOrThrow_(kind);
  var details = String(q.details || '').trim();
  if (details.length < 3) throw new Error('اكتب السبب أو المبررات | Write the reason or justification');
  if (details.length > (kind === 'Action' ? 2000 : 500)) throw new Error('النص طويل، اختصره | The text is too long, shorten it');
  var row = {
    ReqID: 'M' + Date.now() + '-' + Utilities.getUuid().slice(0, 4), SubmittedAt: new Date().toISOString(), Kind: kind,
    EmpCode: code, EmpName: textOf_(emp.NameAr) || textOf_(emp.NameEn), Dept: textOf_(emp.Dept), Details: details,
    ManagerCode: '', ManagerStatus: 'NA', ManagerNote: '', Status: 'Pending', Note: ''
  };
  if (kind === 'Action') {
    actionFields_(emp, q, row);
  } else if (kind === 'Hiring') {
    var pos = String(q.position || '').trim();
    var wantSec = String(q.section || '').trim().toLowerCase(), wantUnit = String(q.unit || '').trim().toLowerCase();
    var dps = deptPositions_(emp);
    var pick = dps.filter(function (p) {
      return p.Position.toLowerCase() === pos.toLowerCase() && p.Section.toLowerCase() === wantSec && p.Unit.toLowerCase() === wantUnit;
    })[0];
    // a new position typed by the manager: allowed inside one of the department's own section / unit pairs,
    // with no grade and no position code (HR sets them after approval)
    var isNew = !pick && q.newPosition === true;
    if (isNew) {
      pos = pos.replace(/\s+/g, ' ');
      if (pos.length < 2 || pos.length > 80) throw new Error('اكتب اسم الوظيفة الجديدة (من 2 لـ 80 حرف) | Type the new position name (2 to 80 characters)');
      if (/^[=+\-@]/.test(pos)) throw new Error('اسم الوظيفة لازم يبدأ بحرف | The position name must start with a letter');
      var place = dps.filter(function (p) { return p.Section.toLowerCase() === wantSec && p.Unit.toLowerCase() === wantUnit; })[0];
      if (!place && dps.length) throw new Error('اختر القسم والوحدة من قائمة إدارتك | Choose the section and unit from your department list');
      pick = { Position: pos, Section: place ? place.Section : '', Unit: place ? place.Unit : '', Grade: '', Code: '' };
      q.reason = 'New Position';
    }
    if (!pos || !pick) throw new Error('اختر وظيفة من قائمة إدارتك | Choose a position from your department list');
    var hc = Math.floor(Number(q.requiredHC));
    if (!(hc >= 1 && hc <= 50)) throw new Error('العدد المطلوب لازم يكون بين 1 و 50 | Required headcount must be between 1 and 50');
    var reason = String(q.reason || '');
    if (HIRE_REASONS.indexOf(reason) < 0) throw new Error('سبب الاحتياج غير صحيح | Invalid requisition reason');
    row.RequiredHC = hc; row.Reason = reason;
    row.Position = pick.Position; row.Section = pick.Section; row.Unit = pick.Unit; row.Grade = pick.Grade; row.PositionCode = pick.Code;
  } else {
    var d = isoDate_(q.workDate);
    if (d < todayIso_()) throw new Error('مينفعش تسجّل تكليف بعمل إضافي بتاريخ فات | An overtime assignment cannot be for a past date');
    var f = hhmm_(q.fromTime), t = hhmm_(q.toTime);
    var mins = (+t.slice(0, 2) * 60 + +t.slice(3)) - (+f.slice(0, 2) * 60 + +f.slice(3));
    if (mins <= 0) mins += 1440;   // ends after midnight
    var hours = Math.round(mins / 60 * 100) / 100;
    if (hours > 12) throw new Error('الحد الأقصى 12 ساعة | Maximum 12 hours');
    var codes = (Array.isArray(q.employees) ? q.employees : []).map(function (c) { return String(c).trim(); });
    var uniq = [];
    codes.forEach(function (c) { if (c && uniq.indexOf(c) < 0) uniq.push(c); });
    if (!uniq.length) throw new Error('اختر موظفًا واحدًا على الأقل | Choose at least one employee');
    if (uniq.length > 40) throw new Error('الحد الأقصى 40 موظفًا | Maximum 40 employees');
    var mates = deptMates_(emp), names = [];
    uniq.forEach(function (c) {
      var m = mates.filter(function (x) { return String(x.EmpCode).trim() === c; })[0];
      if (!m) throw new Error('الموظف ' + c + ' ليس من موظفي إدارتك | Employee ' + c + ' is not in your department');
      names.push(c + ' ' + (textOf_(m.NameAr) || textOf_(m.NameEn)));
    });
    row.WorkDate = d; row.FromTime = f; row.ToTime = t; row.Hours = hours;
    row.Employees = uniq.join(','); row.EmployeeNames = names.join(' | ');
    row.Reason = 'Overtime';
  }
  var pending = safeRead_(SHEET_MGRREQ).filter(function (r) { var sg = stageOf_(r); return String(r.EmpCode).trim() === code && String(r.ReqID) !== SKIP_REQ_ID && sg !== 'approved' && sg !== 'withdrawn' && sg.indexOf('rejected') < 0; }).length;
  if (pending >= MAX_PENDING_PER_EMP) throw new Error('عندك طلبات معلقة كتير، استنى الرد | You have too many pending requests');
  var mgr = managerOf_(emp);
  if (mgr) { row.ManagerCode = String(mgr.EmpCode).trim(); row.ManagerStatus = 'Pending'; }
  return { row: row, mgr: mgr, kind: kind };
}

function mgrSubmit_(emp, q) {
  var code = String(emp.EmpCode).trim();
  var prep = prepareMgr_(emp, q), row = prep.row, mgr = prep.mgr, kind = prep.kind;
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var first;
  try { mgrSheet_(); first = applyChain_(emp, row, kind, SHEET_MGRREQ); appendObj_(SHEET_MGRREQ, row); } finally { lock.releaseLock(); }
  logEvent_(code, 'mgr-submit', kind + ' ' + row.ReqID + (first.lv !== 'hr' ? ' -> ' + first.lv + ' ' + row.ManagerCode : ' -> HR'));
  var who2 = textOf_(emp.NameAr) || textOf_(emp.NameEn);
  if (first.lv !== 'hr') notifyStep_(row.ManagerCode, row.ReqID, kind, who2, textOf_(emp.NameEn) || who2);
  else mailHr_(kind, textOf_(emp.Dept), who2, code);
  return { ok: true, reqId: row.ReqID, goesTo: first.lv === 'hr' ? 'hr' : 'manager', step: first.lv };
}

/* ---------- HR approvals (final decision) and who may give it ---------- */

function adminCodes_() {
  var list = String(ADMIN_CODES || '').split(',');
  try { if (typeof PropertiesService !== 'undefined') list = list.concat(String(PropertiesService.getScriptProperties().getProperty('ADMIN_CODES') || '').split(',')); } catch (e) { /* ignore */ }
  list = list.concat(splitList_(settingText_('EXTRA_ADMINS')));
  return list.map(function (x) { return String(x).trim(); }).filter(function (x) { return x; });
}

function splitList_(v) {
  return String(v == null ? '' : v).split(/[,;،\n]/).map(function (x) { return x.trim(); }).filter(function (x) { return x; });
}

/** What the caller may decide: the admin everything; others what the Approvers sheet grants (Types and Depts, "All" or empty = no limit). */
function approverScope_(emp) {
  var own = approverScopeOwn_(emp);
  try {
    var extra = [];
    delegAll_().filter(function (d) { return d.ToCode === codeOf_(emp) && delegLive_(d); }).forEach(function (d) {
      var o = findEmp_(d.FromCode); if (!o) return;
      var sc = approverScopeOwn_(o); if (!sc.approver) return;
      var types = sc.types.filter(function (t) { return delegCovers_(d, t); });
      if (types.length) extra.push({ types: types, depts: sc.depts, cls: sc.cls, from: d.FromCode });
    });
    if (!extra.length) return own;
    var out = { admin: own.admin, approver: true, types: own.types.slice(), depts: own.depts, cls: own.cls, extra: extra, delegated: true };
    extra.forEach(function (x) { x.types.forEach(function (t) { if (out.types.indexOf(t) < 0) out.types.push(t); }); });
    if (!own.approver) { out.depts = []; out.ownTypes = []; }
    out.ownTypes = own.approver ? own.types.slice() : [];
    return out;
  } catch (e) { return own; }
}
/** Employee classification as 'local' / 'expat' ('' when empty or unknown). */
function clsNorm_(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (/expat|foreign|وافد|أجنبي|اجنبي/.test(s)) return 'expat';
  if (/local|محلي|مصري/.test(s)) return 'local';
  return '';
}
function clsOfCode_(code) { var e = findEmpAny_(String(code || '').trim()); return e ? clsNorm_(e.Classification) : ''; }

function approverScopeOwn_(emp) {
  var code = String(emp.EmpCode).trim();
  if (adminCodes_().indexOf(code) >= 0) return { admin: true, approver: true, types: APPR_TYPES.slice(), depts: null, cls: null };
  var rows = safeRead_(SHEET_APPR).filter(function (r) { return String(r.EmpCode).trim().replace(/\.0+$/, '') === code && !/^(no|n|false|0|لا)$/i.test(textOf_(r.Active)); });
  if (!rows.length) return { admin: false, approver: false, types: [], depts: [], cls: [] };
  var types = [], depts = [], allDepts = false, cls = [], allCls = false;
  rows.forEach(function (r) {
    var t = splitList_(r.Types), d = splitList_(r.Depts);
    if (!t.length || t.some(function (x) { return /^all$/i.test(x); })) t = APPR_TYPES.slice();
    t.forEach(function (x) { if (APPR_TYPES.indexOf(x) >= 0 && types.indexOf(x) < 0) types.push(x); });
    var cl = splitList_(r.Scope).map(clsNorm_).filter(function (x) { return x; });
    if (!cl.length) allCls = true; else cl.forEach(function (x) { if (cls.indexOf(x) < 0) cls.push(x); });
    if (!d.length || d.some(function (x) { return /^all$/i.test(x); })) allDepts = true;
    else d.forEach(function (x) { if (depts.indexOf(x.toLowerCase()) < 0) depts.push(x.toLowerCase()); });
  });
  return { admin: false, approver: types.length > 0, types: types, depts: allDepts ? null : depts, cls: allCls ? null : cls };
}

function scopeAllows_(sc, type, dept, cls) {
  var d = String(dept || '').trim().toLowerCase();
  var own = sc.ownTypes || sc.types;
  // cls: 'local' / 'expat' / '' (unclassified); undefined = the caller has no employee (e.g. roster), no limit by classification.
  var cOk = function (list) { return cls === undefined || list === null || list === undefined || list.indexOf(cls) >= 0; };
  if (own.indexOf(type) >= 0 && (sc.depts === null || (sc.depts || []).indexOf(d) >= 0) && cOk(sc.cls)) return true;
  return (sc.extra || []).some(function (x) { return x.types.indexOf(type) >= 0 && (x.depts === null || x.depts.indexOf(d) >= 0) && cOk(x.cls); });
}

function hrItems_() {
  var emps = {};
  readSheet_(SHEET_EMP).forEach(function (e) { emps[String(e.EmpCode).trim()] = e; });
  var out = [];
  safeRead_(SHEET_REQ).forEach(function (r) {
    var e = emps[String(r.EmpCode).trim()] || {};
    out.push({
      Source: 'Requests', ReqID: String(r.ReqID), SubmittedAt: String(r.SubmittedAt || ''), Type: textOf_(r.Type), SubType: textOf_(r.SubType),
      EmpCode: String(r.EmpCode).trim(), EmpName: textOf_(e.NameAr) || textOf_(e.NameEn), EmpNameEn: textOf_(e.NameEn), Dept: textOf_(e.Dept), Cls: clsNorm_(e.Classification),
      From: safeIso_(r.From), To: safeIso_(r.To), Hours: num_(r.Hours), Days: num_(r.Days), Reason: textOf_(r.Reason),
      ManagerStatus: textOf_(r.ManagerStatus) || 'NA', ManagerNote: textOf_(r.ManagerNote), Status: textOf_(r.Status) || 'Pending', Note: textOf_(r.Note),
      DecidedBy: textOf_(r.DecidedBy), DecidedAt: textOf_(r.DecidedAt), Stage: stageOf_(r), Data: null,
      WithdrawStatus: textOf_(r.WithdrawStatus), WithdrawReason: textOf_(r.WithdrawReason), EditedAt: textOf_(r.EditedAt),
      Attachments: attList_(r).map(function (a) { return { id: a.id, name: a.name, size: a.size }; }),
      PunchIn: timeOf_(r.PunchIn), PunchOut: timeOf_(r.PunchOut), Steps: stepsView_(r, namesMap_()),
      Exp: expView_(r), Prof: profView_(r)
    });
  });
  safeRead_(SHEET_MGRREQ).forEach(function (r) {
    var m = mgrRow_(r), e = emps[String(r.EmpCode).trim()] || {};
    out.push({
      Source: 'MgrRequests', ReqID: m.ReqID, SubmittedAt: m.SubmittedAt, Type: m.Kind, SubType: '',
      EmpCode: m.EmpCode, EmpName: textOf_(e.NameAr) || m.EmpName, EmpNameEn: textOf_(e.NameEn), Dept: m.Dept || textOf_(e.Dept), Cls: clsNorm_(e.Classification),
      From: m.WorkDate, To: '', Hours: m.Hours === '' ? 0 : m.Hours, Days: 0, Reason: m.Reason || m.Details,
      ManagerStatus: m.ManagerStatus || 'NA', ManagerNote: m.ManagerNote, Status: m.Status || 'Pending', Note: m.Note,
      DecidedBy: textOf_(r.DecidedBy), DecidedAt: textOf_(r.DecidedAt), Stage: m.Stage, Data: m,
      WithdrawStatus: textOf_(r.WithdrawStatus), WithdrawReason: textOf_(r.WithdrawReason), EditedAt: textOf_(r.EditedAt), Steps: m.Steps
    });
  });
  return out;
}

/** Requests waiting for HR's decision (plus the ones decided in the last 60 days) inside the caller's scope. */
function hrInbox_(emp) {
  var sc = approverScope_(emp);
  if (!sc.approver) throw new Error('غير مصرح | Not authorized');
  var since = new Date(Date.now() - HR_DONE_DAYS * 86400000).toISOString();
  var pending = 0;
  var rows = hrItems_().filter(function (r) {
    if (!scopeAllows_(sc, r.Type, r.Dept, r.Cls)) return false;
    if (r.Stage === 'hr') { pending++; return true; }
    return (r.Stage === 'approved' || r.Stage === 'rejected_hr' || (r.Stage === 'withdrawn' && r.ManagerStatus === 'Approved')) && r.SubmittedAt >= since;
  });
  rows.sort(function (a, b) {
    var pa = a.Stage === 'hr' ? 0 : 1, pb = b.Stage === 'hr' ? 0 : 1;
    return pa !== pb ? pa - pb : (a.SubmittedAt < b.SubmittedAt ? 1 : -1);
  });
  return { ok: true, pending: pending, rows: rows.slice(0, 300), types: sc.types, depts: sc.depts, cls: sc.cls, admin: sc.admin };
}

/** Portal reports (HR app): every request in the caller's scope whose date falls in [from, to],
 *  plus complaints / suggestions for the admin. The date is the request's own day (From), or the submit day when it has none. */
function portalReport_(emp, q) {
  var sc = approverScope_(emp);
  if (!sc.approver) throw new Error('غير مصرح | Not authorized');
  var from = /^\d{4}-\d{2}-\d{2}$/.test(String(q.from || '')) ? String(q.from) : '0000-00-00';
  var to = /^\d{4}-\d{2}-\d{2}$/.test(String(q.to || '')) ? String(q.to) : '9999-12-31';
  if (to < from) throw new Error('تاريخ النهاية قبل البداية | The end date is before the start date');
  var dayOf = function (r) { return (r.Type !== 'Experience' && String(r.From || '').slice(0, 10)) || String(r.SubmittedAt || '').slice(0, 10); };
  var tAr = {}; leaveTypes_().forEach(function (t) { if (t.NameAr) tAr[t.Type] = t.NameAr; });
  var rows = hrItems_().filter(function (r) {
    if (!scopeAllows_(sc, r.Type, r.Dept, r.Cls)) return false;
    var d = dayOf(r); return d >= from && d <= to;
  }).map(function (r) {
    r.Day = dayOf(r);
    if ((r.Type === 'Leave' || r.Type === 'Mission') && tAr[r.SubType]) r.SubTypeAr = tAr[r.SubType];
    return r;
  });
  rows.sort(function (a, b) { return a.Day < b.Day ? -1 : a.Day > b.Day ? 1 : (a.EmpCode < b.EmpCode ? -1 : 1); });
  var fb = [];
  if (sc.admin) {
    fb = safeRead_(SHEET_FB).map(function (f) {
      var o = fbRow_(f); o.EmpCode = textOf_(f.EmpCode); o.EmpName = textOf_(f.EmpName); o.Dept = textOf_(f.Dept); o.RepliedAt = textOf_(f.RepliedAt);
      o.Day = String(o.SubmittedAt || '').slice(0, 10); return o;
    }).filter(function (o) { return o.Day >= from && o.Day <= to; });
    fb.sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? -1 : 1; });
  }
  return { ok: true, from: from, to: to, rows: rows, feedback: fb, types: sc.types, admin: sc.admin };
}

function hrDecide_(emp, source, reqId, decision, note) {
  var code = String(emp.EmpCode).trim();
  var sc = approverScope_(emp);
  if (!sc.approver) throw new Error('غير مصرح | Not authorized');
  decision = String(decision || '');
  if (decision !== 'Approved' && decision !== 'Rejected') throw new Error('القرار غير صحيح | Invalid decision');
  note = String(note || '').trim();
  if (note.length > 300) throw new Error('الملاحظة طويلة، اختصرها | The note is too long, shorten it');
  if (decision === 'Rejected' && note.length < 3) throw new Error('اكتب سبب الرفض | Write the reason for rejection');
  if (source !== 'Requests' && source !== 'MgrRequests') throw new Error('الطلب غير موجود | Request not found');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var hit = hrItems_().filter(function (r) { return r.Source === source && r.ReqID === String(reqId || ''); })[0];
    if (!hit || !scopeAllows_(sc, hit.Type, hit.Dept, hit.Cls)) throw new Error('الطلب غير موجود | Request not found');
    if (hit.EmpCode === code) throw new Error('مينفعش تبتّ في طلبك الشخصي | You cannot decide your own request');
    if (hit.Stage !== 'hr') throw new Error(hit.Stage === 'manager' ? 'الطلب لسه عند المدير | Still waiting for the manager' : 'الطلب اتبتّ فيه بالفعل | This request was already decided');
    ensureCols_(source, ['DecidedBy', 'DecidedAt'].concat(WF_COLS_));
    var raw = (source === 'Requests' ? readSheet_(SHEET_REQ) : safeRead_(SHEET_MGRREQ)).filter(function (r) { return String(r.ReqID) === hit.ReqID; })[0];
    if (!raw) throw new Error('الطلب غير موجود | Request not found');
    var onBehalf = hrOnBehalf_(emp, hit.Type, hit.Dept, hit.Cls);
    var tn = typeNames_(hit.Type), e = findEmp_(hit.EmpCode) || {}, who = textOf_(e.NameAr) || textOf_(e.NameEn) || hit.EmpName, whoEn = textOf_(e.NameEn) || who;
    if (decision === 'Rejected') {
      rejectReq_(source, raw, code, onBehalf, note);
      notify_(hit.EmpCode, 'hr-rejected', hit.ReqID, 'رفض HR طلب ' + tn[0] + (note ? ': ' + note : ''), 'HR rejected your ' + tn[1] + ' request' + (note ? ': ' + note : ''));
    } else {
      var res = advanceReq_(source, raw, code, onBehalf, note);
      if (res.final && hit.Type === 'Profile') { try { profPhotoMove_(raw); } catch (pe) { logEvent_(code, 'photo-move-error', String(pe && pe.message || pe).slice(0, 150)); } }
      if (res.final) notify_(hit.EmpCode, 'hr-approved', hit.ReqID, 'وافق HR على طلب ' + tn[0] + (note ? ': ' + note : ''), 'HR approved your ' + tn[1] + ' request' + (note ? ': ' + note : ''));
      else {
        var nl = WF_LABEL_[res.next.lv] || WF_LABEL_.manager, np = findEmp_(res.next.code) || {}, nn = textOf_(np.NameAr) || textOf_(np.NameEn) || res.next.code;
        notify_(hit.EmpCode, 'manager-approved', hit.ReqID, 'وافق HR على طلب ' + tn[0] + '، وراح لـ ' + nl[0] + ' (' + nn + ')', 'HR approved your ' + tn[1] + ' request; it went to the ' + nl[1].toLowerCase() + ' (' + (textOf_(np.NameEn) || nn) + ')');
        notifyStep_(res.next.code, hit.ReqID, hit.Type, who, whoEn);
      }
    }
    logEvent_(code, 'hr-' + decision.toLowerCase(), source + ':' + hit.ReqID + ' for ' + hit.EmpCode + (onBehalf ? ' on behalf of ' + onBehalf : ''));
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}
/** For an HR decision made through a delegation: the approver it was made for ('' when the caller's own permission covers it). */
function hrOnBehalf_(emp, type, dept, cls) {
  if (scopeAllows_(approverScopeOwn_(emp), type, dept, cls)) return '';
  var hit = delegatorsOf_(codeOf_(emp), type).filter(function (c) { var o = findEmp_(c); return o && scopeAllows_(approverScopeOwn_(o), type, dept, cls); })[0];
  return hit || '';
}

function requireAdmin_(emp) {
  if (adminCodes_().indexOf(String(emp.EmpCode).trim()) < 0) throw new Error('للأدمن فقط | Admin only');
}

/** Admin: current approvers + the employees and departments to choose from. */
function approversList_(emp) {
  requireAdmin_(emp);
  var emps = readSheet_(SHEET_EMP).filter(function (e) { return String(e.Active || '').trim().toLowerCase() === 'yes'; });
  var depts = [], names = {};
  emps.forEach(function (e) {
    var d = textOf_(e.Dept); if (d && depts.indexOf(d) < 0) depts.push(d);
    names[String(e.EmpCode).trim()] = { NameAr: textOf_(e.NameAr), NameEn: textOf_(e.NameEn), Dept: d };
  });
  depts.sort();
  var rows = safeRead_(SHEET_APPR).filter(function (r) { return !/^(no|n|false|0|لا)$/i.test(textOf_(r.Active)); }).map(function (r) {
    var c = String(r.EmpCode).trim().replace(/\.0+$/, ''), n = names[c] || {};
    var t = splitList_(r.Types), d = splitList_(r.Depts);
    return { EmpCode: c, NameAr: n.NameAr || '', NameEn: n.NameEn || '', Dept: n.Dept || '',
             Types: (!t.length || t.some(function (x) { return /^all$/i.test(x); })) ? ['All'] : t.filter(function (x) { return APPR_TYPES.indexOf(x) >= 0; }),
             Depts: (!d.length || d.some(function (x) { return /^all$/i.test(x); })) ? ['All'] : d,
             Scope: (function () { var l = splitList_(r.Scope).map(clsNorm_).filter(function (x) { return x; }); return l.length === 1 ? [l[0] === 'expat' ? 'Expat' : 'Local'] : ['All']; })() };
  });
  var people = emps.map(function (e) { return { EmpCode: String(e.EmpCode).trim(), NameAr: textOf_(e.NameAr), NameEn: textOf_(e.NameEn), Dept: textOf_(e.Dept) }; });
  return { ok: true, rows: rows, people: people, depts: depts, allTypes: APPR_TYPES, admins: adminCodes_(),
           unclassified: emps.filter(function (e) { return !clsNorm_(e.Classification); }).length };
}

/** Admin: add / change (remove = true to take the permission away). */
// ---------- push the data pack from the HR app straight into the sheet (admin only) ----------
// The HR app sends each table of the portal data pack (the same tables as the Excel pack) over this connection.
// Employees are merged by EmpCode and the login columns are never touched; the other tables are replaced
// (Payroll / MonthlyAttendance / DailyAttendance only replace the months that are in the pack, older months stay).
var SYNC_SHEETS_ = {
  Employees: { mode: 'merge' },
  Absences: { mode: 'replace' }, Leaves: { mode: 'replace' }, Performance: { mode: 'replace' }, LeaveTypes: { mode: 'replace' },
  Manpower: { mode: 'replace' }, WorkExperience: { mode: 'replace' }, Holidays: { mode: 'replace' }, WorkRules: { mode: 'replace' },
  Payroll: { mode: 'months', key: 'Month', len: 7 },
  MonthlyAttendance: { mode: 'months', key: 'Month', len: 7 },
  DailyAttendance: { mode: 'months', key: 'Day', len: 7 },
  Shifts: { mode: 'replace' }
};
var CRED_COLS_ = ['CodeHash', 'CodeSalt', 'PinHash', 'PinSalt', 'FailedAttempts', 'LockedUntil', 'ResetPin', 'CodeIssuedAt'];

function syncCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean' || v instanceof Date) return v;
  return String(v);
}
function syncPut_(sh, values) {
  // values = full table incl. header; strings get a text format so dates / numbers / formulas are never re-interpreted
  var rows = values.length, cols = values[0].length;
  var rng = sh.getRange(1, 1, rows, cols);
  rng.setNumberFormats(values.map(function (r) { return r.map(function (v) { return typeof v === 'string' ? '@' : 'General'; }); }));
  rng.setValues(values);
}
function syncSheet_(emp, q) {
  requireAdmin_(emp);
  var name = String(q.name || '').trim();
  var spec = SYNC_SHEETS_[name];
  if (!spec) throw new Error('ورقة غير مسموح بها | Sheet not allowed: ' + name);
  if (name === 'LeaveTypes' && settingText_('LEAVE_TYPES_MANUAL') === 'Yes') return { ok: true, skipped: true, added: 0, removed: 0 };
  if (name === 'DailyAttendance') { try { PropertiesService.getScriptProperties().setProperty('DAILY_DIRTY', String(Date.now())); } catch (e) {} }   // DailyIndex is rebuilt on the next attendance request
  var headers = (q.headers || []).map(function (h) { return String(h).trim(); });
  var rows = q.rows || [];
  if (name === 'DailyAttendance') {   // days older than 13 months are not kept (the attendance file has them; DailyIndex shows 400 days)
    var dc = new Date(); dc.setMonth(dc.getMonth() - DAILY_KEEP_MONTHS_);
    var dcut = Utilities.formatDate(dc, TZ_, 'yyyy-MM-dd'), di = headers.indexOf('Day');
    if (di >= 0) rows = rows.filter(function (r) { var d = String(r[di] || ''); return !d || d.slice(0, 10) >= dcut || !/^\d{4}-/.test(d); });
  }
  if (!headers.length || headers.indexOf('EmpCode') < 0 && name !== 'LeaveTypes' && name !== 'Manpower' && name !== 'Shifts' && name !== 'Holidays' && name !== 'WorkRules') throw new Error('الأعمدة ناقصة | Missing columns');
  if (spec.mode === 'merge' && CRED_COLS_.some(function (c) { return headers.indexOf(c) >= 0; })) throw new Error('الحزمة لا يجب أن تحتوي أعمدة الدخول | Pack must not contain login columns');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var result;
  try {
    var sh = ensureSheet_(name, headers);
    var vals = sh.getDataRange().getValues();
    var head = vals[0].map(function (h) { return String(h).trim(); });
    headers.forEach(function (h) { if (head.indexOf(h) < 0) head.push(h); });
    var width = head.length;
    var body = vals.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) { var x = r.slice(0, width); while (x.length < width) x.push(''); return x; });
    var map = headers.map(function (h) { return head.indexOf(h); });
    function packRow(r) { var x = []; for (var i = 0; i < width; i++) x.push(''); headers.forEach(function (h, i) { x[map[i]] = syncCell_(r[i]); }); return x; }

    if (spec.mode === 'merge') {
      var ci = head.indexOf('EmpCode'), ai = head.indexOf('Active'), pi = head.indexOf('PhotoUrl');
      var norm = function (v) { return String(v === undefined || v === null ? '' : v).trim().replace(/\.0+$/, ''); };
      var idx = {}; body.forEach(function (r, i) { idx[norm(r[ci])] = i; });
      var seen = {}, added = 0, updated = 0, deactivated = 0;
      rows.forEach(function (pr) {
        var code = norm(pr[headers.indexOf('EmpCode')]);
        if (!code) return;
        seen[code] = true;
        var nr = packRow(pr);
        if (idx[code] === undefined) { nr[ci] = code; body.push(nr); idx[code] = body.length - 1; added++; return; }
        var cur = body[idx[code]];
        headers.forEach(function (h, i) {
          if (CRED_COLS_.indexOf(h) >= 0) return;
          var c = map[i];
          if (c === pi && nr[c] === '') return;          // keep the photo link already in the sheet
          cur[c] = nr[c];
        });
        cur[ci] = code; updated++;
      });
      if (q.deactivateMissing && ai >= 0) {
        var activeNow = body.filter(function (r) { return !/^(no|false|0)$/i.test(norm(r[ai])) && r[ai] !== ''; }).length;
        if (rows.length >= activeNow * 0.5) {
          body.forEach(function (r) {
            var code = norm(r[ci]);
            if (code && !seen[code] && !/^(no|false|0)$/i.test(norm(r[ai]))) { r[ai] = 'No'; deactivated++; }
          });
        }
      }
      sh.clearContents();
      syncPut_(sh, [head].concat(body));
      result = { added: added, updated: updated, deactivated: deactivated, total: body.length };
    } else {
      var kept = body, removed = 0;
      if (q.first) {
        if (spec.mode === 'replace') { removed = body.length; kept = []; }
        else {
          var ki = head.indexOf(spec.key);
          var months = {}; (q.months || []).forEach(function (m) { months[String(m).slice(0, spec.len)] = true; });
          kept = body.filter(function (r) {
            var v = r[ki]; if (v instanceof Date) v = Utilities.formatDate(v, TZ_, 'yyyy-MM-dd');
            return !months[String(v === undefined || v === null ? '' : v).slice(0, spec.len)];
          });
          removed = body.length - kept.length;
        }
        sh.clearContents();
        syncPut_(sh, [head].concat(kept));
      }
      if (rows.length) {
        var start = Math.max(sh.getLastRow(), 1) + 1;
        var data = rows.map(packRow);
        var rg = sh.getRange(start, 1, data.length, width);
        rg.setNumberFormats(data.map(function (r) { return r.map(function (v) { return typeof v === 'string' ? '@' : 'General'; }); }));
        rg.setValues(data);
      }
      result = { added: rows.length, removed: removed };
    }
    logEvent_(String(emp.EmpCode).trim(), 'sync-sheet', name + ' ' + JSON.stringify(result));
  } finally {
    lock.releaseLock();
  }
  READ_CACHE_ = READ_CACHE_ ? {} : null;
  result.ok = true; result.name = name;
  return result;
}

function approversSave_(emp, q) {
  requireAdmin_(emp);
  var code = String(q.empCode || '').trim();
  var target = findEmp_(code);
  if (!target) throw new Error('الموظف غير موجود | Employee not found');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = ensureSheet_(SHEET_APPR, APPR_HEADERS);
    ensureCols_(SHEET_APPR, ['Scope']);
    var vals = sh.getDataRange().getValues();
    var head = vals[0].map(function (h) { return String(h).trim(); });
    var row = -1;
    for (var r = 1; r < vals.length; r++) { if (String(vals[r][head.indexOf('EmpCode')]).trim().replace(/\.0+$/, '') === code) { row = r + 1; break; } }
    if (q.remove) {
      if (row > 0) sh.getRange(row, head.indexOf('Active') + 1).setValue('No');
      logEvent_(String(emp.EmpCode).trim(), 'approver-remove', code);
      return { ok: true };
    }
    var types = (Array.isArray(q.types) ? q.types : splitList_(q.types)).filter(function (x) { return APPR_TYPES.indexOf(x) >= 0; });
    if (!types.length) throw new Error('اختار نوع طلب واحد على الأقل | Choose at least one request type');
    var depts = (Array.isArray(q.depts) ? q.depts : splitList_(q.depts)).map(function (x) { return String(x).trim(); }).filter(function (x) { return x && !/^all$/i.test(x); });
    var all = types.length === APPR_TYPES.length;
    var scl = (Array.isArray(q.scope) ? q.scope : splitList_(q.scope)).map(clsNorm_).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    var obj = { EmpCode: code, Types: all ? 'All' : types.join(','), Depts: depts.length ? depts.join(',') : 'All', Scope: scl.length === 1 ? (scl[0] === 'expat' ? 'Expat' : 'Local') : 'All', Active: 'Yes', AddedBy: String(emp.EmpCode).trim(), AddedAt: new Date().toISOString() };
    if (row > 0) head.forEach(function (h, i) { if (obj[h] !== undefined) sh.getRange(row, i + 1).setValue(cs_(obj[h])); });
    else sh.appendRow(head.map(function (h) { return obj[h] === undefined ? '' : cs_(obj[h]); }));
    logEvent_(String(emp.EmpCode).trim(), 'approver-save', code + ' ' + obj.Types + ' / ' + obj.Depts + ' / ' + obj.Scope);
    return { ok: true, scope: obj.Scope };
  } finally {
    lock.releaseLock();
  }
}

function mgrRow_(r) {
  var o = {};
  MGR_HEADERS.forEach(function (h) { o[h] = (h === 'WorkDate') ? safeIso_(r[h]) : (h === 'FromTime' || h === 'ToTime') ? timeOf_(r[h]) : (h === 'Hours' || h === 'RequiredHC') ? (r[h] === '' ? '' : num_(r[h])) : textOf_(r[h]); });
  o.Stage = stageOf_(r);
  if (textOf_(r.Kind) === 'Action') ACTION_COLS_.forEach(function (h) { o[h] = h === 'IncidentDate' || h === 'InvestigationDate' ? safeIso_(r[h]) : textOf_(r[h]); });
  o.Steps = stepsView_(r, namesMap_());
  return wdFields_(r, o);
}

function mgrMine_(emp) {
  var code = String(emp.EmpCode).trim();
  var rows = safeRead_(SHEET_MGRREQ).filter(function (r) { return String(r.EmpCode).trim() === code; }).map(mgrRow_);
  rows.sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; });
  return { ok: true, rows: rows };
}

/** Requests of the caller's direct reports that wait for (or already got) the caller's decision. */
function mgrInbox_(emp) {
  var code = String(emp.EmpCode).trim(), names = namesMap_();
  var rows = safeRead_(SHEET_MGRREQ).filter(function (r) { return inInbox_(code, r, String(r.Kind)); }).map(function (r) { return inboxFields_(code, r, String(r.Kind), mgrRow_(r), names); });
  rows.sort(function (a, b) {
    var pa = a.CanDecide || a.WithdrawPending ? 0 : 1, pb = b.CanDecide || b.WithdrawPending ? 0 : 1;
    return pa !== pb ? pa - pb : (a.SubmittedAt < b.SubmittedAt ? 1 : -1);
  });
  return { ok: true, rows: rows };
}

function mgrDecide_(emp, reqId, decision, note) { return personDecide_('MgrRequests', emp, reqId, decision, note); }

/* ---------- manager view of direct reports (read-only, never salary) ---------- */

/** The caller's active direct reports (ManagerCode == caller). */
function reportsOf_(emp) {
  var code = String(emp.EmpCode).trim();
  return readSheet_(SHEET_EMP).filter(function (r) {
    return String(r.Active || '').trim().toLowerCase() === 'yes' &&
           String(r.ManagerCode || '').trim() === code && String(r.EmpCode).trim() !== code;
  });
}

/** Returns the target employee row only if the caller is their direct manager; otherwise throws. */
function viewTarget_(emp, targetCode, silent) {
  var t = String(targetCode || '').trim();
  var hit = reportsOf_(emp).filter(function (r) { return String(r.EmpCode).trim() === t; })[0];
  if (!hit) {
    logEvent_(String(emp.EmpCode).trim(), 'view-denied', t);
    throw new Error('غير مصرح | Not authorized');
  }
  return hit;
}

function staff_(emp) {
  var list = reportsOf_(emp).map(function (r) {
    return { EmpCode: String(r.EmpCode).trim(), NameAr: textOf_(r.NameAr), NameEn: textOf_(r.NameEn),
             Position: textOf_(r.Position), PositionAr: textOf_(r.PositionAr), Dept: textOf_(r.Dept), DeptAr: textOf_(r.DeptAr) };
  });
  return { ok: true, rows: list };
}

/** Profile + leave balance of a direct report. National ID stays masked; no payroll data is read here. */
function staffMe_(emp, targetCode) {
  var t = viewTarget_(emp, targetCode);
  logEvent_(String(emp.EmpCode).trim(), 'view-staff', String(t.EmpCode).trim());
  return { ok: true, v: CODE_VERSION, profile: profileOf_(t), leave: leaveStats_(t), manager: null };
}

/** Approved leave / missions of a direct report (no reasons or notes). */
function staffLeave_(emp, targetCode) {
  var t = viewTarget_(emp, targetCode);
  var code = String(t.EmpCode).trim();
  var rows = readSheet_(SHEET_REQ).filter(function (r) {
    return String(r.EmpCode).trim() === code && (r.Type === 'Leave' || r.Type === 'Mission') && r.Status === 'Approved';
  }).map(function (r) {
    return { Type: r.Type || '', SubType: r.SubType || '', From: safeIso_(r.From), To: safeIso_(r.To), Days: num_(r.Days), Stage: 'approved' };
  });
  rows.sort(function (a, b) { return a.From < b.From ? 1 : -1; });
  return { ok: true, rows: rows };
}

/** Rows a person sees in his approvals list: waiting at him (or at someone he acts for), withdrawals he decides, and what he decided before. */
function inInbox_(code, r, type) {
  var mc = String(r.ManagerCode || '').trim();
  if (String(r.EmpCode).trim() === code) return false;
  if (mc === code) return true;
  if (stageOf_(r) === 'manager' && canActFor_(code, mc, type)) return true;
  if (wdPending_(r) && canActFor_(code, wdApprover_(r), type)) return true;
  if (String(r.DirectManager || '').trim() === code) return true;
  return histOf_(r).some(function (h) { return h.by === code || h.for === code; });
}
function inboxFields_(code, r, type, o, names) {
  var mc = String(r.ManagerCode || '').trim(), chain = chainOf_(r), cur = chain[stepOf_(r)] || { lv: 'manager' };
  o.CanDecide = o.Stage === 'manager' && canActFor_(code, mc, type) && String(r.EmpCode).trim() !== code;
  var lab = WF_LABEL_[cur.lv] || WF_LABEL_.manager;
  o.StepAr = lab[0]; o.StepEn = lab[1];
  if (o.CanDecide && mc !== code) { var n = names[mc] || {}; o.OnBehalfAr = n.ar || mc; o.OnBehalfEn = n.en || mc; }
  var wa = wdApprover_(r);
  o.WithdrawPending = wdPending_(r) && canActFor_(code, wa, type);
  if (o.WithdrawPending && wa !== code) { var w = names[wa] || {}; o.WdOnBehalfAr = w.ar || wa; o.WdOnBehalfEn = w.en || wa; }
  o.Steps = stepsView_(r, names);
  return o;
}
function team_(emp) {
  var code = String(emp.EmpCode).trim();
  if (!managerInfo_(emp).inbox) throw new Error('غير مصرح | Not authorized');
  var names = namesMap_();
  var rows = readSheet_(SHEET_REQ).filter(function (r) { return inInbox_(code, r, String(r.Type)); }).map(function (r) {
    var n = names[String(r.EmpCode).trim()] || {};
    var o = {
      ReqID: String(r.ReqID),
      SubmittedAt: String(r.SubmittedAt || ''),
      EmpCode: String(r.EmpCode).trim(),
      EmpName: n.ar || '',
      Type: r.Type || '',
      SubType: r.SubType || '',
      From: safeIso_(r.From),
      To: safeIso_(r.To),
      Hours: num_(r.Hours),
      Days: num_(r.Days),
      Reason: r.Reason || '',
      ManagerStatus: r.ManagerStatus || 'NA',
      ManagerNote: r.ManagerNote || '',
      Status: r.Status || 'Pending',
      Stage: stageOf_(r),
      PunchIn: timeOf_(r.PunchIn), PunchOut: timeOf_(r.PunchOut)
    };
    wdFields_(r, o);
    return inboxFields_(code, r, String(r.Type), o, names);
  });
  rows.sort(function (a, b) {
    var pa = a.CanDecide || a.WithdrawPending ? 0 : 1, pb = b.CanDecide || b.WithdrawPending ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.SubmittedAt < b.SubmittedAt ? 1 : -1;
  });
  return { ok: true, rows: rows };
}

function decide_(emp, reqId, decision, note) { return personDecide_('Requests', emp, reqId, decision, note); }

/* ---------- editing and withdrawing one's own requests ----------
   - no action taken yet (manager has not decided, HR has not decided): the employee may edit it or withdraw it directly
   - the manager approved and it waits for HR: the employee may ask to withdraw it; the same manager approves or rejects
     the withdrawal (if HR decides first, HR's decision stands and the withdrawal request is closed)
   - a withdrawn request keeps its row with Status = Withdrawn; it does not count in balances, limits or overlaps */
var SKIP_REQ_ID = '';                       // the request being edited, left out of the balance / overlap / limit checks
var WD_COLS_ = ['WithdrawStatus', 'WithdrawReason', 'WithdrawNote', 'WithdrawAt', 'EditedAt'];

function untouched_(r) {
  var ms = String(r.ManagerStatus || 'NA'), st = String(r.Status || 'Pending');
  return st === 'Pending' && (ms === 'Pending' || ms === 'NA') && String(r.WithdrawStatus || '') !== 'Pending' && stepOf_(r) === 0 && !histOf_(r).length;
}
/** some approval was given and the final decision is still open: the employee may ask to withdraw (decided by the direct manager) */
function askable_(r) {
  var sg = stageOf_(r);
  return (sg === 'hr' || sg === 'manager') && String(r.Status || 'Pending') === 'Pending' && !untouched_(r) && String(r.WithdrawStatus || '') !== 'Pending';
}
function wdPending_(r) { var sg = stageOf_(r); return String(r.WithdrawStatus || '') === 'Pending' && (sg === 'hr' || sg === 'manager'); }
function wdFields_(r, o) {
  var sg = stageOf_(r), ws = String(r.WithdrawStatus || '');
  o.WithdrawStatus = ws; o.WithdrawReason = textOf_(r.WithdrawReason); o.WithdrawNote = textOf_(r.WithdrawNote); o.EditedAt = textOf_(r.EditedAt);
  o.WithdrawPending = wdPending_(r);
  o.Attachments = attList_(r).map(function (a) { return { id: a.id, name: a.name, size: a.size }; });
  o.Rule = r.Type === 'Leave' ? leaveRuleOf_(String(r.SubType)) : '';
  o.CanEdit = untouched_(r);
  o.CanWithdraw = untouched_(r);
  o.CanAskWithdraw = askable_(r);
  return o;
}
function ensureCols_(sheetName, cols) {
  var sh = sheetOrThrow_(sheetName);
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  cols.forEach(function (c) { if (head.indexOf(c) < 0) { sh.getRange(1, head.length + 1).setValue(c); head.push(c); } });
  READ_CACHE_ = READ_CACHE_ ? {} : null;
  return sh;
}
function updateRowIn_(sheetName, reqId, changes) {
  var sh = ensureCols_(sheetName, Object.keys(changes));
  var vals = sh.getDataRange().getValues();
  var head = vals[0].map(function (h) { return String(h).trim(); }), idCol = head.indexOf('ReqID');
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][idCol]) !== String(reqId)) continue;
    Object.keys(changes).forEach(function (k) { sh.getRange(r + 1, head.indexOf(k) + 1).setValue(cs_(changes[k])); });
    READ_CACHE_ = READ_CACHE_ ? {} : null;
    return;
  }
  throw new Error('الطلب غير موجود | Request not found');
}
function ownReq_(emp, source, reqId) {
  if (source !== 'Requests' && source !== 'MgrRequests') throw new Error('الطلب غير موجود | Request not found');
  var hit = (source === 'Requests' ? readSheet_(SHEET_REQ) : safeRead_(SHEET_MGRREQ)).filter(function (r) { return String(r.ReqID) === String(reqId || ''); })[0];
  if (!hit || String(hit.EmpCode).trim() !== String(emp.EmpCode).trim()) throw new Error('الطلب غير موجود | Request not found');
  return hit;
}
var ACTED_MSG_ = 'الطلب اتاخد فيه إجراء بالفعل، مينفعش يتعدّل أو يتسحب | Action was already taken on this request; it can no longer be edited or withdrawn';

function reqEdit_(emp, source, reqId, q) {
  var code = String(emp.EmpCode).trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var hit = ownReq_(emp, source, reqId);
    if (!untouched_(hit)) throw new Error(ACTED_MSG_);
    SKIP_REQ_ID = String(hit.ReqID);
    var changes, kindName;
    try {
      if (source === 'Requests') {
        var row = prepareReq_(emp, q).row;
        if ((row.Type === 'Letter') !== (String(hit.Type) === 'Letter')) throw new Error('مينفعش تغيّر خطاب HR لنوع تاني أو العكس، اسحب الطلب وقدّم جديد | A letter cannot be changed to another type (or back); withdraw it and submit a new one');
        changes = { Type: row.Type, SubType: row.SubType, From: row.From, To: row.To, Hours: row.Hours, Days: row.Days, Reason: row.Reason };
        if (row.Type === 'MissingPunch') { changes.PunchIn = row.PunchIn; changes.PunchOut = row.PunchOut; }
        if ((row.Type === 'Experience') !== (String(hit.Type) === 'Experience')) throw new Error('مينفعش تغيّر نوع الطلب، اسحبه وقدّم جديد | The request type cannot be changed; withdraw it and submit a new one');
        if ((row.Type === 'Profile') !== (String(hit.Type) === 'Profile')) throw new Error('مينفعش تغيّر نوع الطلب، اسحبه وقدّم جديد | The request type cannot be changed; withdraw it and submit a new one');
        if (row.Type === 'Profile') { ensureCols_(SHEET_REQ, PROF_COLS_); changes.ProfChanges = row.ProfChanges; }
        if (row.Type === 'Experience') { ensureCols_(SHEET_REQ, EXP_COLS_); changes.ExpEmployer = row.ExpEmployer; changes.ExpPosition = row.ExpPosition; changes.ExpOld = row.ExpOld || ''; }
        if ((row.Type === 'MissingPunch') !== (String(hit.Type) === 'MissingPunch')) throw new Error('مينفعش تغيّر نوع الطلب، اسحبه وقدّم جديد | The request type cannot be changed; withdraw it and submit a new one');
        kindName = typeNames_(row.Type);
      } else {
        var mr = prepareMgr_(emp, q).row;
        if (mr.Kind !== String(hit.Kind)) throw new Error('مينفعش تغيّر نوع الطلب، اسحبه وقدّم جديد | The request type cannot be changed; withdraw it and submit a new one');
        changes = {};
        ['Details', 'Position', 'Section', 'Unit', 'Grade', 'PositionCode', 'RequiredHC', 'Reason', 'WorkDate', 'FromTime', 'ToTime', 'Hours', 'Employees', 'EmployeeNames'].concat(mr.Kind === 'Action' ? ACTION_COLS_.filter(function (k) { return k !== 'Attachments'; }) : [])
          .forEach(function (k) { if (mr[k] !== undefined) changes[k] = mr[k]; });
        kindName = typeNames_(mr.Kind);
      }
    } finally { SKIP_REQ_ID = ''; }
    changes.EditedAt = new Date().toISOString();
    updateRowIn_(source, hit.ReqID, changes);
    logEvent_(code, 'edit-request', source + ':' + hit.ReqID);
    if (String(hit.ManagerStatus || '') === 'Pending' && String(hit.ManagerCode || '').trim()) {
      var who = textOf_(emp.NameAr) || textOf_(emp.NameEn);
      notify_(String(hit.ManagerCode).trim(), 'request-edited', String(hit.ReqID), who + ' عدّل طلب ' + kindName[0] + ' اللي منتظر قرارك', (textOf_(emp.NameEn) || who) + ' edited the ' + kindName[1] + ' request that is waiting for your decision');
    }
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function reqWithdraw_(emp, source, reqId, reason) {
  var code = String(emp.EmpCode).trim();
  reason = String(reason || '').trim();
  if (reason.length > 300) throw new Error('السبب طويل، اختصره | The reason is too long, shorten it');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  var out;
  try {
    var hit = ownReq_(emp, source, reqId), now = new Date().toISOString();
    var tn = typeNames_(source === 'Requests' ? hit.Type : hit.Kind), who = textOf_(emp.NameAr) || textOf_(emp.NameEn), whoEn = textOf_(emp.NameEn) || who;
    var approver = wdApprover_(hit);
    var askable = askable_(hit);
    if (approver === code) approver = '';
    if (untouched_(hit) || (askable && (!approver || !findEmp_(approver)))) {
      updateRowIn_(source, hit.ReqID, { Status: 'Withdrawn', WithdrawStatus: 'Direct', WithdrawReason: reason, WithdrawAt: now });
      logEvent_(code, 'withdraw', source + ':' + hit.ReqID);
      if (String(hit.ManagerStatus || '') === 'Pending' && String(hit.ManagerCode || '').trim()) notify_(String(hit.ManagerCode).trim(), 'request-withdrawn', String(hit.ReqID), who + ' سحب طلب ' + tn[0] + ' اللي كان منتظر قرارك', whoEn + ' withdrew the ' + tn[1] + ' request that was waiting for your decision');
      out = { ok: true, withdrawn: true };
    } else if (askable) {
      if (reason.length < 3) throw new Error('اكتب سبب طلب السحب | Write the reason for the withdrawal');
      updateRowIn_(source, hit.ReqID, { WithdrawStatus: 'Pending', WithdrawReason: reason, WithdrawNote: '', WithdrawAt: now });
      logEvent_(code, 'withdraw-ask', source + ':' + hit.ReqID + ' -> ' + approver);
      notify_(approver, 'withdraw-ask', String(hit.ReqID), who + ' عاوز يسحب طلب ' + tn[0] + ' اللي وافقت عليه، وينتظر موافقتك', whoEn + ' asks to withdraw the ' + tn[1] + ' request you approved; waiting for your decision');
      out = { ok: true, asked: true };
    } else if (String(hit.WithdrawStatus || '') === 'Pending') {
      throw new Error('طلب السحب لسه منتظر موافقة المدير | The withdrawal is still waiting for the manager');
    } else {
      throw new Error('الطلب اتبتّ فيه نهائيًا، مينفعش يتسحب | The request has a final decision and cannot be withdrawn');
    }
  } finally {
    lock.releaseLock();
  }
  return out;
}

function withdrawDecide_(emp, source, reqId, decision, note) {
  var code = String(emp.EmpCode).trim();
  decision = String(decision || '');
  if (decision !== 'Approved' && decision !== 'Rejected') throw new Error('القرار غير صحيح | Invalid decision');
  note = String(note || '').trim();
  if (note.length > 300) throw new Error('الملاحظة طويلة، اختصرها | The note is too long, shorten it');
  if (decision === 'Rejected' && note.length < 3) throw new Error('اكتب سبب الرفض | Write the reason for rejection');
  if (source !== 'Requests' && source !== 'MgrRequests') throw new Error('الطلب غير موجود | Request not found');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var hit = (source === 'Requests' ? readSheet_(SHEET_REQ) : safeRead_(SHEET_MGRREQ)).filter(function (r) { return String(r.ReqID) === String(reqId || ''); })[0];
    if (!hit || !canActFor_(code, wdApprover_(hit), source === 'Requests' ? String(hit.Type) : String(hit.Kind))) throw new Error('الطلب غير موجود | Request not found');
    if (String(hit.WithdrawStatus || '') !== 'Pending') throw new Error('مفيش طلب سحب منتظر على الطلب ده | There is no pending withdrawal on this request');
    if (String(hit.Status || 'Pending') !== 'Pending' || ['hr', 'manager'].indexOf(stageOf_(hit)) < 0) {
      updateRowIn_(source, hit.ReqID, { WithdrawStatus: 'Closed' });
      throw new Error('HR خد قراره النهائي في الطلب قبل كده، فطلب السحب اتقفل | HR already gave the final decision, so the withdrawal was closed');
    }
    var tn = typeNames_(source === 'Requests' ? hit.Type : hit.Kind);
    if (decision === 'Approved') updateRowIn_(source, hit.ReqID, { Status: 'Withdrawn', WithdrawStatus: 'Approved', WithdrawNote: note });
    else updateRowIn_(source, hit.ReqID, { WithdrawStatus: 'Rejected', WithdrawNote: note });
    logEvent_(code, 'withdraw-' + decision.toLowerCase(), source + ':' + hit.ReqID + ' for ' + String(hit.EmpCode).trim());
    notify_(String(hit.EmpCode).trim(), 'withdraw-' + decision.toLowerCase(), String(hit.ReqID),
      decision === 'Approved' ? 'وافق مديرك على سحب طلب ' + tn[0] + '، والطلب اتسحب' : 'رفض مديرك سحب طلب ' + tn[0] + '، والطلب مكمّل في مسار الموافقات: ' + note,
      decision === 'Approved' ? 'Your manager approved withdrawing your ' + tn[1] + ' request; it was withdrawn' : 'Your manager rejected withdrawing your ' + tn[1] + ' request; it continues through the approvals: ' + note);
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/* ---------- sick-leave documents ----------
   Files go to a Drive folder that only the sheet owner sees; the portal and the HR app get them through the service
   (the employee, their manager and HR approvers in scope), so nothing is shared by link. */
function attList_(r) { try { var a = JSON.parse(String(r.Attachments || '[]')); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function sickFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = SICK_FOLDER_ID || props.getProperty('SICK_FOLDER_ID') || '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var f = DriveApp.createFolder('FlexPET Sick Leave Documents');
  props.setProperty('SICK_FOLDER_ID', f.getId());
  return f;
}
function expFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('EXP_FOLDER_ID') || '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var f = DriveApp.createFolder('FlexPET Experience Documents');
  props.setProperty('EXP_FOLDER_ID', f.getId());
  return f;
}
function reqAttach_(emp, reqId, file) {
  var code = String(emp.EmpCode).trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var hit = ownReq_(emp, 'Requests', reqId);
    var isExp = hit.Type === 'Experience' || hit.Type === 'Profile', isProf = hit.Type === 'Profile';
    if (!isExp && (hit.Type !== 'Leave' || !/^(sick|paternity)$/.test(leaveRuleOf_(String(hit.SubType))))) throw new Error('المستندات للإجازة المرضية وإجازة الأبوة والخبرة السابقة وتعديل البيانات بس | Documents are for sick leave, paternity leave, previous experience and data changes only');
    if (!untouched_(hit)) throw new Error(ACTED_MSG_);
    var list = attList_(hit), maxF = isExp ? EXP_MAX_FILES : SICK_MAX_FILES;
    if (list.length >= maxF) throw new Error('الحد الأقصى ' + maxF + ' ملفات | At most ' + maxF + ' files');
    var mime = String(file.mime || '').toLowerCase();
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime) && mime !== 'application/pdf') throw new Error('الملف لازم يكون صورة أو PDF | The file must be an image or a PDF');
    var bytes = Utilities.base64Decode(String(file.data || ''));
    if (!bytes.length) throw new Error('الملف فاضي | The file is empty');
    if (bytes.length > SICK_MAX_BYTES) throw new Error('حجم الملف أكبر من ' + Math.round(SICK_MAX_BYTES / 1048576) + ' ميجا | The file is larger than ' + Math.round(SICK_MAX_BYTES / 1048576) + ' MB');
    var name = String(file.name || 'document').replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 80);
    if (isExp) ensureCols_(SHEET_REQ, ['Attachments']);
    var f = (isProf ? profFolder_() : isExp ? expFolder_() : sickFolder_()).createFile(Utilities.newBlob(bytes, mime, code + '_' + hit.ReqID + '_' + (list.length + 1) + '_' + name));
    list.push({ id: f.getId(), name: name, mime: mime, size: bytes.length, at: new Date().toISOString() });
    updateRowIn_(SHEET_REQ, hit.ReqID, { Attachments: JSON.stringify(list) });
    logEvent_(code, 'attach', hit.ReqID + ' ' + name);
    return { ok: true, files: list.map(function (a) { return { id: a.id, name: a.name, size: a.size }; }) };
  } finally {
    lock.releaseLock();
  }
}
function reqFile_(emp, source, reqId, fileId) {
  if (source === 'MgrRequests') return mgrFile_(emp, reqId, fileId);
  var code = String(emp.EmpCode).trim();
  var hit = readSheet_(SHEET_REQ).filter(function (r) { return String(r.ReqID) === String(reqId || ''); })[0];
  if (!hit) throw new Error('الطلب غير موجود | Request not found');
  var a = attList_(hit).filter(function (x) { return x.id === String(fileId || ''); })[0];
  if (!a) throw new Error('الملف غير موجود | File not found');
  var owner = String(hit.EmpCode).trim() === code, mgr = String(hit.ManagerCode || '').trim() === code, hr = false;
  if (!owner && !mgr) {
    var sc = approverScope_(emp), e = findEmpAny_(String(hit.EmpCode).trim());
    hr = sc.approver && scopeAllows_(sc, String(hit.Type), e ? textOf_(e.Dept) : '', e ? clsNorm_(e.Classification) : '');
  }
  if (!owner && !mgr && !hr) throw new Error('غير مصرح | Not authorized');
  var blob = DriveApp.getFileById(a.id).getBlob();
  logEvent_(code, 'view-attachment', hit.ReqID + ' ' + a.name);
  return { ok: true, name: a.name, mime: a.mime, data: Utilities.base64Encode(blob.getBytes()) };
}
function findEmpAny_(c) { return readSheet_(SHEET_EMP).filter(function (r) { return String(r.EmpCode).trim() === c; })[0] || null; }

function updateReq_(reqId, changes) {
  var sh = sheetOrThrow_(SHEET_REQ);
  var vals = sh.getDataRange().getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var idCol = headers.indexOf('ReqID');
  Object.keys(changes).forEach(function (k) {
    if (headers.indexOf(k) < 0) throw new Error('عمود ناقص في Requests | Missing column in Requests: ' + k);
  });
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][idCol]) !== String(reqId)) continue;
    Object.keys(changes).forEach(function (k) {
      sh.getRange(r + 1, headers.indexOf(k) + 1).setValue(cs_(changes[k]));
    });
    return;
  }
  throw new Error('الطلب غير موجود | Request not found');
}

function requireCols_(sheetName, cols) {
  var sh = sheetOrThrow_(sheetName);
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  cols.forEach(function (c) { if (headers.indexOf(c) < 0) throw new Error('عمود ناقص في ' + sheetName + ' | Missing column in ' + sheetName + ': ' + c); });
}

/* ---------- leave helpers ---------- */

/* ---------- missing punch ----------
   Days of the payroll period (26th of the previous month to the 25th) where the employee has no first-in or no last-out
   in DailyAttendance (rest days, holidays, leave and missions are left out). During the 26th and 27th the previous period
   is still open. At most MP_PER_PERIOD requests per payroll period. */
var MP_PER_PERIOD = 3;
var MP_GRACE_DAY = 27;
var MP_SKIP_STATUS_ = /rest|off|holiday|leave|mission|vacation|weekend|راحة|إجازة|اجازة|عطلة|مأمورية/i;
function periodKey_(iso) { var y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10); if (d >= 26) { m++; if (m > 12) { m = 1; y++; } } return y + '-' + ('0' + m).slice(-2); }
function periodStart_(key) { var y = +key.slice(0, 4), m = +key.slice(5, 7) - 1; if (m < 1) { m = 12; y--; } return y + '-' + ('0' + m).slice(-2) + '-26'; }
function prevKey_(key) { var y = +key.slice(0, 4), m = +key.slice(5, 7) - 1; if (m < 1) { m = 12; y--; } return y + '-' + ('0' + m).slice(-2); }
function mpActive_(r) { return r.Type === 'MissingPunch' && r.Status !== 'Rejected' && r.Status !== 'Withdrawn' && String(r.ManagerStatus || '') !== 'Rejected'; }
function periodUsedMp_(emp, key) {
  var code = String(emp.EmpCode).trim();
  return readSheet_(SHEET_REQ).filter(function (r) { return String(r.EmpCode).trim() === code && mpActive_(r) && String(r.ReqID) !== SKIP_REQ_ID && periodKey_(safeIso_(r.From)) === key; }).length;
}
function missingDays_(emp, exclude) {
  var code = String(emp.EmpCode).trim(), today = todayIso_(), cur = periodKey_(today);
  var from = +today.slice(8, 10) >= 26 && +today.slice(8, 10) <= MP_GRACE_DAY ? periodStart_(prevKey_(cur)) : periodStart_(cur);
  var taken = {};
  readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() === code && mpActive_(r) && String(r.ReqID) !== String(exclude || '')) taken[safeIso_(r.From)] = true;
  });
  var days = safeRead_(SHEET_DAILY).filter(function (r) { return String(r.EmpCode).trim() === code; }).map(function (r) {
    var d = safeIso_(r.Day), i = timeOf_(r.FirstIn), o = timeOf_(r.LastOut);
    return { Day: d, Shift: textOf_(r.Shift), In: i, Out: o, Status: textOf_(r.Status), Missing: !i && !o ? 'Both' : !i ? 'In' : !o ? 'Out' : '' };
  }).filter(function (x) {
    return x.Day && x.Missing && x.Day >= from && x.Day <= today && !taken[x.Day] && !MP_SKIP_STATUS_.test(x.Status);
  }).sort(function (a, b) { return a.Day < b.Day ? 1 : -1; });
  var used = 0;
  readSheet_(SHEET_REQ).forEach(function (r) { if (String(r.EmpCode).trim() === code && mpActive_(r) && String(r.ReqID) !== String(exclude || '') && periodKey_(safeIso_(r.From)) === cur) used++; });
  return { ok: true, days: days, used: used, limit: MP_PER_PERIOD, from: from, to: today };
}

function todayIso_() { return Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd'); }
/** 'annual' | 'casual' | 'sick' | 'unpaid' | '' from a leave type (its code or its Arabic name). */
function leaveRule_(def) {
  var t = String((def && def.Type) || def || '').toLowerCase(), a = String((def && def.NameAr) || '');
  if (/casual/.test(t) || /عارض/.test(a)) return 'casual';
  if (/sick/.test(t) || /مرض/.test(a)) return 'sick';
  if (/unpaid|without pay/.test(t) || /بدون (مرتب|أجر|اجر)/.test(a)) return 'unpaid';
  if (/annual/.test(t) || /اعتياد|سنوي/.test(a)) return 'annual';
  if (/compensat/.test(t) || /تعويض/.test(a)) return 'comp';
  if (/paternity/.test(t) || /أبوة|ابوة|ابوه|أبوه/.test(a)) return 'paternity';
  if (/maternity/.test(t) || /وضع|أمومة|امومة/.test(a)) return 'maternity';
  if (/hajj|pilgrim/.test(t) || /حج/.test(a)) return 'hajj';
  if (/bereave|death|condolence/.test(t) || /وفاة|وفاه/.test(a)) return 'bereavement';
  return '';
}
function leaveRuleOf_(sub) {
  var def = leaveTypes_().filter(function (t) { return t.Type === sub; })[0];
  return leaveRule_(def || { Type: sub });
}
/** Casual-leave days of the year (approved + pending, withdrawn / rejected left out). */
function casualUsed_(emp, year) {
  var code = String(emp.EmpCode).trim(), used = 0, casual = {};
  // HR's count (Leave Balance page) up to AnnualAsOf, plus the portal casual leaves after that date
  var asOf = safeIso_(emp.AnnualAsOf), hrUsed = emp.CasualUsed;
  var useHr = asOf && asOf.slice(0, 4) === year && hrUsed !== '' && hrUsed != null && isFinite(Number(hrUsed));
  if (useHr) used = Number(hrUsed);
  leaveTypes_().forEach(function (t) { if (t.Kind === 'Leave' && leaveRule_(t) === 'casual') casual[t.Type] = true; });
  readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || r.Type !== 'Leave' || !(casual[String(r.SubType)] || leaveRule_(String(r.SubType)) === 'casual')) return;
    if (r.Status === 'Rejected' || r.Status === 'Withdrawn' || String(r.ReqID) === SKIP_REQ_ID) return;
    var rf = safeIso_(r.From);
    if (rf.slice(0, 4) === year && (!useHr || rf > asOf)) used += num_(r.Days);
  });
  return used;
}

function leaveStats_(emp) {
  var code = String(emp.EmpCode).trim();
  var entitlement = num_(emp.LeaveEntitlement);
  var taken = 0, pending = 0;
  var deducts = { Annual: true };   // 'Annual' = requests made before the full type list
  leaveTypes_().forEach(function (t) { if (t.DeductsAnnual || (t.Kind === 'Leave' && leaveRule_(t) === 'casual')) deducts[t.Type] = true; });
  /* The balance comes from the Leave Balance page of the HR app when it was pushed (Employees: AnnualBalance, AnnualAsOf):
     it already counts every leave recorded in the attendance file up to AnnualAsOf, so only portal leaves approved after
     that date are taken off it. Without it: LeaveEntitlement minus the approved portal leaves of the current leave year. */
  var bal = annualFromHr_(emp), yearStart = safeIso_(emp.LeaveYearStart) || (todayIso_().slice(0, 4) + '-01-01'), after = 0;
  readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || r.Type !== 'Leave' || !deducts[String(r.SubType)] || String(r.ReqID) === SKIP_REQ_ID) return;
    var rf = safeIso_(r.From);
    if (r.Status === 'Approved') { if (bal ? (!bal.asOf || rf > bal.asOf) : rf >= yearStart) after += num_(r.Days); }
    if (r.Status === 'Pending' || !r.Status) pending += num_(r.Days);
  });
  var balance = bal ? Math.round((bal.balance - after) * 100) / 100 : entitlement - after;
  taken = Math.max(0, Math.round((entitlement - balance) * 100) / 100);
  var cu = casualUsed_(emp, todayIso_().slice(0, 4));
  return { entitlement: entitlement, taken: taken, balance: balance, pendingAnnual: pending, asOf: bal ? bal.asOf : '',
           casualLimit: CASUAL_YEAR_MAX, casualUsed: cu, casualLeft: Math.max(0, CASUAL_YEAR_MAX - cu), comp: compStats_(emp) };
}
function annualFromHr_(emp) {
  var raw = emp.AnnualBalance;
  if (raw === '' || raw == null || !isFinite(Number(raw))) return null;
  return { balance: Number(raw), asOf: safeIso_(emp.AnnualAsOf) };
}
/** Compensatory days: the balance comes from the Compensatory Leave page of the HR app (Employees: CompBalance, CompAsOf).
 *  Approved requests dated after CompAsOf and pending requests are taken off it (older ones are already counted in the balance). */
function compStats_(emp) {
  var raw = emp.CompBalance, has = raw !== '' && raw != null && isFinite(Number(raw));
  var balance = has ? Number(raw) : 0, asOf = safeIso_(emp.CompAsOf), code = String(emp.EmpCode).trim(), used = 0, pending = 0, comp = {};
  leaveTypes_().forEach(function (t) { if (t.Kind === 'Leave' && leaveRule_(t) === 'comp') comp[t.Type] = true; });
  if (has) readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || r.Type !== 'Leave' || !(comp[String(r.SubType)] || leaveRule_(String(r.SubType)) === 'comp')) return;
    if (String(r.ReqID) === SKIP_REQ_ID) return;
    if (r.Status === 'Pending' || !r.Status) pending += num_(r.Days);
    else if (r.Status === 'Approved' && (!asOf || safeIso_(r.From) > asOf)) used += num_(r.Days);
  });
  return { has: has, balance: balance, asOf: asOf, used: used, pending: pending, available: Math.max(0, Math.round((balance - used - pending) * 100) / 100) };
}

function countPending_(emp) {
  var code = String(emp.EmpCode).trim();
  return readSheet_(SHEET_REQ).filter(function (r) {
    return String(r.EmpCode).trim() === code && String(r.ReqID) !== SKIP_REQ_ID && (r.Status === 'Pending' || !r.Status);
  }).length;
}

function overlapCheck_(emp, from, to) {
  var code = String(emp.EmpCode).trim();
  readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || (r.Type !== 'Leave' && r.Type !== 'Mission')) return;
    if (r.Status === 'Rejected' || r.Status === 'Withdrawn' || String(r.ReqID) === SKIP_REQ_ID) return;
    var rf = safeIso_(r.From), rt = safeIso_(r.To);
    if (rf && rt && from <= rt && to >= rf) throw new Error('يوجد طلب إجازة في نفس الفترة | There is already a leave request in the same period');
  });
  // leaves and missions recorded by HR in the attendance file (paper forms) count too
  var hit = recordedLeaves_(code).filter(function (r) { return from <= r.To && to >= r.From; })[0];
  if (hit) throw new Error('مسجّل لك ' + hit.Type + ' من ' + hit.From + ' لـ ' + hit.To + ' في ملف الحضور | You already have ' + hit.Type + ' recorded from ' + hit.From + ' to ' + hit.To + ' in the attendance file');
}
/** Leaves and missions of the employee from the attendance file (Leaves tab exported by the HR app). */
function recordedLeaves_(code) {
  return safeRead_(SHEET_LEAVES).filter(function (r) { return String(r.EmpCode).trim().replace(/\.0+$/, '') === code; }).map(function (r) {
    var f = safeIso_(r.From), t = safeIso_(r.To) || f;
    return { Type: textOf_(r.Type), From: f, To: t };
  }).filter(function (r) { return r.From; });
}
/** How many times the employee took a leave of this rule during the whole service (portal requests + the attendance file). */
function leaveCountEver_(emp, rule) {
  var code = codeOf_(emp), ranges = [];
  readSheet_(SHEET_REQ).concat(safeRead_(SHEET_REQ + ' Archive')).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || r.Type !== 'Leave' || r.Status === 'Rejected' || r.Status === 'Withdrawn' || String(r.ReqID) === SKIP_REQ_ID) return;
    if (leaveRule_(String(r.SubType)) === rule) ranges.push([safeIso_(r.From), safeIso_(r.To)]);
  });
  recordedLeaves_(code).forEach(function (r) {
    if (leaveRule_(r.Type) !== rule) return;
    if (!ranges.some(function (x) { return r.From <= x[1] && r.To >= x[0]; })) ranges.push([r.From, r.To]);   // the same leave is counted once
  });
  return ranges.length;
}
/** An approved or pending leave (not a mission) on this day: portal request or attendance file. */
function onLeaveDay_(emp, day) {
  var code = codeOf_(emp);
  var req = readSheet_(SHEET_REQ).some(function (r) {
    return String(r.EmpCode).trim() === code && r.Type === 'Leave' && r.Status !== 'Rejected' && r.Status !== 'Withdrawn' && String(r.ReqID) !== SKIP_REQ_ID &&
      safeIso_(r.From) <= day && safeIso_(r.To) >= day;
  });
  return req || recordedLeaves_(code).some(function (r) { return !/mission|training|مأمورية|تدريب/i.test(r.Type) && r.From <= day && r.To >= day; });
}

function usedThisYear_(emp, sub, year) {
  var code = String(emp.EmpCode).trim(), used = 0;
  readSheet_(SHEET_REQ).forEach(function (r) {
    if (String(r.EmpCode).trim() !== code || String(r.SubType) !== sub || r.Status === 'Rejected' || r.Status === 'Withdrawn' || String(r.ReqID) === SKIP_REQ_ID) return;
    if (safeIso_(r.From).slice(0, 4) === year) used += num_(r.Days);
  });
  return used;
}

/** Leave / mission / permission types: the LeaveTypes tab if it has rows, otherwise the HR app defaults.
 *  LeaveTypes columns: Type | NameAr | Kind (Leave / Mission / Permission) | DeductsAnnual (Yes/No) | YearlyLimit */
function leaveTypes_() {
  var all = safeRead_(SHEET_TYPES);
  var rows = all.filter(function (r) { return textOf_(r.Type) && !/^(no|n|false|0|لا)$/i.test(textOf_(r.Active)); });
  if (!rows.length) return DEFAULT_LEAVE_TYPES_;
  /* paternity leave is built in: added when the LeaveTypes tab does not list it (a row with Active = No still turns it off) */
  var hasPat = all.some(function (r) { return leaveRule_({ Type: textOf_(r.Type), NameAr: textOf_(r.NameAr) }) === 'paternity'; });
  if (!hasPat) rows = rows.concat([{ Type: 'Paternity Leave', NameAr: 'إجازة أبوة', Kind: 'Leave', DeductsAnnual: 'No', YearlyLimit: 0 }]);
  return rows.map(function (r) {
    var kind = textOf_(r.Kind).toLowerCase();
    kind = kind === 'permission' ? 'Permission' : kind === 'mission' ? 'Mission' : 'Leave';
    return {
      Type: textOf_(r.Type),
      NameAr: textOf_(r.NameAr),
      Kind: kind,
      DeductsAnnual: kind === 'Leave' && /^(yes|y|true|1|نعم)$/i.test(textOf_(r.DeductsAnnual)),
      YearlyLimit: num_(r.YearlyLimit)
    };
  });
}

/* ---------- sheet access ---------- */

function findEmp_(code) {
  var found = readSheet_(SHEET_EMP).filter(function (r) {
    return String(r.EmpCode).trim() === String(code).trim() && String(r.Active || '').trim().toLowerCase() === 'yes';
  });
  return found.length === 1 ? found[0] : null;
}

function updateEmp_(code, changes) {
  var sh = sheetOrThrow_(SHEET_EMP);
  var vals = sh.getDataRange().getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var codeCol = headers.indexOf('EmpCode');
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][codeCol]).trim() !== String(code).trim()) continue;
    Object.keys(changes).forEach(function (k) {
      var c = headers.indexOf(k);
      if (c < 0) throw new Error('عمود غير موجود في Employees | Missing column in Employees: ' + k);
      sh.getRange(r + 1, c + 1).setValue(cs_(changes[k]));
    });
    return;
  }
  throw new Error('الموظف غير موجود | Employee not found');
}

function readSheet_(name) {
  var vals;
  if (READ_CACHE_ && READ_CACHE_[name]) vals = READ_CACHE_[name];
  else {
    vals = sheetOrThrow_(name).getDataRange().getValues();
    if (READ_CACHE_) READ_CACHE_[name] = vals;
  }
  if (vals.length < 2) return [];
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  return vals.slice(1).filter(function (r) {
    return r.join('') !== '';
  }).map(function (r) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}

/** A text that starts with = + - or @ is stored as plain text (a leading apostrophe), never as a formula: employees type these texts. */
function cs_(v) {
  return typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function appendObj_(name, obj) {
  READ_CACHE_ = READ_CACHE_ ? {} : null;
  var sh = sheetOrThrow_(name);
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  sh.appendRow(headers.map(function (h) { return obj[h] === undefined ? '' : cs_(obj[h]); }));
}

/** At most 20 log lines a minute for one kind of failed sign-in, so nobody can flood the Log tab from outside. */
function logBudget_(kind) {
  try {
    var c = CacheService.getScriptCache(), k = 'logb:' + kind + ':' + Math.floor(Date.now() / 60000), n = Number(c.get(k)) || 0;
    if (n >= 20) return false;
    c.put(k, String(n + 1), 120);
  } catch (e) {}
  return true;
}
function logEvent_(code, action, detail) {
  try {
    appendObj_(SHEET_LOG, { Timestamp: new Date().toISOString(), EmpCode: code, Action: action, Detail: detail || '' });
  } catch (e) { /* logging must never break the portal */ }
}

function sheetOrThrow_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('الورقة غير موجودة | Sheet not found: ' + name);
  return sh;
}

/* ---------- hashing ---------- */

function hashValue_(salt, value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + ':' + String(value), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { var h = (b < 0 ? b + 256 : b).toString(16); return h.length < 2 ? '0' + h : h; }).join('');
}

function verifyHash_(value, salt, stored) {
  if (!salt || !stored) return false;
  return hashValue_(salt, value) === String(stored);
}

/* PINs: "v2$" + HMAC-SHA256 repeated PIN_ROUNDS times with a secret key kept in the Script properties (PIN_PEPPER), never in
   the sheet. A copy of the sheet alone is not enough to try every 6-digit PIN. Never delete PIN_PEPPER: every PIN stops working
   (employees would need an HR reset). */
var PIN_ROUNDS = 64;
function pinPepper_() {
  var props = PropertiesService.getScriptProperties(), p = props.getProperty('PIN_PEPPER');
  if (!p) {
    var lock = LockService.getScriptLock(); lock.waitLock(10000);
    try { p = props.getProperty('PIN_PEPPER'); if (!p) { p = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('PIN_PEPPER', p); } }
    finally { lock.releaseLock(); }
  }
  return p;
}
function pinHash_(salt, pin) {
  var key = pinPepper_(), h = String(salt) + ':' + String(pin);
  for (var i = 0; i < PIN_ROUNDS; i++) {
    h = Utilities.computeHmacSha256Signature(h, key).map(function (b) { var x = (b < 0 ? b + 256 : b).toString(16); return x.length < 2 ? '0' + x : x; }).join('');
  }
  return 'v2$' + h;
}
function verifyPin_(pin, salt, stored) {
  stored = String(stored || '');
  if (!salt || !stored) return false;
  return stored.indexOf('v2$') === 0 ? pinHash_(salt, pin) === stored : hashValue_(salt, pin) === stored;
}

/* ---------- dates and numbers ---------- */

function isoDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ_, 'yyyy-MM-dd');
  var s = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error('التاريخ لازم يكون بالشكل YYYY-MM-DD | Date must be YYYY-MM-DD');
  return s;
}

function safeIso_(v) {
  if (v === '' || v === null || v === undefined) return '';
  try { return isoDate_(v); } catch (e) { return ''; }
}

function isoMonth_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ_, 'yyyy-MM');
  return String(v || '').trim().slice(0, 7);
}

function dateMs_(v) {
  if (v === '' || v === null || v === undefined) return 0;
  if (v instanceof Date) return v.getTime();
  var t = Date.parse(String(v));
  return isNaN(t) ? 0 : t;
}

function daysBetween_(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/* ---------- leave days: rest days and official holidays are not counted ----------
   Same rules as the attendance engine of the HR app:
   - a day in an approved monthly roster: holiday or OFF = not counted
   - General schedule: official holidays and the employee's days off (Employees > DaysOff, else WorkRules > GeneralDaysOff)
     are not counted; the last Saturday of the month is a working day when WorkRules > LastSaturdayWorking = Yes
   - General Flexible: official holidays are not counted (its rest days move from week to week)
   - Rotating and other schedules without a roster: every day counts (the HR app takes rest days out when it processes attendance)
   Maternity and Hajj leave are counted in calendar days. */
var WR_ = null;
var DOW_NAMES_ = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, 'الأحد': 0, 'الاحد': 0, 'الاثنين': 1, 'الإثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3, 'الاربعاء': 3, 'الخميس': 4, 'الجمعة': 5, 'السبت': 6 };
function dowList_(v) {
  var out = {};
  String(v || '').split(/[,،;\/ ]+/).forEach(function (x) { var k = x.trim().toLowerCase(); k = DOW_NAMES_[k] !== undefined ? k : k.slice(0, 3); if (DOW_NAMES_[k] !== undefined) out[DOW_NAMES_[k]] = 1; });
  return out;
}
function workRules_() {
  if (WR_) return WR_;
  var hol = {}, rules = {};
  safeRead_(SHEET_HOL).forEach(function (r) { var d = safeIso_(r.Date); if (d) hol[d] = textOf_(r.Name) || 'Holiday'; });
  safeRead_(SHEET_WRULES).forEach(function (r) { rules[textOf_(r.Key)] = textOf_(r.Value); });
  WR_ = { hol: hol, genOff: dowList_(rules.GeneralDaysOff || 'Fri,Sat'), lastSat: /^(y|yes|true|1|نعم)$/i.test(rules.LastSaturdayWorking || '') };
  return WR_;
}
/** Days of a leave that count: { days, calendar, rest, holidays } */
function leaveDayCount_(emp, from, to, rule) {
  var cal = daysBetween_(from, to) + 1, out = { days: cal, calendar: cal, rest: 0, holidays: 0 };
  if (rule === 'maternity' || rule === 'hajj' || cal < 1) return out;
  var W = workRules_(), code = codeOf_(emp), typ = textOf_(emp.TmSchedule).toLowerCase();
  var own = textOf_(emp.DaysOff), off = own && !/^\d+$/.test(own) ? dowList_(own) : W.genOff;
  var d = new Date(from + 'T00:00:00Z');
  for (var i = 0; i < cal; i++) {
    var iso = d.toISOString().slice(0, 10), dow = d.getUTCDay(), key = periodKey_(iso), ros = null;
    try { var eff = rosEff_(key)[code]; if (eff) { var v = eff[rosDays_(key).indexOf(iso)]; if (v) ros = String(v); } } catch (e) {}
    if (ros) { if (W.hol[iso]) out.holidays++; else if (ros === 'OFF') out.rest++; }
    else if (typ === 'general') {
      var next = new Date(d.getTime() + 7 * 86400000);
      var lastSatWork = W.lastSat && dow === 6 && next.getUTCMonth() !== d.getUTCMonth();
      if (W.hol[iso]) out.holidays++; else if (off[dow] && !lastSatWork) out.rest++;
    } else if (typ === 'general flexible') { if (W.hol[iso]) out.holidays++; }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  out.days = cal - out.rest - out.holidays;
  return out;
}
/** Preview for the request form: how many days a leave would count. */
function leaveDays_(emp, q) {
  var sub = String(q.subType || ''), def = leaveTypes_().filter(function (t) { return t.Type === sub && t.Kind === 'Leave'; })[0];
  var from = isoDate_(q.from), to = isoDate_(q.to);
  if (!def || !from || !to || to < from) return { ok: true, days: 0, calendar: 0, rest: 0, holidays: 0 };
  var c = leaveDayCount_(emp, from, to, leaveRule_(def));
  return { ok: true, days: c.days, calendar: c.calendar, rest: c.rest, holidays: c.holidays };
}

/** Time of day as HH:mm. Google Sheets turns "08:05" typed in an import into a time value, so Dates and day fractions are accepted too. */
function timeOf_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (v instanceof Date) return Utilities.formatDate(v, TZ_, 'HH:mm');
  if (typeof v === 'number') {
    var t = Math.round((v - Math.floor(v)) * 1440);
    return ('0' + Math.floor(t / 60) % 24).slice(-2) + ':' + ('0' + t % 60).slice(-2);
  }
  return String(v).trim();
}

function num_(v) {
  var n = Number(v);
  return isNaN(n) ? 0 : n;
}

/* ---------- HR menu: access codes ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Employee Portal')
    .addItem('Issue codes (new staff and PIN resets)', 'issueCodes_')
    .addItem('Clear issued codes sheet (after handing them out)', 'clearIssued_')
    .addSeparator()
    .addItem('Admin sign-in: approve the next device (reset approved devices)', 'adminTrustReset_')
    .addToUi();
}
/** Sheet menu (only people who can edit this sheet see it): clears the approved admin devices, so the next admin sign-in
    with code + PIN approves the device it comes from. The way back in when no approved device is at hand. */
function adminTrustReset_() {
  var props = PropertiesService.getScriptProperties(), n = 0;
  Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf('ADMIN_TRUST_') === 0) { props.deleteProperty(k); n++; } });
  try { logEvent_('', 'admin-devices-reset', String(n)); } catch (e) {}
  SpreadsheetApp.getActiveSpreadsheet().toast('تم: أول دخول أدمن بالكود والـ PIN هيعتمد الجهاز اللي داخل منه | Done: the next admin sign-in approves its device', 'Admin devices', 8);
}

/**
 * Issues a temporary code for every active employee who has no PIN yet,
 * and for every employee whose ResetPin is "Yes" (their PIN is cleared).
 * Codes are written in plain text to the Issued tab ONLY, so HR can hand them out.
 * Employees and the log keep only salted hashes.
 */
function issueCodes_() {
  var sh = sheetOrThrow_(SHEET_EMP);
  var vals = sh.getDataRange().getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var col = function (name) { var c = headers.indexOf(name); if (c < 0) throw new Error('عمود ناقص في Employees | Missing column in Employees: ' + name); return c; };
  var cEmp = col('EmpCode'), cActive = col('Active'), cPinHash = col('PinHash'), cReset = col('ResetPin');
  var cCodeSalt = col('CodeSalt'), cCodeHash = col('CodeHash'), cPinSalt = col('PinSalt');
  var cFails = col('FailedAttempts'), cLocked = col('LockedUntil');
  if (headers.indexOf('CodeIssuedAt') < 0) { sh.getRange(1, headers.length + 1).setValue('CodeIssuedAt'); headers.push('CodeIssuedAt'); }
  var cIssuedAt = headers.indexOf('CodeIssuedAt');
  var issued = sheetOrThrow_(SHEET_ISSUED);
  var made = 0;
  var today = Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd HH:mm');
  for (var r = 1; r < vals.length; r++) {
    var row = vals[r];
    if (String(row[cActive]).trim().toLowerCase() !== 'yes') continue;
    var reset = String(row[cReset]).trim().toLowerCase() === 'yes';
    var needsCode = !String(row[cPinHash] || '').trim() || reset;
    if (!needsCode) continue;
    var code = String(100000 + Math.floor(Math.random() * 900000));
    var salt = Utilities.getUuid();
    sh.getRange(r + 1, cCodeSalt + 1).setValue(salt);
    sh.getRange(r + 1, cCodeHash + 1).setValue(pinHash_(salt, code));
    if (cIssuedAt >= 0) sh.getRange(r + 1, cIssuedAt + 1).setValue(new Date().toISOString());
    if (reset) {
      sh.getRange(r + 1, cPinHash + 1).setValue('');
      sh.getRange(r + 1, cPinSalt + 1).setValue('');
      sh.getRange(r + 1, cReset + 1).setValue('');
      revokeDevices_(String(row[cEmp]).trim());
    }
    sh.getRange(r + 1, cFails + 1).setValue(0);
    sh.getRange(r + 1, cLocked + 1).setValue('');
    issued.appendRow([String(row[cEmp]).trim(), code, today]);
    logEvent_(String(row[cEmp]).trim(), reset ? 'pin-reset-code-issued' : 'code-issued', '');
    made++;
  }
  SpreadsheetApp.getActiveSpreadsheet().toast('تم إصدار ' + made + ' كود. انسخهم من ورقة Issued ثم امسحهم.');
}

function clearIssued_() {
  var sh = sheetOrThrow_(SHEET_ISSUED);
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, sh.getLastColumn()).clearContent();
  SpreadsheetApp.getActiveSpreadsheet().toast('تم مسح الأكواد المصدّرة');
}

/* ======================================================================
 *  Portal settings (managed by the admin from the HR app: Employee Portal > Portal Setup & Settings)
 *  Settings sheet: Key | Value | UpdatedBy | UpdatedAt. A missing or wrong value falls back to the default below.
 * ====================================================================== */
var SHEET_SET = 'Settings';
var SET_HEADERS = ['Key', 'Value', 'UpdatedBy', 'UpdatedAt'];
var SETTINGS_DEF_ = {
  ANNUAL_MAX_PER_REQ: { def: 6, min: 1, max: 60 },
  CASUAL_MAX_PER_REQ: { def: 2, min: 1, max: 10 },
  CASUAL_YEAR_MAX: { def: 7, min: 0, max: 30 },
  SICK_BACK_DAYS: { def: 7, min: 0, max: 60 },
  SICK_MAX_FILES: { def: 3, min: 0, max: 10 },
  SICK_MAX_MB: { def: 5, min: 1, max: 20 },
  PERM_MIN_HOURS: { def: 2, min: 0.5, max: 8 },
  PERM_MONTH_MAX: { def: 4, min: 1, max: 40 },
  MP_PER_PERIOD: { def: 3, min: 0, max: 31 },
  MP_GRACE_DAY: { def: 27, min: 25, max: 31 },
  FB_PER_DAY: { def: 5, min: 1, max: 50 },
  HR_DONE_DAYS: { def: 60, min: 7, max: 365 },
  ROSTER_DEADLINE_DAY: { def: 24, min: 1, max: 25 },
  ROSTER_CLOSE_DAY: { def: 25, min: 1, max: 31 }
};
var SETTINGS_TEXT_ = ['DISABLED_TYPES', 'EXTRA_ADMINS', 'LEAVE_TYPES_MANUAL', 'EMAIL_ON', 'EMAIL_EVENTS', 'PORTAL_URL', 'BACKUP_AUTO', 'WORKFLOW', 'HR_MANAGER', 'PLANT_MANAGERS', 'DEPT_HEADS'];
var TOGGLE_TYPES_ = ['Leave', 'Mission', 'Permission', 'Letter', 'MissingPunch', 'Hiring', 'Overtime', 'Action', 'Experience', 'Profile', 'Roster', 'Feedback', 'Surveys'];
var SETTINGS_ = null;
var SETTINGS_CACHE_KEY_ = 'portal-settings-v1';

function loadSettings_() {
  var raw = null, cache = CacheService.getScriptCache();
  try { raw = cache.get(SETTINGS_CACHE_KEY_); } catch (e) { raw = null; }
  if (raw) { try { return JSON.parse(raw); } catch (e) { /* read again */ } }
  var out = {};
  safeRead_(SHEET_SET).forEach(function (r) { var k = textOf_(r.Key); if (k) out[k] = r.Value === null || r.Value === undefined ? '' : String(r.Value).trim(); });
  try { cache.put(SETTINGS_CACHE_KEY_, JSON.stringify(out), 600); } catch (e) { /* ignore */ }
  return out;
}

function settingNum_(k) {
  var d = SETTINGS_DEF_[k], v = SETTINGS_ ? SETTINGS_[k] : '';
  var n = v === '' || v === undefined || v === null ? NaN : Number(v);
  return isFinite(n) && n >= d.min && n <= d.max ? n : d.def;
}
function settingText_(k) { if (!SETTINGS_) { try { SETTINGS_ = loadSettings_(); } catch (e) { SETTINGS_ = {}; } } return String(SETTINGS_[k] || '').trim(); }

/** Puts the saved settings into the rule variables used by the rest of the service (runs at the start of every request). */
function applySettings_() {
  try { SETTINGS_ = loadSettings_(); } catch (e) { SETTINGS_ = {}; }
  ANNUAL_MAX_PER_REQ = settingNum_('ANNUAL_MAX_PER_REQ');
  CASUAL_MAX_PER_REQ = settingNum_('CASUAL_MAX_PER_REQ');
  CASUAL_YEAR_MAX = settingNum_('CASUAL_YEAR_MAX');
  SICK_BACK_DAYS = settingNum_('SICK_BACK_DAYS');
  SICK_MAX_FILES = settingNum_('SICK_MAX_FILES');
  SICK_MAX_BYTES = settingNum_('SICK_MAX_MB') * 1024 * 1024;
  PERM_MIN_HOURS = settingNum_('PERM_MIN_HOURS');
  PERM_MONTH_MAX = settingNum_('PERM_MONTH_MAX');
  MP_PER_PERIOD = settingNum_('MP_PER_PERIOD');
  MP_GRACE_DAY = settingNum_('MP_GRACE_DAY');
  FB_PER_DAY = settingNum_('FB_PER_DAY');
  HR_DONE_DAYS = settingNum_('HR_DONE_DAYS');
}

function typesOff_() { return splitList_(settingText_('DISABLED_TYPES')).filter(function (t) { return TOGGLE_TYPES_.indexOf(t) >= 0; }); }
function typeOnOrThrow_(t) {
  if (typesOff_().indexOf(t) >= 0) throw new Error('الطلب ده متوقف حاليًا من HR | This request type is currently turned off by HR');
}

/** What the portal needs to show the rules and hide the turned-off request types. */
function portalCfg_() {
  return { off: typesOff_(), rules: { annualMax: ANNUAL_MAX_PER_REQ, casualPerReq: CASUAL_MAX_PER_REQ, casualYear: CASUAL_YEAR_MAX, sickBack: SICK_BACK_DAYS,
    sickFiles: SICK_MAX_FILES, sickMB: Math.round(SICK_MAX_BYTES / 1048576), permMin: PERM_MIN_HOURS, permMonth: PERM_MONTH_MAX, mpPerPeriod: MP_PER_PERIOD, mpGrace: MP_GRACE_DAY, fbPerDay: FB_PER_DAY, leaveMax: LEAVE_MAX_, maternityMonths: MATERNITY_MONTHS, bereave: BEREAVE_DAYS_ } };
}

function fixedAdmins_() {
  var list = String(ADMIN_CODES || '').split(',');
  try { if (typeof PropertiesService !== 'undefined') list = list.concat(String(PropertiesService.getScriptProperties().getProperty('ADMIN_CODES') || '').split(',')); } catch (e) { /* ignore */ }
  return list.map(function (x) { return String(x).trim(); }).filter(function (x) { return x; });
}

function settingsGet_(emp) {
  requireAdmin_(emp);
  try { ensureCols_(SHEET_EMP, ['Email']); } catch (e) { /* ignore */ }
  var values = {}, defs = {};
  Object.keys(SETTINGS_DEF_).forEach(function (k) { values[k] = settingNum_(k); defs[k] = SETTINGS_DEF_[k]; });
  var types = safeRead_(SHEET_TYPES).filter(function (r) { return textOf_(r.Type); }).map(function (r) {
    return { Type: textOf_(r.Type), NameAr: textOf_(r.NameAr), Kind: textOf_(r.Kind) || 'Leave', DeductsAnnual: /^(yes|y|true|1|نعم)$/i.test(textOf_(r.DeductsAnnual)),
             YearlyLimit: num_(r.YearlyLimit), Active: !/^(no|n|false|0|لا)$/i.test(textOf_(r.Active)) };
  });
  var fromDefault = !types.length;
  if (fromDefault) types = DEFAULT_LEAVE_TYPES_.map(function (t) { return { Type: t.Type, NameAr: t.NameAr, Kind: t.Kind, DeductsAnnual: t.DeductsAnnual, YearlyLimit: t.YearlyLimit, Active: true }; });
  var last = safeRead_(SHEET_SET).reduce(function (a, r) { var t = String(r.UpdatedAt || ''); return t > a.at ? { at: t, by: textOf_(r.UpdatedBy) } : a; }, { at: '', by: '' });
  return { ok: true, v: CODE_VERSION, values: values, defs: defs, off: typesOff_(), toggles: TOGGLE_TYPES_, extraAdmins: splitList_(settingText_('EXTRA_ADMINS')),
           fixedAdmins: fixedAdmins_(), leaveTypes: types, leaveTypesDefault: fromDefault, leaveTypesManual: settingText_('LEAVE_TYPES_MANUAL') === 'Yes', last: last,
           email: emailInfo_(), portalUrl: settingText_('PORTAL_URL'), backupAuto: settingText_('BACKUP_AUTO') === 'Yes',
           workflow: workflowAll_(), workflowCls: workflowCls_(), wfDefault: WF_DEFAULT_, wfLevels: WF_LEVELS_, hrManager: settingText_('HR_MANAGER'), plantManagers: jsonSetting_('PLANT_MANAGERS', {}),
           deptHeads: jsonSetting_('DEPT_HEADS', {}), heads: wfHeads_(), people: activeEmps_().map(function (e) { return { EmpCode: codeOf_(e), NameAr: textOf_(e.NameAr), NameEn: textOf_(e.NameEn), Dept: textOf_(e.Dept), Grade: textOf_(e.JobGrade), Plant: plantOfEmp_(e) }; }) };
}

function writeSettings_(code, map) {
  var sh = ensureSheet_(SHEET_SET, SET_HEADERS);
  var vals = sh.getDataRange().getValues();
  var head = vals[0].map(function (h) { return String(h).trim(); });
  SET_HEADERS.forEach(function (h) { if (head.indexOf(h) < 0) { sh.getRange(1, head.length + 1).setValue(h); head.push(h); } });
  var iK = head.indexOf('Key'), iV = head.indexOf('Value'), iB = head.indexOf('UpdatedBy'), iA = head.indexOf('UpdatedAt'), now = new Date().toISOString();
  Object.keys(map).forEach(function (k) {
    var v = map[k], row = -1;
    for (var r = 1; r < vals.length; r++) if (String(vals[r][iK]).trim() === k) { row = r; break; }
    if (row < 0) { var line = []; for (var i = 0; i < head.length; i++) line.push(''); line[iK] = k; line[iV] = cs_(v); line[iB] = code; line[iA] = now; sh.appendRow(line); vals.push(line); }
    else if (String(vals[row][iV]) !== String(v)) { sh.getRange(row + 1, iV + 1).setValue(cs_(v)); sh.getRange(row + 1, iB + 1).setValue(code); sh.getRange(row + 1, iA + 1).setValue(now); vals[row][iV] = v; }
  });
  try { CacheService.getScriptCache().remove(SETTINGS_CACHE_KEY_); } catch (e) { /* ignore */ }
  SETTINGS_ = null;
}

function settingsSave_(emp, q) {
  requireAdmin_(emp);
  var code = String(emp.EmpCode).trim(), map = {}, bad = [];
  var vals = q.values || {};
  Object.keys(SETTINGS_DEF_).forEach(function (k) {
    if (vals[k] === undefined || vals[k] === null || vals[k] === '') return;
    var d = SETTINGS_DEF_[k], n = Number(vals[k]);
    if (!isFinite(n) || n < d.min || n > d.max) bad.push(k + ' (' + d.min + '–' + d.max + ')'); else map[k] = n;
  });
  if (bad.length) throw new Error('قيم خارج المسموح: ' + bad.join('، ') + ' | Values out of range: ' + bad.join(', '));
  if (map.PERM_MIN_HOURS !== undefined && map.PERM_MONTH_MAX !== undefined && map.PERM_MIN_HOURS > map.PERM_MONTH_MAX) throw new Error('أقل مدة للإذن أكبر من الحد الشهري | The minimum permission is above the monthly maximum');
  if (map.CASUAL_MAX_PER_REQ !== undefined && map.CASUAL_YEAR_MAX !== undefined && map.CASUAL_YEAR_MAX && map.CASUAL_MAX_PER_REQ > map.CASUAL_YEAR_MAX) throw new Error('العارضة في المرة أكبر من حدها السنوي | Casual per request is above its yearly limit');
  var codeOk = function (c) { c = String(c || '').trim().replace(/\.0+$/, ''); if (c && !findEmp_(c)) throw new Error('الكود ' + c + ' مش لموظف نشط | Code ' + c + ' is not an active employee'); return c; };
  if (q.workflow && typeof q.workflow === 'object') {
    var wf = {};
    Object.keys(WF_DEFAULT_).forEach(function (t) {
      if (!Array.isArray(q.workflow[t])) { wf[t] = workflowAll_()[t]; return; }
      var l = q.workflow[t].filter(function (x) { return WF_LEVELS_.indexOf(x) >= 0; });
      var seen = {}; l = l.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; });
      if (!l.length) throw new Error('لازم مستوى موافقة واحد على الأقل لـ ' + typeNames_(t)[0] + ' | At least one approval level is needed for ' + typeNames_(t)[1]);
      wf[t] = l;
    });
    var oldCls = workflowCls_();
    if (q.workflowCls && typeof q.workflowCls === 'object') {
      oldCls = {};
      Object.keys(q.workflowCls).forEach(function (k) {
        var m = /^([A-Za-z]+)@(local|expat)$/.exec(k); if (!m || !WF_DEFAULT_[m[1]] || !Array.isArray(q.workflowCls[k])) return;
        var seen = {}, l = q.workflowCls[k].filter(function (x) { if (WF_LEVELS_.indexOf(x) < 0 || seen[x]) return false; seen[x] = 1; return true; });
        if (l.length) oldCls[k] = l;
      });
    }
    Object.keys(oldCls).forEach(function (k) { wf[k] = oldCls[k]; });
    map.WORKFLOW = JSON.stringify(wf);
  }
  if (q.hrManager !== undefined) map.HR_MANAGER = codeOk(q.hrManager);
  if (q.plantManagers && typeof q.plantManagers === 'object') { var pm = {}; ['CP-01', 'CP-02'].forEach(function (k) { var c = codeOk(q.plantManagers[k]); if (c) pm[k] = c; }); map.PLANT_MANAGERS = JSON.stringify(pm); }
  if (q.deptHeads && typeof q.deptHeads === 'object') { var dh = {}; Object.keys(q.deptHeads).forEach(function (k) { var c = codeOk(q.deptHeads[k]); if (c) dh[String(k).trim()] = c; }); map.DEPT_HEADS = JSON.stringify(dh); }
  if (q.emailOn !== undefined) map.EMAIL_ON = q.emailOn === true ? 'Yes' : 'No';
  if (Array.isArray(q.emailEvents)) map.EMAIL_EVENTS = q.emailEvents.filter(function (t) { return EMAIL_GROUPS_.indexOf(t) >= 0; }).join(',');
  if (q.portalUrl !== undefined) {
    var pu = String(q.portalUrl || '').trim();
    if (pu && !/^https:\/\/[^\s]+$/.test(pu)) throw new Error('رابط البوابة لازم يبدأ بـ https | The portal link must start with https');
    map.PORTAL_URL = pu;
  }
  if (Array.isArray(q.off)) map.DISABLED_TYPES = q.off.filter(function (t) { return TOGGLE_TYPES_.indexOf(t) >= 0; }).join(',');
  if (q.extraAdmins !== undefined) {
    var list = splitList_(Array.isArray(q.extraAdmins) ? q.extraAdmins.join(',') : q.extraAdmins).map(function (x) { return x.replace(/\.0+$/, ''); });
    var unknown = list.filter(function (c) { return !findEmp_(c); });
    if (unknown.length) throw new Error('أكواد غير موجودة أو غير نشطة: ' + unknown.join('، ') + ' | Unknown or inactive codes: ' + unknown.join(', '));
    map.EXTRA_ADMINS = list.filter(function (c, i) { return list.indexOf(c) === i; }).join(',');
  }
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { writeSettings_(code, map); } finally { lock.releaseLock(); }
  logEvent_(code, 'settings-saved', Object.keys(map).map(function (k) { return k + '=' + map[k]; }).join('; ').slice(0, 480));
  applySettings_();
  return settingsGet_(emp);
}

var LT_HEADERS_ = ['Type', 'NameAr', 'Kind', 'DeductsAnnual', 'YearlyLimit', 'Active'];
function leaveTypesSave_(emp, q) {
  requireAdmin_(emp);
  var code = String(emp.EmpCode).trim();
  var rows = Array.isArray(q.rows) ? q.rows : [];
  if (!rows.length) throw new Error('القائمة فاضية | The list is empty');
  if (rows.length > 60) throw new Error('عدد كبير جدًا من الأنواع | Too many types');
  var seen = {}, out = [];
  rows.forEach(function (r, i) {
    var t = String(r.Type || '').trim(), ar = String(r.NameAr || '').trim(), kind = String(r.Kind || 'Leave');
    if (!t || t.length > 60) throw new Error('السطر ' + (i + 1) + ': اكتب الاسم الإنجليزي | Row ' + (i + 1) + ': enter the English name');
    if (!ar || ar.length > 60) throw new Error('السطر ' + (i + 1) + ': اكتب الاسم العربي | Row ' + (i + 1) + ': enter the Arabic name');
    if (['Leave', 'Mission', 'Permission'].indexOf(kind) < 0) throw new Error('السطر ' + (i + 1) + ': التصنيف غير صحيح | Row ' + (i + 1) + ': invalid kind');
    if (seen[t.toLowerCase()]) throw new Error('الاسم مكرر: ' + t + ' | Duplicate name: ' + t);
    seen[t.toLowerCase()] = 1;
    var lim = Number(r.YearlyLimit || 0); if (!isFinite(lim) || lim < 0 || lim > 365) throw new Error('السطر ' + (i + 1) + ': الحد السنوي غير صحيح | Row ' + (i + 1) + ': invalid yearly limit');
    out.push([t, ar, kind, kind === 'Leave' && r.DeductsAnnual ? 'Yes' : 'No', lim, r.Active === false ? 'No' : 'Yes']);
  });
  if (!out.some(function (r) { return r[2] === 'Leave' && r[5] === 'Yes'; })) throw new Error('لازم نوع إجازة واحد على الأقل يكون شغال | At least one leave type must be on');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = ensureSheet_(SHEET_TYPES, LT_HEADERS_);
    var last = sh.getLastRow(), width = Math.max(sh.getLastColumn(), LT_HEADERS_.length);
    if (last > 0) sh.getRange(1, 1, last, width).clearContent();
    LT_HEADERS_.forEach(function (h, i) { sh.getRange(1, i + 1).setValue(h); });
    out.forEach(function (r) { sh.appendRow(r.map(cs_)); });
    writeSettings_(code, { LEAVE_TYPES_MANUAL: q.manual === false ? 'No' : 'Yes' });
  } finally { lock.releaseLock(); }
  logEvent_(code, 'leave-types-saved', out.length + ' types');
  return settingsGet_(emp);
}

/** Admin: every active employee with the state of the portal login. */
function accountsList_(emp) {
  requireAdmin_(emp);
  var dev = {};
  safeRead_(SHEET_DEV).forEach(function (r) { if (String(r.Active).trim().toLowerCase() === 'yes') { var c = String(r.EmpCode).trim(); dev[c] = (dev[c] || 0) + 1; } });
  var lastIn = {};
  safeRead_(SHEET_LOG).forEach(function (r) { var a = textOf_(r.Action); if (a === 'session-start') { var c = String(r.EmpCode).trim(), t = String(r.Timestamp || ''); if (t > (lastIn[c] || '')) lastIn[c] = t; } });
  var rows = readSheet_(SHEET_EMP).filter(function (e) { return String(e.Active || '').trim().toLowerCase() === 'yes'; }).map(function (e) {
    var c = String(e.EmpCode).trim();
    return { EmpCode: c, NameAr: textOf_(e.NameAr), NameEn: textOf_(e.NameEn), Dept: textOf_(e.Dept), HasPin: !!String(e.PinHash || '').trim(),
             HasCode: !!String(e.CodeHash || '').trim(), Locked: isLocked_(e), Fails: num_(e.FailedAttempts), Devices: dev[c] || 0, LastLogin: lastIn[c] || '' };
  });
  rows.sort(function (a, b) { return a.EmpCode < b.EmpCode ? -1 : 1; });
  return { ok: true, rows: rows };
}

/** Who is behind this session when HR entered it with "enter as" (empty for a normal sign-in). */
function impBy_(token) {
  var val = CacheService.getScriptCache().get('sess:' + String(token || ''));
  return val ? (String(val).split('|')[2] || '') : '';
}

var IMP_BLOCKED_ = { mpunchSubmit: 1, mpunchDecide: 1, mpunchMark: 1, mpunchCfgSave: 1, taskSave: 1, taskDone: 1, taskDelete: 1, taskPause: 1, appUserCreate: 1, appUserSet: 1, appUserTemp: 1, appUserRevoke: 1, appUserDelete: 1, appTemplateSave: 1, appChangePassword: 1, pageRoleSet: 1, pageRoleRemove: 1, alertsSave: 1, alertsRun: 1, reqComment: 1, enrollDevice: 1, removeDevice: 1, accountAction: 1, impersonate: 1, setPin: 1, adminPair: 1, adminTrust: 1, adminTrustRemove: 1 };
var IMP_LOGGED_ = /^(photoSet|photoDelete|submit|.*Save|.*Decide|.*Submit|.*Withdraw|.*Cancel|.*Toggle|.*Post|.*Ack|.*Seen|.*Applied|actionAttach|surveySubmit|asReturn|fsPutBegin|fsMkdir|fsDelete|grUpload)$/;

/** Admin: open a session as another employee or admin without their PIN. One hour at most, no PIN / device / account changes, every action is logged. */
function impersonate_(emp, q) {
  requireAdmin_(emp);
  var me = String(emp.EmpCode).trim(), code = String(q.empCode || '').trim();
  if (!code) throw new Error('اختر موظف | Choose an employee');
  if (code === me) throw new Error('ده حسابك | This is your own account');
  var target = findEmp_(code);
  if (!target) throw new Error('الموظف غير موجود أو غير نشط | Employee not found or inactive');
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('sess:' + token, code + '|' + Date.now() + '|' + me, SESSION_SECONDS);
  logEvent_(code, 'impersonation-start', 'by ' + me);
  var r = { ok: true, v: CODE_VERSION, token: token, profile: profileOf_(target), leave: leaveStats_(target), manager: managerInfo_(target), cfg: portalCfg_() };
  r.imp = { by: me, byName: textOf_(emp.NameAr) || textOf_(emp.NameEn) || me };
  return r;
}

function accountAction_(emp, q) {
  requireAdmin_(emp);
  var me = String(emp.EmpCode).trim(), code = String(q.empCode || '').trim(), op = String(q.op || '');
  var target = findEmp_(code);
  if (!target) throw new Error('الموظف غير موجود أو غير نشط | Employee not found or inactive');
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (op === 'code') {
      if (code === me) throw new Error('مينفعش تعمل كود جديد لنفسك من هنا | You cannot reset your own login here');
      var temp = String(100000 + Math.floor(Math.random() * 900000)), salt = Utilities.getUuid();
      ensureCols_(SHEET_EMP, ['CodeIssuedAt']);
      updateEmp_(code, { CodeSalt: salt, CodeHash: pinHash_(salt, temp), CodeIssuedAt: new Date().toISOString(), PinHash: '', PinSalt: '', FailedAttempts: 0, LockedUntil: '' });
      try { updateEmp_(code, { ResetPin: '' }); } catch (e) { /* column optional */ }
      revokeDevices_(code);
      try { appendObj_(SHEET_ISSUED, { EmpCode: code, Code: temp, IssuedAt: Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd HH:mm') }); } catch (e) { /* ignore */ }
      logEvent_(code, 'pin-reset-code-issued', 'by ' + me);
      return { ok: true, code: temp };
    }
    if (op === 'unlock') { CacheService.getScriptCache().removeAll(['afail:' + code, 'lockn:' + code]); updateEmp_(code, { FailedAttempts: 0, LockedUntil: '' }); logEvent_(code, 'unlocked', 'by ' + me); return { ok: true }; }
    if (op === 'devices') { revokeDevices_(code); logEvent_(code, 'devices-removed', 'by ' + me); return { ok: true }; }
  } finally { lock.releaseLock(); }
  throw new Error('الإجراء غير صحيح | Invalid action');
}

/** Admin: announcements to everyone or to one department. */
function annList_(emp) {
  requireAdmin_(emp);
  var depts = [];
  readSheet_(SHEET_EMP).forEach(function (e) { var d = textOf_(e.Dept); if (d && String(e.Active || '').trim().toLowerCase() === 'yes' && depts.indexOf(d) < 0) depts.push(d); });
  depts.sort();
  var rows = safeRead_(SHEET_ANN).filter(function (a) { return !/^Team:/.test(textOf_(a.Target)); }).map(function (a) {
    return { AnnID: textOf_(a.AnnID), PostedAt: String(a.PostedAt || ''), Target: textOf_(a.Target), Title: textOf_(a.Title), Body: textOf_(a.Body), FromName: textOf_(a.FromName),
             Active: textOf_(a.Active).toLowerCase() === 'yes' };
  });
  rows.sort(function (a, b) { return a.PostedAt < b.PostedAt ? 1 : -1; });
  return { ok: true, rows: rows.slice(0, 100), depts: depts };
}

function annPost_(emp, q) {
  requireAdmin_(emp);
  var code = String(emp.EmpCode).trim();
  var title = String(q.title || '').trim(), body = String(q.body || '').trim(), target = String(q.target || 'All');
  if (title.length < 3 || title.length > 80) throw new Error('اكتب عنوانًا من 3 إلى 80 حرفًا | Title must be 3 to 80 characters');
  if (body.length > 1000) throw new Error('النص طويل، اختصره | The text is too long');
  if (target !== 'All' && !/^Dept:.+/.test(target)) throw new Error('الجمهور غير صحيح | Invalid audience');
  ensureSheet_(SHEET_ANN, ANN_HEADERS);
  var id = 'A' + Date.now() + '-' + Utilities.getUuid().slice(0, 4);
  appendObj_(SHEET_ANN, { AnnID: id, PostedAt: new Date().toISOString(), Target: target, Title: title, Body: body, FromCode: code, FromName: 'HR', Active: 'Yes' });
  logEvent_(code, 'announce-admin', target);
  var mailed = mailAnnouncement_(target, title, body);
  var out = annList_(emp); out.mailed = mailed; return out;
}

function annToggle_(emp, q) {
  requireAdmin_(emp);
  var id = String(q.id || ''), on = q.active === true;
  var sh = sheetOrThrow_(SHEET_ANN), vals = sh.getDataRange().getValues();
  var head = vals[0].map(function (h) { return String(h).trim(); }), iI = head.indexOf('AnnID'), iA = head.indexOf('Active');
  for (var r = 1; r < vals.length; r++) if (String(vals[r][iI]) === id) { sh.getRange(r + 1, iA + 1).setValue(on ? 'Yes' : 'No'); logEvent_(String(emp.EmpCode).trim(), on ? 'announce-on' : 'announce-off', id); return annList_(emp); }
  throw new Error('الإعلان غير موجود | Announcement not found');
}

/* ======================================================================
 *  E-mails (off until HR turns them on in Portal settings; an employee without an Email in Employees gets none)
 * ====================================================================== */
var EMAIL_GROUPS_ = ['manager', 'hr', 'employee', 'ann'];
var EMAIL_KIND_GROUP_ = { 'new-for-manager': 'manager', 'request-edited': 'manager', 'request-withdrawn': 'manager', 'withdraw-ask': 'manager',
  'manager-approved': 'employee', 'manager-rejected': 'employee', 'hr-approved': 'employee', 'hr-rejected': 'employee',
  'withdraw-approved': 'employee', 'withdraw-rejected': 'employee', 'fb-reply': 'employee' };
var EMAIL_RE_ = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;

function emailOn_(group) { return settingText_('EMAIL_ON') === 'Yes' && splitList_(settingText_('EMAIL_EVENTS')).indexOf(group) >= 0; }
function emailOfCode_(code) { var e = findEmp_(String(code).trim()); return e ? (String(e.Email || '').trim() || String(profExtra_(code).Email || '').trim()) : ''; }

function mailBody_(title, ar, en) {
  var url = settingText_('PORTAL_URL');
  var btn = url ? '<p style="margin:18px 0"><a href="' + url + '" style="background:#1F3864;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">افتح البوابة · Open the portal</a></p>' : '';
  var esc = function (t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  return '<div style="font-family:Tahoma,Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #dde3ec;border-radius:12px;overflow:hidden">' +
    '<div style="background:#1F3864;color:#fff;padding:14px 18px;font-weight:bold">Flex PET · بوابة HR</div><div style="padding:16px 18px">' +
    '<p dir="rtl" style="font-size:15px;margin:0 0 6px;text-align:right">' + esc(ar) + '</p><p dir="ltr" style="font-size:13px;color:#555;margin:0">' + esc(en) + '</p>' + btn +
    '<p style="font-size:11px;color:#888;margin:14px 0 0">رسالة آلية من بوابة الموظف، متردش عليها. · Automatic message from the employee portal, do not reply.</p></div></div>';
}

/** Sends one e-mail and never breaks the request that triggered it. */
function sendMail_(code, to, subject, ar, en, group) {
  try {
    if (!EMAIL_RE_.test(to)) return false;
    if (typeof MailApp === 'undefined' || MailApp.getRemainingDailyQuota() < 1) { logEvent_(code, 'email-skipped', 'quota'); mailQuotaAlert_(); return false; }
    MailApp.sendEmail({ to: to, subject: subject, htmlBody: mailBody_(subject, ar, en), body: ar + '\n\n' + en, name: 'Flex PET HR Portal' });
    logEvent_(code, 'email-sent', group + ': ' + String(subject).slice(0, 80));
    return true;
  } catch (e) { logEvent_(code, 'email-failed', String(e && e.message || e).slice(0, 200)); return false; }
}

/** The daily e-mail limit of Google was reached: the admins get one portal notice a day (not an e-mail). */
function mailQuotaAlert_() {
  try {
    var props = PropertiesService.getScriptProperties(), today = todayIso_();
    if (props.getProperty('MAIL_QUOTA_HIT') === today) return;
    props.setProperty('MAIL_QUOTA_HIT', today);
    var ar = 'وصلنا للحد اليومي للإيميلات من جوجل، فالإيميلات وقفت لحد بكرة. التنبيهات جوه البوابة شغالة عادي.';
    var en = 'The daily Google e-mail limit was reached, so e-mails stop until tomorrow. Notices inside the portal still work.';
    fixedAdmins_().forEach(function (c) { notify_(c, 'system', 'mail-quota', ar, en); });
  } catch (e) {}
}

/** E-mail copy of a portal notice (called by notify_). Announcements are mailed when HR posts them, not here. */
function mailNote_(code, kind, ar, en) {
  var g = EMAIL_KIND_GROUP_[kind];
  if (!g || !emailOn_(g)) return;
  var to = emailOfCode_(code);
  if (!to) return;
  sendMail_(String(code).trim(), to, 'بوابة HR: ' + String(ar).slice(0, 70), ar, en, g);
}

/** A request reached HR: e-mail every HR approver whose permission covers its type and department. */
function mailHr_(type, dept, who, empCode) {
  if (!emailOn_('hr')) return;
  try {
    var codes = fixedAdmins_().concat(splitList_(settingText_('EXTRA_ADMINS')));
    safeRead_(SHEET_APPR).forEach(function (r) { if (!/^(no|n|false|0|لا)$/i.test(textOf_(r.Active))) codes.push(String(r.EmpCode).trim().replace(/\.0+$/, '')); });
    var seen = {}, tn = typeNames_(type);
    codes.forEach(function (c) {
      if (!c || seen[c] || c === String(empCode)) return; seen[c] = 1;
      var e = findEmp_(c); if (!e) return;
      if (!scopeAllows_(approverScope_(e), type, dept, clsOfCode_(empCode))) return;
      var to = String(e.Email || '').trim(); if (!to) return;
      sendMail_(c, to, 'بوابة HR: طلب ' + tn[0] + ' من ' + who + ' منتظر قرار HR', 'طلب ' + tn[0] + ' من ' + who + ' (' + empCode + ') وصل لـ HR ومنتظر قرارك.', 'A ' + tn[1] + ' request from ' + who + ' (' + empCode + ') reached HR and waits for your decision.', 'hr');
    });
  } catch (e) { /* never breaks the request */ }
}

function mailAnnouncement_(target, title, body) {
  if (!emailOn_('ann')) return 0;
  var dept = /^Dept:/.test(target) ? target.slice(5).trim().toLowerCase() : '', n = 0;
  readSheet_(SHEET_EMP).forEach(function (e) {
    if (String(e.Active || '').trim().toLowerCase() !== 'yes') return;
    if (dept && textOf_(e.Dept).toLowerCase() !== dept) return;
    var to = String(e.Email || '').trim();
    if (to && sendMail_(String(e.EmpCode).trim(), to, 'بوابة HR: إعلان: ' + title, title + (body ? ' — ' + body : ''), 'Announcement: ' + title + (body ? ' — ' + body : ''), 'ann')) n++;
  });
  return n;
}

function emailInfo_() {
  var withMail = 0, active = 0, quota = null;
  try { readSheet_(SHEET_EMP).forEach(function (e) { if (String(e.Active || '').trim().toLowerCase() !== 'yes') return; active++; if (EMAIL_RE_.test(String(e.Email || '').trim())) withMail++; }); } catch (e) { /* ignore */ }
  try { quota = typeof MailApp !== 'undefined' ? MailApp.getRemainingDailyQuota() : null; } catch (e) { quota = null; }
  return { on: settingText_('EMAIL_ON') === 'Yes', events: splitList_(settingText_('EMAIL_EVENTS')), groups: EMAIL_GROUPS_, withMail: withMail, active: active, quota: quota };
}

function emailTest_(emp, q) {
  requireAdmin_(emp);
  var to = String(q.to || '').trim();
  if (!EMAIL_RE_.test(to)) throw new Error('اكتب إيميل صحيح | Enter a valid e-mail');
  if (!sendMail_(String(emp.EmpCode).trim(), to, 'بوابة HR: إيميل تجريبي', 'ده إيميل تجريبي من بوابة الموظف. لو وصلك يبقى الإيميلات شغالة.', 'This is a test e-mail from the employee portal. If you got it, e-mails work.', 'test'))
    throw new Error('الإيميل ما اتبعتش، شوف ورقة Log | The e-mail was not sent, check the Log sheet');
  return { ok: true, email: emailInfo_() };
}

/* ======================================================================
 *  Backups: a full copy of this spreadsheet in Drive ("Flex PET Portal Backups"), by hand or every night
 * ====================================================================== */
var BACKUP_KEEP = 30;
var BACKUP_PREFIX_ = 'FlexPET Portal Backup ';

function backupFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('BACKUP_FOLDER_ID') || '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var f = DriveApp.createFolder('Flex PET Portal Backups');
  props.setProperty('BACKUP_FOLDER_ID', f.getId());
  return f;
}

function makeBackup_(why) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), folder = backupFolder_();
  var name = BACKUP_PREFIX_ + Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd HH-mm') + (why === 'auto' ? ' (auto)' : '');
  var copy = DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  var files = [], it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (String(f.getName()).indexOf(BACKUP_PREFIX_) === 0) files.push(f); }
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(BACKUP_KEEP).forEach(function (f) { try { f.setTrashed(true); } catch (e) { /* ignore */ } });
  return copy;
}

function backupList_(emp) {
  requireAdmin_(emp);
  var folder = backupFolder_(), rows = [], it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (String(f.getName()).indexOf(BACKUP_PREFIX_) !== 0) continue;
    rows.push({ name: f.getName(), url: f.getUrl(), at: f.getDateCreated().toISOString(), auto: / \(auto\)$/.test(f.getName()) });
  }
  rows.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
  return { ok: true, rows: rows, folderUrl: folder.getUrl(), keep: BACKUP_KEEP, auto: settingText_('BACKUP_AUTO') === 'Yes' };
}

function backupNow_(emp) {
  requireAdmin_(emp);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { makeBackup_('manual'); } finally { lock.releaseLock(); }
  logEvent_(String(emp.EmpCode).trim(), 'backup', 'manual');
  return backupList_(emp);
}

/** Runs every night from the time trigger made by backupAuto_ (public name so the trigger can call it). */
function portalAutoBackup() {
  try { makeBackup_('auto'); logEvent_('', 'backup', 'auto'); } catch (e) { logEvent_('', 'backup-failed', String(e && e.message || e).slice(0, 200)); }
  try { var a = archiveOld_(); logEvent_('', 'archive', JSON.stringify(a.moved)); } catch (e) { logEvent_('', 'archive-failed', String(e && e.message || e).slice(0, 200)); }   // after the backup, so nothing is lost
}

/* ---------- archive: old rows move to "<tab> Archive" tabs so the tabs read on every request stay small ----------
   Requests: closed (approved / rejected / withdrawn) and started more than 18 months ago
   Notifications: read and older than 90 days
   Log: older than 12 months
   DailyAttendance: days older than 13 months are deleted, not archived (the attendance file keeps them; pushes skip them too)
   Runs every night after the automatic backup, or from the HR app (Portal settings > Backups). */
var DAILY_KEEP_MONTHS_ = 13;
var ARCHIVE_RULES_ = [
  { sheet: 'Requests', months: 18, keep: function (r, cut) { var st = String(r.Status || ''); return !(st === 'Approved' || st === 'Rejected' || st === 'Withdrawn') || String(safeIso_(r.To) || safeIso_(r.From) || '9999') >= cut; } },
  { sheet: 'Notifications', days: 90, keep: function (r, cut) { return !textOf_(r.Read) || String(r.At || '').slice(0, 10) >= cut; } },
  { sheet: 'Log', months: 12, keep: function (r, cut) { return String(r.Timestamp || '').slice(0, 10) >= cut || !r.Timestamp; } },
  { sheet: 'DailyAttendance', months: 13, drop: true, keep: function (r, cut) { var d = safeIso_(r.Day); return !d || d >= cut; } }
];
function archiveOld_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var moved = {};
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ARCHIVE_RULES_.forEach(function (rule) {
      var sh = ss.getSheetByName(rule.sheet); if (!sh || sh.getLastRow() < 2) return;
      var c = new Date(); if (rule.months) c.setMonth(c.getMonth() - rule.months); else c.setDate(c.getDate() - rule.days);
      var cut = Utilities.formatDate(c, TZ_, 'yyyy-MM-dd');
      var vals = sh.getDataRange().getValues(), head = vals[0], keep = [head], old = [];
      for (var i = 1; i < vals.length; i++) {
        var o = {}; head.forEach(function (h, j) { o[h] = vals[i][j]; });
        (rule.keep(o, cut) ? keep : old).push(vals[i]);
      }
      if (!old.length) return;
      if (rule.drop) {   // DailyAttendance: no archive copy, the attendance file keeps every day
        sh.getRange(2, 1, Math.max(1, vals.length - 1), head.length).clearContent();
        if (keep.length > 1) sh.getRange(2, 1, keep.length - 1, head.length).setValues(keep.slice(1));
        moved[rule.sheet] = old.length; return;
      }
      var an = rule.sheet + ' Archive', ar = ss.getSheetByName(an);
      if (!ar) { ar = ss.insertSheet(an); ar.getRange(1, 1, 1, head.length).setValues([head]); }
      var aw = Math.max(ar.getLastColumn(), head.length);
      var aHead = ar.getRange(1, 1, 1, aw).getValues()[0].map(String);
      var rows = old.map(function (r) { return aHead.map(function (h) { var j = head.indexOf(h); return j < 0 ? '' : r[j]; }); });
      ar.getRange(ar.getLastRow() + 1, 1, rows.length, aw).setValues(rows);   // copied first, then removed
      sh.getRange(2, 1, Math.max(1, vals.length - 1), head.length).clearContent();
      if (keep.length > 1) sh.getRange(2, 1, keep.length - 1, head.length).setValues(keep.slice(1));
      moved[rule.sheet] = old.length;
    });
    READ_CACHE_ = null;
    if (moved.DailyAttendance) try { buildDailyIndex_(); } catch (e) {}
  } finally { lock.releaseLock(); }
  return { moved: moved };
}
function archiveNow_(emp) {
  requireAdmin_(emp);
  var a = archiveOld_();
  logEvent_(String(emp.EmpCode).trim(), 'archive', JSON.stringify(a.moved));
  return { ok: true, moved: a.moved };
}

function backupAuto_(emp, q) {
  requireAdmin_(emp);
  var on = q.on === true;
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'portalAutoBackup') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('portalAutoBackup').timeBased().everyDays(1).atHour(2).inTimezone(TZ_).create();
  writeSettings_(String(emp.EmpCode).trim(), { BACKUP_AUTO: on ? 'Yes' : 'No' });
  logEvent_(String(emp.EmpCode).trim(), 'backup-auto', on ? 'on' : 'off');
  return backupList_(emp);
}

/** Every sheet as values for a local Excel copy (login secrets and the issued codes left out). */
function exportAll_(emp) {
  requireAdmin_(emp);
  var secret = { CodeHash: 1, CodeSalt: 1, PinHash: 1, PinSalt: 1, TokenHash: 1, TokenSalt: 1, ResetPin: 1 };
  var out = [];
  SpreadsheetApp.getActiveSpreadsheet().getSheets().forEach(function (sh) {
    var name = sh.getName();
    if (name === SHEET_ISSUED) return;
    var vals = sh.getDataRange().getValues();
    if (!vals.length) { out.push({ name: name, rows: [] }); return; }
    var keep = []; vals[0].forEach(function (h, i) { if (!secret[String(h).trim()]) keep.push(i); });
    out.push({ name: name, rows: vals.map(function (r) { return keep.map(function (i) { var v = r[i]; return v instanceof Date ? Utilities.formatDate(v, TZ_, 'yyyy-MM-dd') : v; }); }) });
  });
  logEvent_(String(emp.EmpCode).trim(), 'export-all', out.length + ' sheets');
  return { ok: true, v: CODE_VERSION, at: new Date().toISOString(), sheets: out, portalUrl: settingText_('PORTAL_URL') };
}

/* ======================================================================
 *  Audit: who signed in, what they did, failed attempts (from the Log sheet)
 * ====================================================================== */
function auditLog_(emp, q) {
  requireAdmin_(emp);
  var from = /^\d{4}-\d{2}-\d{2}$/.test(String(q.from || '')) ? String(q.from) : '0000-00-00';
  var to = /^\d{4}-\d{2}-\d{2}$/.test(String(q.to || '')) ? String(q.to) : '9999-12-31';
  var names = {};
  readSheet_(SHEET_EMP).forEach(function (e) { names[String(e.EmpCode).trim()] = [textOf_(e.NameAr), textOf_(e.NameEn), textOf_(e.Dept)]; });
  var rows = [];
  safeRead_(SHEET_LOG).concat(safeRead_(SHEET_LOG + ' Archive')).forEach(function (r) {
    var t = r.Timestamp instanceof Date ? r.Timestamp : new Date(String(r.Timestamp || ''));
    if (isNaN(t)) return;
    var local = Utilities.formatDate(t, TZ_, "yyyy-MM-dd'T'HH:mm:ss"), day = local.slice(0, 10);
    if (day < from || day > to) return;
    var c = String(r.EmpCode || '').trim(), n = names[c] || ['', '', ''];
    rows.push({ At: local, EmpCode: c, NameAr: n[0], NameEn: n[1], Dept: n[2], Action: textOf_(r.Action), Detail: textOf_(r.Detail) });
  });
  rows.sort(function (a, b) { return a.At < b.At ? 1 : -1; });
  var total = rows.length;
  return { ok: true, from: from, to: to, total: total, rows: rows.slice(0, 20000) };
}

/* ======================================================================
 *  Approval chains (per request type, set by HR in Portal settings) and delegation
 *  Levels: manager (direct manager), depthead (department head: the highest grade below the VP; whoever reports to the VP goes to the VP),
 *          hr (HR approvers by their permission), hrmanager (HR manager), plant (plant manager).
 *  The current person step uses ManagerCode / ManagerStatus = Pending, the HR step uses ManagerStatus = Approved / NA with Status = Pending,
 *  so the existing inboxes keep working. Chain / Step / History / DirectManager columns are added to Requests and MgrRequests.
 * ====================================================================== */
var WF_COLS_ = ['Chain', 'Step', 'History', 'DirectManager'];
var WF_LEVELS_ = ['manager', 'depthead', 'hr', 'hrmanager', 'plant'];
var WF_DEFAULT_ = { Leave: ['manager', 'hr'], Permission: ['manager', 'hr'], Mission: ['manager', 'hr'], MissingPunch: ['manager', 'hr'], Letter: ['hr'],
                    Hiring: ['manager', 'depthead', 'hrmanager', 'plant'], Overtime: ['manager', 'depthead', 'hr'], Action: ['hr', 'plant'], Experience: ['hr'], Profile: ['hr'] };
var WF_LABEL_ = { manager: ['المدير المباشر', 'Direct manager'], depthead: ['مدير الإدارة', 'Department head'], hr: ['HR', 'HR'], hrmanager: ['مدير HR', 'HR manager'], plant: ['مدير المصنع', 'Plant manager'] };
var GRADE_LV_ = { VP: 1, SVP: 1, GM: 2, SGM: 2, DGM: 3, AGM: 4, SM: 6, M: 8, DM: 9, AM: 10, S: 11, SS: 11, SE: 11, O: 12, SO: 12, E: 13, BO: 14, W: 15 };

function jsonSetting_(k, fallback) { try { var v = settingText_(k); if (!v) return fallback; var o = JSON.parse(v); return o && typeof o === 'object' ? o : fallback; } catch (e) { return fallback; } }
function workflowAll_() {
  var saved = jsonSetting_('WORKFLOW', {}), out = {};
  Object.keys(WF_DEFAULT_).forEach(function (t) {
    var l = Array.isArray(saved[t]) ? saved[t].filter(function (x) { return WF_LEVELS_.indexOf(x) >= 0; }) : null;
    out[t] = l && l.length ? l : WF_DEFAULT_[t].slice();
  });
  return out;
}
/** Separate chains by employee classification, saved in WORKFLOW as "Leave@local" / "Leave@expat" (none = the general chain is used). */
function workflowCls_() {
  var saved = jsonSetting_('WORKFLOW', {}), out = {};
  Object.keys(saved).forEach(function (k) {
    var m = /^([A-Za-z]+)@(local|expat)$/.exec(k); if (!m || !WF_DEFAULT_[m[1]] || !Array.isArray(saved[k])) return;
    var l = saved[k].filter(function (x) { return WF_LEVELS_.indexOf(x) >= 0; }); if (l.length) out[k] = l;
  });
  return out;
}
function levelOf_(e) {
  var m = /^[A-Za-z]+-(\d+)-/.exec(textOf_(e.JobCode));
  if (m) return Number(m[1]);
  var g = textOf_(e.JobGrade).toUpperCase();
  return GRADE_LV_[g] || 99;
}
function isVp_(e) { return textOf_(e.JobGrade).toUpperCase() === 'VP' || levelOf_(e) === 1; }
function activeEmps_() { return readSheet_(SHEET_EMP).filter(function (r) { return String(r.Active || '').trim().toLowerCase() === 'yes'; }); }
function codeOf_(e) { return String(e.EmpCode).trim().replace(/\.0+$/, ''); }

/** Department head of an employee: the highest grade below the VP of the department (or the HR override); the head himself and
 *  whoever reports straight to the VP go to the VP. Returns '' when there is nobody. */
function deptHeadFor_(emp) {
  var me = codeOf_(emp), d = textOf_(emp.Dept).toLowerCase();
  if (!d) return '';
  var members = activeEmps_().filter(function (e) { return textOf_(e.Dept).toLowerCase() === d; });
  var byCode = {}; activeEmps_().forEach(function (e) { byCode[codeOf_(e)] = e; });
  var up = {}, cur = emp;
  for (var i = 0; i < 12 && cur; i++) { var mc = String(cur.ManagerCode || '').trim().replace(/\.0+$/, ''); if (!mc || up[mc]) break; up[mc] = 1; cur = byCode[mc]; }
  var vps = members.filter(isVp_), vp = vps.filter(function (e) { return up[codeOf_(e)]; })[0] || vps[0] || null, vpCode = vp ? codeOf_(vp) : '';
  if (vpCode === me) return '';
  var over = jsonSetting_('DEPT_HEADS', {}), oc = '';
  Object.keys(over).forEach(function (k) { if (k.toLowerCase() === d && over[k]) oc = String(over[k]).trim(); });
  var head = oc && byCode[oc] ? byCode[oc] : null;
  if (!head) {
    var cands = members.filter(function (e) { return !isVp_(e) && levelOf_(e) < 99; });
    cands.sort(function (a, b) { var x = levelOf_(a) - levelOf_(b); if (x) return x; var ua = up[codeOf_(a)] ? 0 : 1, ub = up[codeOf_(b)] ? 0 : 1; return ua - ub || (codeOf_(a) < codeOf_(b) ? -1 : 1); });
    head = cands[0] || null;
  }
  var headCode = head ? codeOf_(head) : '';
  if (!headCode || headCode === me || (vpCode && String(emp.ManagerCode || '').trim().replace(/\.0+$/, '') === vpCode)) return vpCode;
  return headCode;
}
function plantOfEmp_(emp) { var p = textOf_(emp.PlantID).toUpperCase(); return p === 'CP-02' ? 'CP-02' : 'CP-01'; }

/** The approval steps of a new request: [{lv, code}], person steps resolved to codes, HR steps without a code. */
function resolveChain_(emp, type) {
  var me = codeOf_(emp), cls = clsNorm_(emp.Classification), wcls = workflowCls_(), levels = (cls && wcls[type + '@' + cls]) || workflowAll_()[type] || ['manager', 'hr'], steps = [], used = {};
  levels.forEach(function (lv) {
    if (lv === 'hr') { if (!steps.length || steps[steps.length - 1].lv !== 'hr') steps.push({ lv: 'hr' }); return; }
    var c = '';
    if (lv === 'manager') { var m = managerOf_(emp); c = m ? codeOf_(m) : ''; }
    else if (lv === 'depthead') c = deptHeadFor_(emp);
    else if (lv === 'hrmanager') { c = settingText_('HR_MANAGER'); if (!c || !findEmp_(c)) { if (!steps.length || steps[steps.length - 1].lv !== 'hr') steps.push({ lv: 'hr' }); return; } }
    else if (lv === 'plant') { c = String(jsonSetting_('PLANT_MANAGERS', {})[plantOfEmp_(emp)] || '').trim(); }
    if (!c || c === me || used[c] || !findEmp_(c)) return;
    used[c] = 1; steps.push({ lv: lv, code: c });
  });
  if (!steps.length) steps.push({ lv: 'hr' });
  return steps;
}
function chainOf_(r) {
  try { var a = JSON.parse(String(r.Chain || '')); if (Array.isArray(a) && a.length) return a; } catch (e) { /* older request */ }
  var mc = String(r.ManagerCode || '').trim();
  return (mc ? [{ lv: 'manager', code: mc }] : []).concat([{ lv: 'hr' }]);
}
function stepOf_(r) {
  var hasChain = false; try { hasChain = Array.isArray(JSON.parse(String(r.Chain || ''))); } catch (e) { hasChain = false; }
  if (hasChain && r.Step !== '' && r.Step != null && isFinite(Number(r.Step))) return Number(r.Step);
  if (String(r.ManagerStatus || '') === 'Pending' || !String(r.ManagerCode || '').trim()) return 0;
  return 1;
}
function histOf_(r) { try { var a = JSON.parse(String(r.History || '[]')); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function wdApprover_(r) {
  var d = String(r.DirectManager || '').trim();
  if (d) return d;
  var c = chainOf_(r).filter(function (s) { return s.code; })[0];
  return c ? String(c.code) : String(r.ManagerCode || '').trim();
}

/** Sets the chain on a new request row and points it at its first step. Returns the first step. */
function applyChain_(emp, row, type, sheetName) {
  ensureCols_(sheetName, WF_COLS_.concat(['ManagerCode', 'ManagerStatus', 'ManagerNote']));
  var steps = resolveChain_(emp, type), m = managerOf_(emp);
  row.Chain = JSON.stringify(steps); row.Step = 0; row.History = '[]'; row.DirectManager = m ? codeOf_(m) : '';
  if (steps[0].lv === 'hr') { row.ManagerCode = ''; row.ManagerStatus = 'NA'; } else { row.ManagerCode = steps[0].code; row.ManagerStatus = 'Pending'; }
  return steps[0];
}

/* ----- delegation ----- */
var SHEET_DELEG = 'Delegations';
var DELEG_HEADERS = ['DelegID', 'FromCode', 'ToCode', 'Types', 'StartDate', 'EndDate', 'Active', 'CreatedBy', 'CreatedAt', 'CancelledAt'];
var DELEG_MAX_DAYS = 120;
var DELEG_ = null;
function delegAll_() {
  if (DELEG_) return DELEG_;
  return DELEG_ = safeRead_(SHEET_DELEG).map(function (r) {
    return { DelegID: textOf_(r.DelegID), FromCode: String(r.FromCode).trim().replace(/\.0+$/, ''), ToCode: String(r.ToCode).trim().replace(/\.0+$/, ''), Types: splitList_(r.Types),
             StartDate: safeIso_(r.StartDate), EndDate: safeIso_(r.EndDate), Active: textOf_(r.Active) !== 'No', CreatedBy: textOf_(r.CreatedBy), CreatedAt: String(r.CreatedAt || ''), CancelledAt: String(r.CancelledAt || '') };
  });
}
function delegLive_(d) { var t = todayIso_(); return d.Active && !d.CancelledAt && d.StartDate <= t && d.EndDate >= t; }
function delegCovers_(d, type) { return d.Types.indexOf('All') >= 0 || d.Types.indexOf(type) >= 0; }
/** Owners whose approvals `code` may give today for `type` (any type when type is empty). */
function delegatorsOf_(code, type) {
  code = String(code).trim();
  return delegAll_().filter(function (d) { return d.ToCode === code && delegLive_(d) && (!type || delegCovers_(d, type)); }).map(function (d) { return d.FromCode; });
}
function delegatesOf_(owner, type) {
  owner = String(owner).trim();
  return delegAll_().filter(function (d) { return d.FromCode === owner && delegLive_(d) && (!type || delegCovers_(d, type)); }).map(function (d) { return d.ToCode; });
}
function canActFor_(actor, owner, type) { actor = String(actor).trim(); owner = String(owner || '').trim(); return !!owner && (actor === owner || delegatorsOf_(actor, type).indexOf(owner) >= 0); }

/** Notifies the person of a step (and whoever acts for him today). */
function notifyStep_(code, reqId, type, who, whoEn) {
  var tn = typeNames_(type);
  notify_(code, 'new-for-manager', reqId, 'طلب ' + tn[0] + ' جديد من ' + who + ' ينتظر قرارك', 'New ' + tn[1] + ' request from ' + whoEn + ' is waiting for your decision');
  delegatesOf_(code, type).forEach(function (d) {
    var o = findEmp_(code) || {}, on = textOf_(o.NameAr) || textOf_(o.NameEn) || code;
    notify_(d, 'new-for-manager', reqId, 'طلب ' + tn[0] + ' من ' + who + ' ينتظر قرارك بالنيابة عن ' + on, 'A ' + tn[1] + ' request from ' + whoEn + ' waits for your decision on behalf of ' + (textOf_(o.NameEn) || on));
  });
}

/** Moves a request after an approval at its current step. Returns {final, next}. Writes the row. */
function advanceReq_(source, hit, actor, onBehalf, note) {
  var chain = chainOf_(hit), step = stepOf_(hit), hist = histOf_(hit), now = new Date().toISOString(), cur = chain[step] || { lv: 'hr' };
  hist.push({ i: step, lv: cur.lv, by: actor, for: onBehalf || '', d: 'Approved', note: note || '', at: now });
  var nx = step + 1, changes = { History: JSON.stringify(hist), Chain: JSON.stringify(chain), Step: nx };
  if (!String(hit.DirectManager || '').trim()) changes.DirectManager = wdApprover_(hit);
  if (cur.lv !== 'hr') changes.ManagerNote = note || '';
  var next = chain[nx] || null;
  if (!next) {
    changes.Status = 'Approved'; changes.DecidedBy = actor; changes.DecidedAt = now; changes.Step = step;
    if (cur.lv !== 'hr') changes.ManagerStatus = 'Approved';
    if (String(hit.WithdrawStatus || '') === 'Pending') changes.WithdrawStatus = 'Closed';
  } else if (next.lv === 'hr') {
    changes.ManagerStatus = 'Approved';
  } else {
    changes.ManagerCode = next.code; changes.ManagerStatus = 'Pending';
  }
  if (cur.lv === 'hr') { changes.Note = note || ''; if (next) { changes.DecidedBy = actor; changes.DecidedAt = now; } }
  updateRowIn_(source, hit.ReqID, changes);
  return { final: !next, next: next };
}
function rejectReq_(source, hit, actor, onBehalf, note) {
  var chain = chainOf_(hit), step = stepOf_(hit), hist = histOf_(hit), cur = chain[step] || { lv: 'hr' }, now = new Date().toISOString();
  hist.push({ i: step, lv: cur.lv, by: actor, for: onBehalf || '', d: 'Rejected', note: note || '', at: now });
  var changes = { History: JSON.stringify(hist), Chain: JSON.stringify(chain), Step: step, Status: 'Rejected' };
  if (cur.lv === 'hr') { changes.Note = note || ''; changes.DecidedBy = actor; changes.DecidedAt = now; }
  else { changes.ManagerStatus = 'Rejected'; changes.ManagerNote = note || ''; }
  if (String(hit.WithdrawStatus || '') === 'Pending') changes.WithdrawStatus = 'Closed';
  updateRowIn_(source, hit.ReqID, changes);
}

/** Decision of the person at the current step (or of whoever acts for him), for personal and management requests. */
function personDecide_(source, emp, reqId, decision, note) {
  var code = codeOf_(emp);
  decision = String(decision || '');
  if (decision !== 'Approved' && decision !== 'Rejected') throw new Error('القرار غير صحيح | Invalid decision');
  note = String(note || '').trim();
  if (note.length > 300) throw new Error('الملاحظة طويلة، اختصرها | The note is too long, shorten it');
  if (decision === 'Rejected' && note.length < 3) throw new Error('اكتب سبب الرفض | Write the reason for rejection');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var rows = source === 'Requests' ? readSheet_(SHEET_REQ) : safeRead_(SHEET_MGRREQ);
    var hit = rows.filter(function (r) { return String(r.ReqID) === String(reqId || ''); })[0];
    var type = hit ? (source === 'Requests' ? String(hit.Type) : String(hit.Kind)) : '';
    var owner = hit ? String(hit.ManagerCode || '').trim() : '';
    if (!hit || !canActFor_(code, owner, type)) throw new Error('الطلب غير موجود | Request not found');
    if (stageOf_(hit) !== 'manager') throw new Error('الطلب اتبتّ فيه بالفعل | This request was already decided');
    if (String(hit.EmpCode).trim() === code) throw new Error('مينفعش تبتّ في طلبك الشخصي | You cannot decide your own request');
    var onBehalf = owner !== code ? owner : '';
    var empCode = String(hit.EmpCode).trim(), e = findEmp_(empCode) || {}, who = textOf_(e.NameAr) || textOf_(e.NameEn) || textOf_(hit.EmpName) || empCode, whoEn = textOf_(e.NameEn) || who;
    var tn = typeNames_(type), chain = chainOf_(hit), cur = chain[stepOf_(hit)] || { lv: 'manager' }, lvl = WF_LABEL_[cur.lv] || WF_LABEL_.manager;
    var act = findEmp_(code) || emp, actName = textOf_(act.NameAr) || textOf_(act.NameEn) || code;
    var nextLv = '';
    if (decision === 'Rejected') {
      rejectReq_(source, hit, code, onBehalf, note);
      notify_(empCode, 'manager-rejected', String(hit.ReqID), 'رفض ' + lvl[0] + ' (' + actName + ') طلب ' + tn[0] + ': ' + note, 'The ' + lvl[1].toLowerCase() + ' (' + (textOf_(act.NameEn) || actName) + ') rejected your ' + tn[1] + ' request: ' + note);
    } else {
      var res = advanceReq_(source, hit, code, onBehalf, note);
      nextLv = res.final ? 'final' : res.next.lv;
      if (res.final) notify_(empCode, 'hr-approved', String(hit.ReqID), 'تمت الموافقة النهائية على طلب ' + tn[0], 'Your ' + tn[1] + ' request got its final approval');
      else if (res.next.lv === 'hr') {
        notify_(empCode, 'manager-approved', String(hit.ReqID), 'وافق ' + lvl[0] + ' على طلب ' + tn[0] + '، وراح لـ HR', 'The ' + lvl[1].toLowerCase() + ' approved your ' + tn[1] + ' request; it went to HR');
        mailHr_(type, textOf_(e.Dept) || textOf_(hit.Dept), who, empCode);
      } else {
        var nl = WF_LABEL_[res.next.lv] || WF_LABEL_.manager, np = findEmp_(res.next.code) || {}, nn = textOf_(np.NameAr) || textOf_(np.NameEn) || res.next.code;
        notify_(empCode, 'manager-approved', String(hit.ReqID), 'وافق ' + lvl[0] + ' على طلب ' + tn[0] + '، وراح لـ ' + nl[0] + ' (' + nn + ')', 'The ' + lvl[1].toLowerCase() + ' approved your ' + tn[1] + ' request; it went to the ' + nl[1].toLowerCase() + ' (' + (textOf_(np.NameEn) || nn) + ')');
        notifyStep_(res.next.code, String(hit.ReqID), type, who, whoEn);
      }
    }
    logEvent_(code, (source === 'Requests' ? 'manager-' : 'mgr-') + decision.toLowerCase(), String(hit.ReqID) + ' for ' + empCode + ' at ' + cur.lv + (onBehalf ? ' on behalf of ' + onBehalf : ''));
  } finally {
    lock.releaseLock();
  }
  return { ok: true, next: nextLv };
}

/* ----- "My documents": the employee's own file in Drive + the HR documents made for him ----- */
/* Employee Files/<code> - <name>/ (the hiring papers HR keeps for him) and, from Employee Documents/<category>/,
   the files named "<label> - <code> - <name>.docx" of the categories (or category/label) listed here. */
var MYDOCS_SHARED = ['HR Letters', 'Contracts/Contract', 'Contracts/GET Contract', 'Contracts/Contract Renewal Annex'];
var MYDOCS_MAX_BYTES = 8 * 1024 * 1024;
function myDocsFiles_(emp) {
  var code = codeOf_(emp), out = [];
  var push = function (f, group, folderName) { if (f.isTrashed()) return; out.push({ id: f.getId(), name: f.getName(), size: f.getSize(), modified: f.getLastUpdated().getTime(), group: group, folder: folderName || '' }); };
  var walk = function (folder, group, depth, label) {
    var fi = folder.getFiles(); while (fi.hasNext()) push(fi.next(), group, label);
    if (depth > 0) { var di = folder.getFolders(); while (di.hasNext()) { var d = di.next(); if (!d.isTrashed()) walk(d, group, depth - 1, d.getName()); } }
  };
  try {
    var ef = fsFolder_(['Employee Files'], false), it = ef.getFolders();
    while (it.hasNext()) {
      var d = it.next(), n = d.getName(), p = n.indexOf(' - '), c = (p > 0 ? n.slice(0, p) : n).trim();
      if (!d.isTrashed() && c === code) walk(d, 'file', 1, '');
    }
  } catch (e) { /* no Employee Files folder yet */ }
  try {
    var ed = fsFolder_(['Employee Documents'], false);
    MYDOCS_SHARED.forEach(function (spec) {
      var parts = String(spec).split('/'), cat = parts[0].trim(), label = (parts[1] || '').trim(), cf;
      try { cf = fsFolder_(['Employee Documents', cat], false); } catch (e) { return; }
      var fi = cf.getFiles();
      while (fi.hasNext()) {
        var f = fi.next(), nm = f.getName(), q = nm.split(' - ');
        if (q.length < 3 || q[1].trim() !== code) continue;
        if (label && q[0].trim() !== label) continue;
        push(f, 'hr', cat);
      }
    });
  } catch (e) { /* no Employee Documents folder yet */ }
  out.sort(function (a, b) { return a.group !== b.group ? (a.group < b.group ? -1 : 1) : (a.folder + a.name).localeCompare(b.folder + b.name); });
  return out;
}
function myDocs_(emp) {
  var e = findEmp_(codeOf_(emp)) || emp, files = myDocsFiles_(emp);
  var dates = [
    { key: 'ContractEnd', ar: 'نهاية العقد', en: 'Contract end', date: safeIso_(e.ContractEnd) },
    { key: 'ProbationEnd', ar: 'نهاية فترة الاختبار', en: 'Probation end', date: safeIso_(e.ProbationEnd) }
  ];
  ['NationalIDExpiry', 'IDExpiry', 'PassportExpiry', 'WorkPermitExpiry', 'ResidencyExpiry', 'LicenseExpiry', 'HealthCertExpiry'].forEach(function (k) {
    var lb = { NationalIDExpiry: ['انتهاء البطاقة', 'National ID expiry'], IDExpiry: ['انتهاء البطاقة', 'ID expiry'], PassportExpiry: ['انتهاء جواز السفر', 'Passport expiry'], WorkPermitExpiry: ['انتهاء تصريح العمل', 'Work permit expiry'], ResidencyExpiry: ['انتهاء الإقامة', 'Residency expiry'], LicenseExpiry: ['انتهاء رخصة القيادة', 'Driving licence expiry'], HealthCertExpiry: ['انتهاء الشهادة الصحية', 'Health certificate expiry'] }[k];
    if (e[k] !== undefined && safeIso_(e[k])) dates.push({ key: k, ar: lb[0], en: lb[1], date: safeIso_(e[k]) });
  });
  logEvent_(codeOf_(emp), 'view-docs', String(files.length));
  return { ok: true, files: files, dates: dates.filter(function (d) { return d.date; }), today: todayIso_() };
}
function myDocGet_(emp, q) {
  var id = String(q.id || ''), hit = myDocsFiles_(emp).filter(function (f) { return f.id === id; })[0];
  if (!hit) throw new Error('الملف غير موجود | File not found');
  if (hit.size > MYDOCS_MAX_BYTES) throw new Error('الملف كبير، اطلبه من HR | The file is too large, ask HR for it');
  var f = DriveApp.getFileById(id), b = f.getBlob();
  logEvent_(codeOf_(emp), 'doc-download', hit.name);
  return { ok: true, name: hit.name, mime: b.getContentType() || fsMimeOf_(hit.name), b64: Utilities.base64Encode(b.getBytes()) };
}

/* ----- month calendar: my leaves / missions / permissions, my shifts, official holidays and days off; a manager also sees his direct reports ----- */
function calItems_(codes, first, last) {
  var set = {}; codes.forEach(function (c) { set[String(c)] = 1; });
  var out = [], seen = {};
  safeRead_(SHEET_REQ).forEach(function (r) {
    var c = String(r.EmpCode).trim(), t = textOf_(r.Type);
    if (!set[c] || !/^(Leave|Mission|Permission)$/.test(t)) return;
    var sg = stageOf_(r); if (sg === 'withdrawn' || sg.indexOf('rejected') === 0) return;
    var f = safeIso_(r.From), to = safeIso_(r.To) || f; if (!f || to < first || f > last) return;
    seen[c + '|' + f + '|' + to] = 1;
    out.push({ code: c, kind: t, sub: textOf_(r.SubType), from: f, to: to, hours: num_(r.Hours), status: sg === 'approved' ? 'approved' : 'pending', reqId: String(r.ReqID) });
  });
  safeRead_(SHEET_LEAVES).forEach(function (r) {
    var c = String(r.EmpCode).trim(); if (!set[c]) return;
    var f = safeIso_(r.From), to = safeIso_(r.To) || f; if (!f || to < first || f > last || seen[c + '|' + f + '|' + to]) return;
    out.push({ code: c, kind: 'Leave', sub: textOf_(r.Type), from: f, to: to, status: 'recorded' });
  });
  return out;
}
function calendar_(emp, q) {
  var ym = /^\d{4}-\d{2}$/.test(String(q.month || '')) ? String(q.month) : todayIso_().slice(0, 7);
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  var first = ym + '-01', last = ym + '-' + ('0' + n).slice(-2), wr = workRules_(), hol = {};
  Object.keys(wr.hol).forEach(function (d) { if (d >= first && d <= last) hol[d] = wr.hol[d]; });
  var code = codeOf_(emp), roster = {}, rm = rosterMine_(emp);
  Object.keys(rm).forEach(function (d) { if (d >= first && d <= last) roster[d] = rm[d]; });
  var res = { ok: true, month: ym, first: first, last: last, genOff: wr.genOff, lastSat: wr.lastSat, holidays: hol, items: calItems_([code], first, last), roster: roster, shifts: rosShifts_(), team: null };
  if (q.team) {
    var reps = reportsOf_(emp);
    if (!reps.length) throw new Error('غير مصرح | Not authorized');
    var names = namesMap_(), people = reps.map(function (r) { var c = codeOf_(r), nm = names[c] || {}; return { code: c, ar: nm.ar || textOf_(r.NameAr), en: nm.en || textOf_(r.NameEn) }; });
    people.sort(function (a, b) { return (a.ar || a.en).localeCompare(b.ar || b.en); });
    res.team = { people: people, items: calItems_(people.map(function (p) { return p.code; }), first, last) };
  }
  return res;
}

/* ----- request thread: what happened to a request (submitted, each approval step, edits, withdrawal) + notes between the employee, the approvers and HR ----- */
var SHEET_CMT = 'ReqComments';
var CMT_HEADERS = ['CmtID', 'Source', 'ReqID', 'At', 'EmpCode', 'Name', 'Text'];
var CMT_MAX_CHARS = 500, CMT_PER_DAY = 40;
function reqFind_(source, reqId) {
  source = source === 'MgrRequests' ? 'MgrRequests' : 'Requests';
  var rows = source === 'Requests' ? readSheet_(SHEET_REQ) : safeRead_(SHEET_MGRREQ);
  var hit = rows.filter(function (r) { return String(r.ReqID) === String(reqId || ''); })[0] || null;
  return { source: source, hit: hit };
}
/** Who may read / write the thread: the owner, anyone on the approval path (or acting for him), HR approvers whose scope covers it, admins. */
function reqRole_(emp, source, hit) {
  var code = codeOf_(emp), type = source === 'Requests' ? textOf_(hit.Type) : textOf_(hit.Kind);
  if (String(hit.EmpCode).trim() === code) return 'owner';
  if (inInbox_(code, hit, type)) return 'approver';
  if (chainOf_(hit).some(function (s) { return String(s.code || '') === code; })) return 'approver';
  if (adminCodes_().indexOf(code) >= 0) return 'hr';
  var sc = null; try { sc = approverScope_(emp); } catch (e) { sc = null; }
  if (sc && sc.approver) {
    var e = findEmpAny_(String(hit.EmpCode).trim()) || {};
    if (scopeAllows_(sc, type, textOf_(hit.Dept) || textOf_(e.Dept), clsNorm_(e.Classification))) return 'hr';
  }
  return '';
}
function reqThread_(emp, q) {
  var f = reqFind_(q.source, q.reqId), hit = f.hit;
  if (!hit || !reqRole_(emp, f.source, hit)) throw new Error('الطلب غير موجود | Request not found');
  var names = namesMap_(), nm = function (c) { var n = names[String(c || '').trim()] || {}; return { code: String(c || '').trim(), ar: n.ar || '', en: n.en || n.ar || '' }; };
  var owner = String(hit.EmpCode).trim(), ev = [];
  ev.push({ at: textOf_(hit.SubmittedAt), kind: 'submitted', who: nm(owner) });
  histOf_(hit).forEach(function (h) { ev.push({ at: textOf_(h.at), kind: h.d === 'Rejected' ? 'rejected' : 'approved', lv: h.lv || '', who: nm(h.by), forWho: h.for ? nm(h.for) : null, note: textOf_(h.note) }); });
  var hasHr = histOf_(hit).some(function (h) { return h.lv === 'hr'; });
  if (!hasHr && textOf_(hit.DecidedAt) && /Approved|Rejected/.test(textOf_(hit.Status))) ev.push({ at: textOf_(hit.DecidedAt), kind: textOf_(hit.Status) === 'Rejected' ? 'rejected' : 'approved', lv: 'hr', who: nm(hit.DecidedBy), note: textOf_(hit.Note) });
  if (textOf_(hit.EditedAt)) ev.push({ at: textOf_(hit.EditedAt), kind: 'edited', who: nm(owner) });
  if (textOf_(hit.WithdrawAt)) ev.push({ at: textOf_(hit.WithdrawAt), kind: textOf_(hit.Status) === 'Withdrawn' ? 'withdrawn' : 'withdraw-asked', who: nm(owner), note: textOf_(hit.WithdrawReason), status: textOf_(hit.WithdrawStatus) });
  var files = attList_(hit).map(function (a) { return { id: a.id, name: a.name, size: a.size }; });
  var cm = safeRead_(SHEET_CMT).filter(function (c) { return String(c.ReqID) === String(hit.ReqID) && String(c.Source || 'Requests') === f.source; }).map(function (c) {
    var w = nm(c.EmpCode); if (!w.ar && !w.en) { w.ar = textOf_(c.Name); w.en = textOf_(c.Name); }
    return { at: textOf_(c.At), kind: 'comment', who: w, note: textOf_(c.Text), mine: String(c.EmpCode).trim() === codeOf_(emp) };
  });
  var all = ev.concat(cm).filter(function (x) { return x.at; });
  all.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
  return { ok: true, source: f.source, reqId: String(hit.ReqID), items: all, files: files, owner: nm(owner) };
}
function reqComment_(emp, q) {
  var text = String(q.text || '').replace(/\s+$/g, '').trim();
  if (text.length < 2) throw new Error('اكتب الملاحظة | Write the note');
  if (text.length > CMT_MAX_CHARS) throw new Error('الملاحظة طويلة، اختصرها | The note is too long, shorten it');
  var code = codeOf_(emp);
  if (!bump_(dayKey_(code, 'cmt'), CMT_PER_DAY)) throw new Error('وصلت للحد اليومي للملاحظات | You reached today\'s limit of notes');
  var f = reqFind_(q.source, q.reqId), hit = f.hit;
  if (!hit || !reqRole_(emp, f.source, hit)) throw new Error('الطلب غير موجود | Request not found');
  var me = findEmp_(code) || emp, myName = textOf_(me.NameAr) || textOf_(me.NameEn) || code, myEn = textOf_(me.NameEn) || myName;
  ensureSheet_(SHEET_CMT, CMT_HEADERS);
  var at = new Date().toISOString();
  appendObj_(SHEET_CMT, { CmtID: 'C' + Date.now() + '-' + Utilities.getUuid().slice(0, 4), Source: f.source, ReqID: String(hit.ReqID), At: at, EmpCode: code, Name: myName, Text: text });
  var who = {}, add = function (c) { c = String(c || '').trim().replace(/\.0+$/, ''); if (c && c !== code) who[c] = 1; };
  add(hit.EmpCode); add(hit.ManagerCode); add(hit.DirectManager);
  chainOf_(hit).forEach(function (s) { add(s.code); });
  histOf_(hit).forEach(function (h) { add(h.by); });
  add(hit.DecidedBy);
  safeRead_(SHEET_CMT).forEach(function (c) { if (String(c.ReqID) === String(hit.ReqID)) add(c.EmpCode); });
  var type = f.source === 'Requests' ? textOf_(hit.Type) : textOf_(hit.Kind), tn = typeNames_(type), short = text.length > 80 ? text.slice(0, 80) + '…' : text;
  Object.keys(who).forEach(function (c) { notify_(c, 'req-comment', String(hit.ReqID), myName + ' كتب ملاحظة على طلب ' + tn[0] + ': ' + short, myEn + ' wrote a note on the ' + tn[1] + ' request: ' + short); });
  logEvent_(code, 'req-comment', f.source + ':' + hit.ReqID);
  return { ok: true, at: at };
}

/** Steps of a request for display: label, person, state (done / current / next / rejected / skipped), who decided and when. */
function stepsView_(r, names) {
  var chain = chainOf_(r), step = stepOf_(r), hist = histOf_(r), st = String(r.Status || 'Pending'), sg = stageOf_(r);
  var nm = function (c) { var n = names[String(c)] || {}; return { ar: n.ar || '', en: n.en || n.ar || '' }; };
  return chain.map(function (s, i) {
    var h = hist.filter(function (x) { return x.i === i; }).pop() || null, state;
    if (h) state = h.d === 'Rejected' ? 'rejected' : 'done';
    else if (sg === 'withdrawn' || sg.indexOf('rejected') === 0) state = 'skipped';
    else if (st === 'Approved') state = 'done';
    else if (i < step) state = 'done';
    else if (i === step) state = 'current';
    else state = 'next';
    var p = s.code ? nm(s.code) : { ar: '', en: '' }, by = h ? nm(h.by) : null, fo = h && h.for ? nm(h.for) : null;
    return { lv: s.lv, code: s.code || '', nameAr: p.ar, nameEn: p.en, state: state, by: h ? h.by : '', byAr: by ? by.ar : '', byEn: by ? by.en : '', forAr: fo ? fo.ar : '', forEn: fo ? fo.en : '', at: h ? h.at : '', note: h ? h.note : '' };
  });
}
var NAMES_ = null;
function namesMap_() {
  if (NAMES_) return NAMES_;
  NAMES_ = namesMapRaw_(); return NAMES_;
}
function namesMapRaw_() { var o = {}; readSheet_(SHEET_EMP).forEach(function (e) { o[codeOf_(e)] = { ar: textOf_(e.NameAr) || textOf_(e.NameEn), en: textOf_(e.NameEn) || textOf_(e.NameAr) }; }); return o; }

/* ----- delegation routes ----- */
function isChainPerson_(code) {
  if (settingText_('HR_MANAGER') === code) return true;
  var pm = jsonSetting_('PLANT_MANAGERS', {}), dh = jsonSetting_('DEPT_HEADS', {});
  return Object.keys(pm).some(function (k) { return String(pm[k]) === code; }) || Object.keys(dh).some(function (k) { return String(dh[k]) === code; });
}
function canDelegate_(emp) { var code = codeOf_(emp); return reportsOf_(emp).length > 0 || approverScopeOwn_(emp).approver || isChainPerson_(code); }
function delegMine_(emp) {
  var code = codeOf_(emp), names = namesMap_(), t = todayIso_();
  var view = function (d) { var f = names[d.FromCode] || {}, to = names[d.ToCode] || {}; return Object.assign({}, d, { FromAr: f.ar || '', FromEn: f.en || '', ToAr: to.ar || '', ToEn: to.en || '', Live: delegLive_(d), Ended: d.EndDate < t || !!d.CancelledAt || !d.Active }); };
  var all = delegAll_();
  var people = canDelegate_(emp) ? activeEmps_().filter(function (e) { return codeOf_(e) !== code; }).map(function (e) { return { EmpCode: codeOf_(e), NameAr: textOf_(e.NameAr), NameEn: textOf_(e.NameEn), Dept: textOf_(e.Dept) }; }) : [];
  return { ok: true, canDelegate: canDelegate_(emp), types: APPR_TYPES.slice(), maxDays: DELEG_MAX_DAYS,
           out: all.filter(function (d) { return d.FromCode === code; }).map(view).sort(function (a, b) { return a.CreatedAt < b.CreatedAt ? 1 : -1; }).slice(0, 20),
           inn: all.filter(function (d) { return d.ToCode === code && !d.CancelledAt && d.Active && d.EndDate >= t; }).map(view), people: people };
}
function delegSave_(emp, q) {
  var code = codeOf_(emp);
  if (!canDelegate_(emp)) throw new Error('مفيش عندك صلاحيات اعتماد تفوّضها | You have no approvals to delegate');
  var to = String(q.to || '').trim().replace(/\.0+$/, '');
  if (!to || to === code) throw new Error('اختار الموظف اللي هتفوّضه | Choose the employee to delegate to');
  if (!findEmp_(to)) throw new Error('الموظف غير موجود أو غير نشط | The employee was not found or is inactive');
  var types = (Array.isArray(q.types) ? q.types : []).filter(function (t) { return APPR_TYPES.indexOf(t) >= 0; });
  if (!types.length) throw new Error('اختار نوع طلب واحد على الأقل | Choose at least one request type');
  var from = String(q.from || ''), until = String(q.until || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('اختار تاريخ البداية والنهاية | Choose the start and end dates');
  if (until < from) throw new Error('تاريخ النهاية قبل البداية | The end date is before the start date');
  if (until < todayIso_()) throw new Error('تاريخ النهاية فات | The end date has passed');
  if (daysBetween_(from, until) + 1 > DELEG_MAX_DAYS) throw new Error('أقصى مدة للتفويض ' + DELEG_MAX_DAYS + ' يوم | A delegation lasts at most ' + DELEG_MAX_DAYS + ' days');
  var clash = delegAll_().filter(function (d) { return d.FromCode === code && d.Active && !d.CancelledAt && d.EndDate >= from && d.StartDate <= until && d.Types.some(function (t) { return types.indexOf(t) >= 0; }); })[0];
  if (clash) throw new Error('فيه تفويض تاني لنفس الأنواع في نفس الفترة، ألغيه الأول | Another delegation covers the same types in this period; cancel it first');
  ensureSheet_(SHEET_DELEG, DELEG_HEADERS);
  var id = 'D' + Date.now().toString(36).toUpperCase();
  DELEG_ = null;
  appendObj_(SHEET_DELEG, { DelegID: id, FromCode: code, ToCode: to, Types: types.join(','), StartDate: from, EndDate: until, Active: 'Yes', CreatedBy: code, CreatedAt: new Date().toISOString(), CancelledAt: '' });
  logEvent_(code, 'delegation-add', id + ' -> ' + to + ' ' + types.join(',') + ' ' + from + '..' + until);
  var me = textOf_(emp.NameAr) || textOf_(emp.NameEn), tnl = types.map(function (t) { return typeNames_(t)[0]; }).join('، '), tnlEn = types.map(function (t) { return typeNames_(t)[1]; }).join(', ');
  notify_(to, 'delegation', id, me + ' فوّضك تعتمد بالنيابة عنه (' + tnl + ') من ' + from + ' لحد ' + until, (textOf_(emp.NameEn) || me) + ' delegated approvals to you (' + tnlEn + ') from ' + from + ' to ' + until);
  return delegMine_(emp);
}
function delegCancel_(emp, q) {
  var code = codeOf_(emp), id = String(q.id || ''), admin = adminCodes_().indexOf(code) >= 0;
  var d = delegAll_().filter(function (x) { return x.DelegID === id; })[0];
  if (!d || (d.FromCode !== code && d.ToCode !== code && !admin)) throw new Error('التفويض غير موجود | Delegation not found');
  updateDelegRow_(id, { Active: 'No', CancelledAt: new Date().toISOString() }); DELEG_ = null;
  logEvent_(code, 'delegation-cancel', id);
  if (d.ToCode !== code) notify_(d.ToCode, 'delegation-end', id, 'اتلغى التفويض ' + id, 'Delegation ' + id + ' was cancelled');
  return q.admin ? delegAdmin_(emp) : delegMine_(emp);
}
function updateDelegRow_(id, changes) {
  var sh = sheetOrThrow_(SHEET_DELEG), vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); }), ic = head.indexOf('DelegID');
  for (var r = 1; r < vals.length; r++) if (String(vals[r][ic]) === id) { Object.keys(changes).forEach(function (k) { sh.getRange(r + 1, head.indexOf(k) + 1).setValue(cs_(changes[k])); }); READ_CACHE_ = READ_CACHE_ ? {} : null; return; }
  throw new Error('التفويض غير موجود | Delegation not found');
}
function delegAdmin_(emp) {
  requireAdmin_(emp);
  var names = namesMap_(), t = todayIso_();
  return { ok: true, rows: delegAll_().map(function (d) { var f = names[d.FromCode] || {}, to = names[d.ToCode] || {}; return Object.assign({}, d, { FromAr: f.ar || '', FromEn: f.en || '', ToAr: to.ar || '', ToEn: to.en || '', Live: delegLive_(d), Ended: d.EndDate < t || !!d.CancelledAt || !d.Active }); })
    .sort(function (a, b) { return a.CreatedAt < b.CreatedAt ? 1 : -1; }).slice(0, 300) };
}

/** Admin: who each department's head and VP are, and the chain a given employee would get. */
function wfHeads_() {
  var depts = {}, names = namesMap_();
  activeEmps_().forEach(function (e) { var d = textOf_(e.Dept); if (d) (depts[d] = depts[d] || []).push(e); });
  var over = jsonSetting_('DEPT_HEADS', {});
  return Object.keys(depts).sort().map(function (d) {
    var m = depts[d], vp = m.filter(isVp_)[0] || null, c = m.filter(function (e) { return !isVp_(e) && levelOf_(e) < 99; }).sort(function (a, b) { return levelOf_(a) - levelOf_(b) || (codeOf_(a) < codeOf_(b) ? -1 : 1); });
    var auto = c[0] || null, oc = String(over[d] || '').trim();
    var pick = function (e) { return e ? { code: codeOf_(e), name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), grade: textOf_(e.JobGrade), pos: textOf_(e.Position) } : null; };
    return { dept: d, head: pick(auto), vp: pick(vp), override: oc, overrideName: oc && names[oc] ? names[oc].ar : '', count: m.length };
  });
}
function wfPreview_(emp, q) {
  requireAdmin_(emp);
  var target = findEmp_(String(q.empCode || '').trim());
  if (!target) throw new Error('الموظف غير موجود أو غير نشط | The employee was not found or is inactive');
  var names = namesMap_(), out = {};
  Object.keys(WF_DEFAULT_).forEach(function (t) { out[t] = resolveChain_(target, t).map(function (s) { var n = s.code ? names[s.code] || {} : {}; return { lv: s.lv, code: s.code || '', name: n.ar || '', nameEn: n.en || '' }; }); });
  return { ok: true, emp: { code: codeOf_(target), name: textOf_(target.NameAr) || textOf_(target.NameEn), dept: textOf_(target.Dept), cls: clsNorm_(target.Classification) }, chains: out };
}

/* ======================================================================
 *  HR actions raised by managers (MgrRequests, Kind = Action): penalty, reward, warning, referral to investigation.
 *  Penalties follow Egyptian Labour Law 14 of 2025: Art. 139 (list), 140/143 (deduction ≤ 5 days per violation and per month),
 *  141 (investigation before a penalty; oral only for a warning or a deduction ≤ 1 day; start within 7 days), 138 (decision within
 *  30 days of the end of the investigation), 145 (precautionary suspension ≤ 60 days with full pay), 148 (dismissal by the labour court).
 *  Confidential: only the submitting manager, the people on the approval path and HR approvers with the "Action" type see them.
 * ====================================================================== */
var ACTION_COLS_ = ['ActionType', 'ActionSub', 'ActionValue', 'TargetCode', 'TargetName', 'IncidentDate', 'InvestigationMode', 'InvestigationDate', 'SuspensionDays', 'Attachments'];
var ACTION_TYPES_ = ['Penalty', 'Reward', 'Warning', 'Investigation'];
var PENALTIES_ = {
  WrittenWarning: { ar: 'إنذار كتابي', en: 'Written warning', unit: '', values: [], oral: true },
  Deduction: { ar: 'خصم من الأجر الأساسي', en: 'Deduction from basic wage', unit: 'days', values: [0.25, 0.5, 1, 2, 3, 4, 5], oralMax: 1 },
  DelayIncrement: { ar: 'تأجيل العلاوة السنوية', en: 'Delay of the annual increment', unit: 'months', values: [1, 2, 3] },
  WithholdIncrement: { ar: 'الحرمان من جزء من العلاوة السنوية', en: 'Withholding part of the annual increment', unit: 'percent', values: [10, 20, 30, 40, 50] },
  DelayPromotion: { ar: 'تأجيل الترقية', en: 'Delay of promotion', unit: 'months', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  ReduceWage: { ar: 'خفض الأجر الأساسي بمقدار علاوة', en: 'Reduce the basic wage by one increment', unit: '', values: [] },
  Demotion: { ar: 'الخفض لوظيفة في الدرجة الأدنى مباشرة (بدون خفض الأجر)', en: 'Demotion to the next lower grade (no pay cut)', unit: '', values: [] },
  DismissalRequest: { ar: 'طلب فصل (يُعرض على المحكمة العمالية)', en: 'Dismissal request (goes to the labour court)', unit: '', values: [] }
};
var REWARDS_ = {
  Money: { ar: 'مكافأة مالية', en: 'Cash reward', unit: 'EGP', min: 1, max: 1000000 },
  LeaveDays: { ar: 'أيام إجازة مكافأة', en: 'Reward leave days', unit: 'days', values: [1, 2, 3, 4, 5] },
  Certificate: { ar: 'شهادة تقدير', en: 'Certificate of appreciation', unit: '', values: [] }
};
var ACTION_MONTH_DEDUCT_MAX = 5, ACTION_MAX_FILES = 3, ACTION_FOLDER_ID = '';

function actionMonthDeduct_(target, ym) {
  return safeRead_(SHEET_MGRREQ).filter(function (r) {
    if (textOf_(r.Kind) !== 'Action' || textOf_(r.ActionType) !== 'Penalty' || textOf_(r.ActionSub) !== 'Deduction') return false;
    if (String(r.TargetCode).trim() !== target || String(r.ReqID) === SKIP_REQ_ID) return false;
    var sg = stageOf_(r); if (sg === 'withdrawn' || sg.indexOf('rejected') === 0) return false;
    return String(r.SubmittedAt || '').slice(0, 7) === ym;
  }).reduce(function (a, r) { return a + (Number(r.ActionValue) || 0); }, 0);
}

/** Validates an action and fills its row fields. */
function actionFields_(emp, q, row) {
  mgrSheet_(); ensureCols_(SHEET_MGRREQ, ACTION_COLS_);
  var me = String(emp.EmpCode).trim(), tc = String(q.target || '').trim().replace(/\.0+$/, '');
  var t = findEmp_(tc);
  if (!t || tc === me) throw new Error('اختار الموظف من إدارتك | Choose the employee from your department');
  if (!isUnder_(t, me)) throw new Error('الموظف ' + tc + ' مش تابع ليك | Employee ' + tc + ' does not report to you');
  var type = String(q.actionType || ''), sub = String(q.actionSub || ''), today = todayIso_();
  if (ACTION_TYPES_.indexOf(type) < 0) throw new Error('نوع الإجراء غير صحيح | Invalid action type');
  var inc = isoDate_(q.incidentDate);
  if (inc > today) throw new Error('تاريخ الواقعة لازم يكون النهارده أو قبله | The incident date must be today or earlier');
  var value = '', invMode = '', invDate = '', susp = '';
  if (type === 'Penalty') {
    var p = PENALTIES_[sub]; if (!p) throw new Error('اختار الجزاء من القائمة | Choose the penalty from the list');
    if (p.values.length) {
      value = Number(q.actionValue);
      if (p.values.indexOf(value) < 0) throw new Error('القيمة مش من المسموح للجزاء ده | The value is not allowed for this penalty');
    }
    invMode = String(q.investigationMode || '');
    var oralOk = p.oral || (p.oralMax && value <= p.oralMax);
    if (invMode !== 'written' && !(oralOk && invMode === 'oral')) throw new Error(oralOk ? 'حدد إن التحقيق اتعمل (كتابي أو شفهي) | State that the investigation was done (written or oral)' : 'الجزاء ده لازم قبله تحقيق كتابي (المادة 141) | This penalty needs a written investigation first (Art. 141)');
    invDate = isoDate_(q.investigationDate);
    if (invDate < inc) throw new Error('تاريخ التحقيق قبل تاريخ الواقعة | The investigation date is before the incident date');
    if (invDate > today) throw new Error('تاريخ انتهاء التحقيق لازم يكون النهارده أو قبله | The investigation end date must be today or earlier');
    if (daysBetween_(invDate, today) > 30) throw new Error('عدّى أكتر من 30 يوم على انتهاء التحقيق، مينفعش توقيع الجزاء (المادة 138) | More than 30 days passed since the investigation ended; the penalty can no longer be imposed (Art. 138)');
    if (sub === 'Deduction') {
      var used = actionMonthDeduct_(tc, today.slice(0, 7));
      if (used + value > ACTION_MONTH_DEDUCT_MAX) throw new Error('الخصومات على الموظف في الشهر ده هتعدّي ' + ACTION_MONTH_DEDUCT_MAX + ' أيام (المتسجل ' + used + ') (المادتين 140 و143) | Deductions this month would exceed ' + ACTION_MONTH_DEDUCT_MAX + ' days (already ' + used + ') (Art. 140, 143)');
    }
  } else if (type === 'Reward') {
    var rw = REWARDS_[sub]; if (!rw) throw new Error('اختار نوع المكافأة | Choose the reward type');
    if (sub === 'Money') { value = Math.round(Number(q.actionValue) * 100) / 100; if (!(value >= rw.min && value <= rw.max)) throw new Error('اكتب مبلغ المكافأة | Enter the reward amount'); }
    else if (rw.values.length) { value = Number(q.actionValue); if (rw.values.indexOf(value) < 0) throw new Error('القيمة غير صحيحة | Invalid value'); }
  } else if (type === 'Warning') {
    sub = 'Warning';
  } else {
    sub = 'Referral';
    susp = Math.floor(Number(q.suspensionDays || 0));
    if (!(susp >= 0 && susp <= 60)) throw new Error('الوقف الاحتياطي من 0 لـ 60 يوم بأجر كامل (المادة 145) | Precautionary suspension is 0 to 60 days with full pay (Art. 145)');
  }
  row.ActionType = type; row.ActionSub = sub; row.ActionValue = value; row.TargetCode = tc; row.TargetName = textOf_(t.NameAr) || textOf_(t.NameEn);
  row.IncidentDate = inc; row.InvestigationMode = invMode; row.InvestigationDate = invDate; row.SuspensionDays = susp; row.Reason = type;
  row.Attachments = row.Attachments || '[]';
}

function actionFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = ACTION_FOLDER_ID || props.getProperty('ACTION_FOLDER_ID') || '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  var f = DriveApp.createFolder('FlexPET HR Actions (confidential)');
  props.setProperty('ACTION_FOLDER_ID', f.getId());
  return f;
}
function actionAttach_(emp, reqId, file) {
  var code = String(emp.EmpCode).trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var hit = ownReq_(emp, 'MgrRequests', reqId);
    if (textOf_(hit.Kind) !== 'Action') throw new Error('المرفقات للإجراءات الإدارية بس | Attachments are for HR actions only');
    if (!untouched_(hit)) throw new Error(ACTED_MSG_);
    var list = attList_(hit);
    if (list.length >= ACTION_MAX_FILES) throw new Error('الحد الأقصى ' + ACTION_MAX_FILES + ' ملفات | At most ' + ACTION_MAX_FILES + ' files');
    var mime = String(file.mime || '').toLowerCase();
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime) && mime !== 'application/pdf') throw new Error('الملف لازم يكون صورة أو PDF | The file must be an image or a PDF');
    var bytes = Utilities.base64Decode(String(file.data || ''));
    if (!bytes.length) throw new Error('الملف فاضي | The file is empty');
    if (bytes.length > SICK_MAX_BYTES) throw new Error('حجم الملف أكبر من ' + Math.round(SICK_MAX_BYTES / 1048576) + ' ميجا | The file is larger than ' + Math.round(SICK_MAX_BYTES / 1048576) + ' MB');
    var name = String(file.name || 'document').replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 80);
    var f = actionFolder_().createFile(Utilities.newBlob(bytes, mime, hit.ReqID + '_' + (list.length + 1) + '_' + name));
    list.push({ id: f.getId(), name: name, mime: mime, size: bytes.length, at: new Date().toISOString() });
    updateRowIn_(SHEET_MGRREQ, hit.ReqID, { Attachments: JSON.stringify(list) });
    logEvent_(code, 'attach', hit.ReqID + ' ' + name);
    return { ok: true, files: list.map(function (a) { return { id: a.id, name: a.name, size: a.size }; }) };
  } finally {
    lock.releaseLock();
  }
}
/** A file of a management request (HR action): the submitter, anyone on its approval path (or acting for them) and HR approvers in scope. */
function mgrFile_(emp, reqId, fileId) {
  var code = String(emp.EmpCode).trim();
  var hit = safeRead_(SHEET_MGRREQ).filter(function (r) { return String(r.ReqID) === String(reqId || ''); })[0];
  if (!hit) throw new Error('الطلب غير موجود | Request not found');
  var a = attList_(hit).filter(function (x) { return x.id === String(fileId || ''); })[0];
  if (!a) throw new Error('الملف غير موجود | File not found');
  var kind = textOf_(hit.Kind), ok = String(hit.EmpCode).trim() === code;
  if (!ok) ok = chainOf_(hit).some(function (s) { return s.code && canActFor_(code, s.code, kind); });
  if (!ok) { var sc = approverScope_(emp); ok = sc.approver && scopeAllows_(sc, kind, textOf_(hit.Dept), clsOfCode_(hit.EmpCode)); }
  if (!ok) throw new Error('غير مصرح | Not authorized');
  var blob = DriveApp.getFileById(a.id).getBlob();
  logEvent_(code, 'view-attachment', hit.ReqID + ' ' + a.name);
  return { ok: true, name: a.name, mime: a.mime, data: Utilities.base64Encode(blob.getBytes()) };
}
function actionOptions_() {
  var map = function (o) { return Object.keys(o).map(function (k) { return { key: k, ar: o[k].ar, en: o[k].en, unit: o[k].unit, values: o[k].values || [], oral: !!o[k].oral, oralMax: o[k].oralMax || 0 }; }); };
  return { penalties: map(PENALTIES_), rewards: map(REWARDS_), monthMax: ACTION_MONTH_DEDUCT_MAX, maxFiles: ACTION_MAX_FILES };
}

/** true when `me` is somewhere above the employee in the reporting line */
function isUnder_(e, me) {
  var by = {}; activeEmps_().forEach(function (x) { by[codeOf_(x)] = x; });
  var cur = e, seen = {};
  for (var i = 0; i < 15 && cur; i++) {
    var mc = String(cur.ManagerCode || '').trim().replace(/\.0+$/, '');
    if (!mc || seen[mc]) return false;
    if (mc === me) return true;
    seen[mc] = 1; cur = by[mc];
  }
  return false;
}

/* ======================================================================
 *  Engagement: surveys / polls / quizzes, greetings (occasions + birthdays), custody & assets.
 *  HR manages them from the HR app (admins only); the portal shows each employee only what is addressed to them.
 *  Times are Cairo local time written as yyyy-MM-ddTHH:mm.
 * ====================================================================== */
var SHEET_SV = 'Surveys', SV_HEADERS = ['SurveyID', 'Kind', 'Title', 'Description', 'Questions', 'Target', 'StartAt', 'EndAt', 'Anonymous', 'PassMark', 'ShowResult', 'Active', 'CreatedBy', 'CreatedAt', 'UpdatedAt'];
var SHEET_SVA = 'SurveyAnswers', SVA_HEADERS = ['SurveyID', 'EmpKey', 'EmpCode', 'Dept', 'AnsweredAt', 'Answers', 'Score', 'Total'];
var SHEET_GR = 'Greetings', GR_HEADERS = ['GreetID', 'Kind', 'Title', 'Body', 'Images', 'Target', 'ShowAt', 'EndAt', 'Active', 'CreatedBy', 'CreatedAt', 'BodyEn'];   // BodyEn: optional English text, shown when the portal is in English
var SHEET_GRS = 'GreetingsSeen', GRS_HEADERS = ['GreetID', 'EmpCode', 'Year', 'SeenAt'];
var SHEET_AS = 'Assets', AS_HEADERS = ['AssetID', 'EmpCode', 'Category', 'Description', 'AssetCode', 'Serial', 'IssuedAt', 'Condition', 'Value', 'Status', 'ReturnedAt', 'Notes', 'AckAt', 'UpdatedAt', 'UpdatedBy'];
var SV_KINDS_ = ['Survey', 'Poll', 'Quiz'], SV_QTYPES_ = ['single', 'multi', 'rating', 'text'];
var AS_CATS_ = ['Laptop', 'Desktop', 'Mobile', 'SIM', 'Tablet', 'Tools', 'Equipment', 'PPE', 'Vehicle', 'Keys', 'Card', 'Other'];
var GR_SHOW_DAYS = 7, GR_MAX_IMAGES = 4, GR_MAX_BYTES = 3 * 1024 * 1024;

function nowLocal_() { return Utilities.formatDate(new Date(), TZ_, "yyyy-MM-dd'T'HH:mm:ss").slice(0, 16); }
/** A sheet cell as yyyy-MM-ddTHH:mm (Sheets may turn the text into a date). */
function stamp_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ_, "yyyy-MM-dd'T'HH:mm:ss").slice(0, 16);
  var s = String(v == null ? '' : v).trim().replace(' ', 'T');
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) ? s.slice(0, 16) : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T00:00' : '';
}
function stampIn_(v, what) {
  var s = String(v || '').trim().replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.slice(0, 16))) throw new Error('اختار ' + what[0] + ' | Choose the ' + what[1]);
  return s.slice(0, 16);
}
function plusDays_(st, n) { var d = new Date(st.slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) + st.slice(10); }
function jsonOf_(v, fb) { try { var o = JSON.parse(String(v || '')); return o == null ? fb : o; } catch (e) { return fb; } }
function isOn_(v) { return !/^(no|n|false|0|لا|deleted)$/i.test(textOf_(v)); }
/** Rewrites one row found by its id column (adds missing columns). */
function updateById_(sheetName, idCol, id, changes) {
  var sh = ensureCols_(sheetName, Object.keys(changes));
  var vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); }), ic = head.indexOf(idCol);
  for (var r = 1; r < vals.length; r++) {
    if (String(vals[r][ic]) !== String(id)) continue;
    Object.keys(changes).forEach(function (k) { sh.getRange(r + 1, head.indexOf(k) + 1).setValue(cs_(changes[k])); });
    READ_CACHE_ = READ_CACHE_ ? {} : null;
    return true;
  }
  throw new Error('العنصر غير موجود | Item not found');
}

/* ---------- audience: { mode: all | depts | emps, list: [...] } ---------- */
function targetIn_(t) {
  t = t && typeof t === 'object' ? t : { mode: 'all' };
  var mode = ['all', 'depts', 'emps'].indexOf(t.mode) >= 0 ? t.mode : 'all';
  var list = (Array.isArray(t.list) ? t.list : []).map(function (x) { return String(x).trim(); }).filter(Boolean).slice(0, 2000);
  if (mode !== 'all' && !list.length) throw new Error('اختار الموظفين أو الإدارات | Choose the employees or departments');
  if (mode === 'emps') { var codes = {}; activeEmps_().forEach(function (e) { codes[codeOf_(e)] = 1; }); var bad = list.filter(function (c) { return !codes[c]; }); if (bad.length) throw new Error('أكواد مش موجودة: ' + bad.slice(0, 5).join(', ') + ' | Unknown codes: ' + bad.slice(0, 5).join(', ')); }
  return { mode: mode, list: mode === 'all' ? [] : list };
}
function targetHit_(t, emp) {
  t = typeof t === 'string' ? jsonOf_(t, { mode: 'all' }) : (t || { mode: 'all' });
  if (!t.mode || t.mode === 'all') return true;
  var list = (t.list || []).map(function (x) { return String(x).trim().toLowerCase(); });
  if (t.mode === 'emps') return list.indexOf(codeOf_(emp).toLowerCase()) >= 0;
  return list.indexOf(textOf_(emp.Dept).toLowerCase()) >= 0;
}
function targetCount_(t) { return activeEmps_().filter(function (e) { return targetHit_(t, e); }).length; }

/* ---------- surveys, polls and quizzes ---------- */
function svRows_() { return safeRead_(SHEET_SV).filter(function (s) { return textOf_(s.SurveyID) && !/^deleted$/i.test(textOf_(s.Active)); }); }
function svKey_(id, code) { return hashValue_('sv:' + id, code).slice(0, 32); }
function svState_(s, now) {
  if (!isOn_(s.Active)) return 'off';
  var st = stamp_(s.StartAt), en = stamp_(s.EndAt);
  if (st && now < st) return 'scheduled';
  if (en && now >= en) return 'ended';
  return 'active';
}
function svQuestions_(s, withKey) {
  return (jsonOf_(s.Questions, []) || []).map(function (q) {
    var o = { id: q.id, type: q.type, text: q.text, options: q.options || [], required: q.required !== false };
    if (withKey && q.correct != null) o.correct = q.correct;
    return o;
  });
}
function svPublic_(s, withKey) {
  return { SurveyID: textOf_(s.SurveyID), Kind: textOf_(s.Kind) || 'Survey', Title: textOf_(s.Title), Description: textOf_(s.Description), StartAt: stamp_(s.StartAt), EndAt: stamp_(s.EndAt),
           Anonymous: /^yes$/i.test(textOf_(s.Anonymous)), PassMark: num_(s.PassMark), ShowResult: /^yes$/i.test(textOf_(s.ShowResult)), Questions: svQuestions_(s, withKey) };
}
/** Choice counts, rating averages and the text answers of one survey. */
function svAggregate_(s, answers) {
  var qs = svQuestions_(s, true);
  return qs.map(function (q) {
    var o = { id: q.id, type: q.type, text: q.text, options: q.options, n: 0 };
    if (q.type === 'single' || q.type === 'multi') o.counts = q.options.map(function () { return 0; });
    if (q.type === 'rating') { o.counts = [0, 0, 0, 0, 0]; o.avg = 0; }
    if (q.type === 'text') o.texts = [];
    if (q.correct != null) o.correct = q.correct;
    var sum = 0;
    answers.forEach(function (a) {
      var v = (jsonOf_(a.Answers, {}) || {})[q.id];
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return;
      o.n++;
      if (q.type === 'single' && o.counts[v] !== undefined) o.counts[v]++;
      if (q.type === 'multi') (Array.isArray(v) ? v : []).forEach(function (i) { if (o.counts[i] !== undefined) o.counts[i]++; });
      if (q.type === 'rating' && v >= 1 && v <= 5) { o.counts[v - 1]++; sum += Number(v); }
      if (q.type === 'text') o.texts.push(String(v));
    });
    if (q.type === 'rating') o.avg = o.n ? Math.round(sum / o.n * 100) / 100 : 0;
    return o;
  });
}
function surveysMine_(emp) {
  if (typesOff_().indexOf('Surveys') >= 0) return { ok: true, rows: [], pending: 0 };
  var code = codeOf_(emp), now = nowLocal_(), ans = safeRead_(SHEET_SVA);
  var out = svRows_().filter(function (s) { return svState_(s, now) === 'active' && targetHit_(s.Target, emp); }).map(function (s) {
    var id = textOf_(s.SurveyID), key = svKey_(id, code);
    var mine = ans.filter(function (a) { return textOf_(a.SurveyID) === id && textOf_(a.EmpKey) === key; })[0];
    var o = svPublic_(s, false);
    o.Answered = !!mine;
    if (mine) {
      o.AnsweredAt = String(mine.AnsweredAt || '');
      if (o.Kind === 'Quiz') { o.Score = num_(mine.Score); o.Total = num_(mine.Total); o.Passed = o.Total ? o.Score / o.Total * 100 >= (o.PassMark || 0) : true;
        if (o.ShowResult) { o.Key = svQuestions_(s, true).map(function (q) { return { id: q.id, correct: q.correct }; }); o.Mine = jsonOf_(mine.Answers, {}); } }
      else if (o.ShowResult) o.Results = svAggregate_(s, ans.filter(function (a) { return textOf_(a.SurveyID) === id; })).filter(function (r) { return r.type !== 'text'; });
    }
    return o;
  });
  out.sort(function (a, b) { return (a.Answered ? 1 : 0) - (b.Answered ? 1 : 0) || (a.StartAt < b.StartAt ? 1 : -1); });
  return { ok: true, rows: out, pending: out.filter(function (o) { return !o.Answered; }).length };
}
function svCheckAnswer_(q, v) {
  var empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
  if (empty) { if (q.required) throw new Error('جاوب على كل الأسئلة المطلوبة | Answer every required question'); return null; }
  var n = (q.options || []).length;
  if (q.type === 'single') { v = Number(v); if (!(v >= 0 && v < n && v === Math.floor(v))) throw new Error('إجابة غير صحيحة | Invalid answer'); return v; }
  if (q.type === 'multi') { if (!Array.isArray(v)) throw new Error('إجابة غير صحيحة | Invalid answer'); var m = []; v.forEach(function (x) { x = Number(x); if (!(x >= 0 && x < n) || m.indexOf(x) >= 0) throw new Error('إجابة غير صحيحة | Invalid answer'); m.push(x); }); return m.sort(); }
  if (q.type === 'rating') { v = Number(v); if (!(v >= 1 && v <= 5 && v === Math.floor(v))) throw new Error('التقييم من 1 لـ 5 | The rating is 1 to 5'); return v; }
  v = String(v).trim(); if (v.length > 1000) throw new Error('الإجابة طويلة، اختصرها | The answer is too long'); return v;
}
function surveySubmit_(emp, q) {
  var code = codeOf_(emp), id = String(q.surveyId || ''), now = nowLocal_();
  typeOnOrThrow_('Surveys');
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var s = svRows_().filter(function (x) { return textOf_(x.SurveyID) === id; })[0];
    if (!s || !targetHit_(s.Target, emp)) throw new Error('الاستبيان غير موجود | Survey not found');
    var stt = svState_(s, now);
    if (stt !== 'active') throw new Error(stt === 'ended' ? 'الاستبيان انتهى | The survey has ended' : 'الاستبيان مش متاح | The survey is not open');
    ensureSheet_(SHEET_SVA, SVA_HEADERS);
    var key = svKey_(id, code);
    if (safeRead_(SHEET_SVA).some(function (a) { return textOf_(a.SurveyID) === id && textOf_(a.EmpKey) === key; })) throw new Error('إنت جاوبت على الاستبيان ده قبل كده | You already answered this survey');
    var given = q.answers && typeof q.answers === 'object' ? q.answers : {}, clean = {}, score = 0, total = 0, kind = textOf_(s.Kind) || 'Survey';
    svQuestions_(s, true).forEach(function (x) {
      var v = svCheckAnswer_(x, given[x.id]);
      if (v !== null) clean[x.id] = v;
      if (kind === 'Quiz' && x.correct != null && (x.type === 'single' || x.type === 'multi')) {
        total++;
        var c = Array.isArray(x.correct) ? x.correct.slice().sort() : x.correct;
        if (JSON.stringify(v) === JSON.stringify(c)) score++;
      }
    });
    var anon = /^yes$/i.test(textOf_(s.Anonymous)) && kind !== 'Quiz';
    appendObj_(SHEET_SVA, { SurveyID: id, EmpKey: key, EmpCode: anon ? '' : code, Dept: anon ? '' : textOf_(emp.Dept), AnsweredAt: new Date().toISOString(),
                            Answers: JSON.stringify(clean), Score: kind === 'Quiz' ? score : '', Total: kind === 'Quiz' ? total : '' });
    logEvent_(code, 'survey-answer', id);
  } finally { lock.releaseLock(); }
  var mine = surveysMine_(emp).rows.filter(function (o) { return o.SurveyID === id; })[0] || null;
  return { ok: true, survey: mine };
}
/* HR app (admin) */
function svList_(emp) {
  requireAdmin_(emp);
  var now = nowLocal_(), ans = safeRead_(SHEET_SVA), emps = activeEmps_();
  var rows = svRows_().map(function (s) {
    var o = svPublic_(s, true), id = o.SurveyID;
    o.State = svState_(s, now); o.Active = isOn_(s.Active); o.Target = jsonOf_(s.Target, { mode: 'all' });
    o.Targeted = emps.filter(function (e) { return targetHit_(o.Target, e); }).length;
    o.Answers = ans.filter(function (a) { return textOf_(a.SurveyID) === id; }).length;
    o.CreatedAt = String(s.CreatedAt || '');
    return o;
  });
  rows.sort(function (a, b) { return a.CreatedAt < b.CreatedAt ? 1 : -1; });
  var depts = {}; emps.forEach(function (e) { var d = textOf_(e.Dept); if (d) depts[d] = 1; });
  return { ok: true, rows: rows, now: now, depts: Object.keys(depts).sort(),
           people: emps.map(function (e) { return { code: codeOf_(e), name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), dept: textOf_(e.Dept) }; }) };
}
function svCleanQuestions_(list, kind) {
  if (!Array.isArray(list) || !list.length) throw new Error('ضيف سؤال واحد على الأقل | Add at least one question');
  if (list.length > 60) throw new Error('الحد الأقصى 60 سؤال | At most 60 questions');
  if (kind === 'Poll' && list.length !== 1) throw new Error('استطلاع الرأي سؤال واحد بس | A poll has exactly one question');
  var seen = {};
  return list.map(function (q, i) {
    var type = SV_QTYPES_.indexOf(q.type) >= 0 ? q.type : 'single', text = String(q.text || '').trim();
    if (text.length < 2 || text.length > 400) throw new Error('نص السؤال ' + (i + 1) + ' لازم من 2 لـ 400 حرف | Question ' + (i + 1) + ' must be 2 to 400 characters');
    var id = /^[A-Za-z0-9_-]{1,20}$/.test(String(q.id || '')) && !seen[q.id] ? String(q.id) : 'q' + (i + 1);
    while (seen[id]) id += 'x';
    seen[id] = 1;
    var o = { id: id, type: type, text: text, required: q.required !== false };
    if (type === 'single' || type === 'multi') {
      o.options = (Array.isArray(q.options) ? q.options : []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
      if (o.options.length < 2 || o.options.length > 12) throw new Error('السؤال ' + (i + 1) + ': من 2 لـ 12 اختيار | Question ' + (i + 1) + ': 2 to 12 options');
      if (o.options.some(function (x) { return x.length > 200; })) throw new Error('الاختيار طويل في السؤال ' + (i + 1) + ' | An option of question ' + (i + 1) + ' is too long');
      if (kind === 'Quiz') {
        var c = q.correct;
        if (type === 'single') { c = Number(c); if (!(c >= 0 && c < o.options.length)) throw new Error('حدد الإجابة الصحيحة للسؤال ' + (i + 1) + ' | Mark the correct answer of question ' + (i + 1)); }
        else { c = (Array.isArray(c) ? c : []).map(Number).filter(function (x) { return x >= 0 && x < o.options.length; }); if (!c.length) throw new Error('حدد الإجابات الصحيحة للسؤال ' + (i + 1) + ' | Mark the correct answers of question ' + (i + 1)); c.sort(); }
        o.correct = c;
      }
    } else o.options = [];
    return o;
  });
}
function svSave_(emp, q) {
  requireAdmin_(emp);
  var code = codeOf_(emp), id = String(q.id || '');
  var kind = SV_KINDS_.indexOf(q.kind) >= 0 ? q.kind : 'Survey';
  var title = String(q.title || '').trim(), desc = String(q.description || '').trim();
  if (title.length < 3 || title.length > 120) throw new Error('العنوان من 3 لـ 120 حرف | The title must be 3 to 120 characters');
  if (desc.length > 1500) throw new Error('الوصف طويل | The description is too long');
  var start = stampIn_(q.startAt, ['وقت البداية', 'start time']), end = stampIn_(q.endAt, ['وقت النهاية', 'end time']);
  if (end <= start) throw new Error('وقت النهاية لازم بعد البداية | The end must be after the start');
  var qs = svCleanQuestions_(q.questions, kind), qj = JSON.stringify(qs);
  if (qj.length > 45000) throw new Error('الأسئلة كتير أو طويلة | The questions are too long');
  var target = targetIn_(q.target), pass = Math.max(0, Math.min(100, Number(q.passMark) || 0));
  var row = { Kind: kind, Title: title, Description: desc, Questions: qj, Target: JSON.stringify(target), StartAt: start, EndAt: end,
              Anonymous: q.anonymous && kind !== 'Quiz' ? 'Yes' : 'No', PassMark: kind === 'Quiz' ? (pass || 50) : '', ShowResult: q.showResult ? 'Yes' : 'No', UpdatedAt: new Date().toISOString() };
  ensureSheet_(SHEET_SV, SV_HEADERS); ensureSheet_(SHEET_SVA, SVA_HEADERS);
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (id) {
      var cur = svRows_().filter(function (s) { return textOf_(s.SurveyID) === id; })[0];
      if (!cur) throw new Error('الاستبيان غير موجود | Survey not found');
      var answered = safeRead_(SHEET_SVA).some(function (a) { return textOf_(a.SurveyID) === id; });
      if (answered && (qj !== JSON.stringify(svQuestions_(cur, true).map(function (x) { var o = { id: x.id, type: x.type, text: x.text, required: x.required }; o.options = x.options; if (x.correct != null) o.correct = x.correct; return o; })) || kind !== (textOf_(cur.Kind) || 'Survey') || row.Anonymous !== (/^yes$/i.test(textOf_(cur.Anonymous)) ? 'Yes' : 'No')))
        throw new Error('فيه موظفين جاوبوا، مينفعش تغيّر الأسئلة أو النوع أو السرية. تقدر تغيّر العنوان والوصف والمواعيد والجمهور | Employees already answered: the questions, kind and anonymity cannot change; the title, description, times and audience can');
      updateById_(SHEET_SV, 'SurveyID', id, row);
      logEvent_(code, 'survey-edit', id);
    } else {
      id = 'S' + Date.now() + '-' + Utilities.getUuid().slice(0, 4);
      row.SurveyID = id; row.Active = 'Yes'; row.CreatedBy = code; row.CreatedAt = new Date().toISOString();
      appendObj_(SHEET_SV, row);
      logEvent_(code, 'survey-new', id + ' ' + kind);
    }
  } finally { lock.releaseLock(); }
  var out = svList_(emp); out.id = id; return out;
}
function svToggle_(emp, q) {
  requireAdmin_(emp);
  var id = String(q.id || ''), v = q.del ? 'Deleted' : q.active ? 'Yes' : 'No';
  updateById_(SHEET_SV, 'SurveyID', id, { Active: v });
  logEvent_(codeOf_(emp), 'survey-' + (q.del ? 'delete' : q.active ? 'on' : 'off'), id);
  return svList_(emp);
}
function svResults_(emp, q) {
  requireAdmin_(emp);
  var id = String(q.id || ''), s = svRows_().filter(function (x) { return textOf_(x.SurveyID) === id; })[0];
  if (!s) throw new Error('الاستبيان غير موجود | Survey not found');
  var ans = safeRead_(SHEET_SVA).filter(function (a) { return textOf_(a.SurveyID) === id; }), names = {}, emps = activeEmps_();
  readSheet_(SHEET_EMP).forEach(function (e) { names[codeOf_(e)] = { name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), dept: textOf_(e.Dept) }; });
  var o = svPublic_(s, true), anon = o.Anonymous, target = jsonOf_(s.Target, { mode: 'all' });
  var rows = ans.map(function (a) {
    var c = textOf_(a.EmpCode), n = names[c] || {};
    return { EmpCode: anon ? '' : c, Name: anon ? '' : (n.name || ''), NameEn: anon ? '' : (n.nameEn || ''), Dept: anon ? '' : (textOf_(a.Dept) || n.dept || ''), AnsweredAt: String(a.AnsweredAt || ''),
             Answers: jsonOf_(a.Answers, {}), Score: a.Score === '' ? null : num_(a.Score), Total: a.Total === '' ? null : num_(a.Total) };
  });
  var keys = {}; ans.forEach(function (a) { keys[textOf_(a.EmpKey)] = 1; });
  var missing = anon ? [] : emps.filter(function (e) { return targetHit_(target, e) && !keys[svKey_(id, codeOf_(e))]; }).map(function (e) { var c = codeOf_(e); return { EmpCode: c, Name: names[c].name, NameEn: names[c].nameEn, Dept: names[c].dept }; });
  o.Targeted = emps.filter(function (e) { return targetHit_(target, e); }).length;
  return { ok: true, survey: o, results: svAggregate_(s, ans), rows: rows, missing: missing };
}

/* ---------- greetings: occasions (one date) and birthdays (every year) ---------- */
function grRows_() { return safeRead_(SHEET_GR).filter(function (g) { return textOf_(g.GreetID) && !/^deleted$/i.test(textOf_(g.Active)); }); }
function birthMd_(emp) { var b = birthOf_(emp.NationalID) || safeIso_(emp.BirthDate); return b ? b.slice(5, 10) : ''; }
function grBody_(g, emp, english) {
  var ar = textOf_(emp.NameAr) || textOf_(emp.NameEn), en = textOf_(emp.NameEn) || ar, first = function (n) { return String(n || '').split(/\s+/)[0]; };
  if (english) return textOf_(g.BodyEn).replace(/\{name\}/g, first(en)).replace(/\{name_en\}/g, first(en)).replace(/\{full_name\}/g, en);
  return textOf_(g.Body).replace(/\{name\}/g, first(ar)).replace(/\{name_en\}/g, first(en)).replace(/\{full_name\}/g, ar);
}
function grDue_(g, emp, now, seen) {
  var id = textOf_(g.GreetID), kind = textOf_(g.Kind) || 'Message';
  if (!isOn_(g.Active) || !targetHit_(g.Target, emp)) return null;
  if (kind === 'Birthday') {
    var md = birthMd_(emp), tm = /^\d{2}:\d{2}$/.test(textOf_(g.ShowAt)) ? textOf_(g.ShowAt) : '00:00';
    if (!md || now.slice(5, 10) !== md || now.slice(11, 16) < tm) return null;
    return seen[id + '|' + now.slice(0, 4)] ? null : now.slice(0, 4);
  }
  var st = stamp_(g.ShowAt), en = stamp_(g.EndAt) || (st ? plusDays_(st, GR_SHOW_DAYS) : '');
  if (!st || now < st || (en && now >= en)) return null;
  return seen[id + '|'] ? null : '-';
}
function greetPending_(emp) {
  var code = codeOf_(emp), now = nowLocal_(), seen = {};
  safeRead_(SHEET_GRS).forEach(function (s) { if (textOf_(s.EmpCode) === code) seen[textOf_(s.GreetID) + '|' + (textOf_(s.Year) === '-' ? '' : textOf_(s.Year))] = 1; });
  var rows = grRows_().map(function (g) {
    var due = grDue_(g, emp, now, seen); if (!due) return null;
    return { GreetID: textOf_(g.GreetID), Kind: textOf_(g.Kind) || 'Message', Title: textOf_(g.Title), Body: grBody_(g, emp), BodyEn: textOf_(g.BodyEn) ? grBody_(g, emp, true) : '', Images: jsonOf_(g.Images, []).map(function (x) { return { id: x.id, name: x.name }; }) };
  }).filter(Boolean);
  return { ok: true, rows: rows };
}
function greetSeen_(emp, id) {
  var code = codeOf_(emp), now = nowLocal_(), g = grRows_().filter(function (x) { return textOf_(x.GreetID) === String(id || ''); })[0];
  if (!g) return { ok: true };
  var year = (textOf_(g.Kind) === 'Birthday') ? now.slice(0, 4) : '-';
  ensureSheet_(SHEET_GRS, GRS_HEADERS);
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (!safeRead_(SHEET_GRS).some(function (s) { return textOf_(s.GreetID) === textOf_(g.GreetID) && textOf_(s.EmpCode) === code && textOf_(s.Year) === year; }))
      appendObj_(SHEET_GRS, { GreetID: textOf_(g.GreetID), EmpCode: code, Year: year, SeenAt: new Date().toISOString() });
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function grFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('GREET_FOLDER_ID') || '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate */ } }
  var f = DriveApp.createFolder('FlexPET Greetings'); props.setProperty('GREET_FOLDER_ID', f.getId()); return f;
}
function greetImage_(emp, q) {
  var g = grRows_().filter(function (x) { return textOf_(x.GreetID) === String(q.greetId || ''); })[0];
  var admin = adminCodes_().indexOf(codeOf_(emp)) >= 0;
  if (!g || (!admin && !targetHit_(g.Target, emp))) throw new Error('غير موجود | Not found');
  var im = jsonOf_(g.Images, []).filter(function (x) { return x.id === String(q.fileId || ''); })[0];
  if (!im) throw new Error('غير موجود | Not found');
  var blob = DriveApp.getFileById(im.id).getBlob();
  return { ok: true, mime: im.mime || 'image/jpeg', data: Utilities.base64Encode(blob.getBytes()) };
}
function grList_(emp) {
  requireAdmin_(emp);
  var seen = safeRead_(SHEET_GRS), emps = activeEmps_(), now = nowLocal_();
  var rows = grRows_().map(function (g) {
    var id = textOf_(g.GreetID), t = jsonOf_(g.Target, { mode: 'all' }), kind = textOf_(g.Kind) || 'Message';
    var st = kind === 'Birthday' ? '' : stamp_(g.ShowAt), en = kind === 'Birthday' ? '' : (stamp_(g.EndAt) || (st ? plusDays_(st, GR_SHOW_DAYS) : ''));
    var state = !isOn_(g.Active) ? 'off' : kind === 'Birthday' ? 'active' : now < st ? 'scheduled' : now >= en ? 'ended' : 'active';
    var s = seen.filter(function (x) { return textOf_(x.GreetID) === id; });
    return { GreetID: id, Kind: kind, Title: textOf_(g.Title), Body: textOf_(g.Body), BodyEn: textOf_(g.BodyEn), Images: jsonOf_(g.Images, []), Target: t, ShowAt: kind === 'Birthday' ? textOf_(g.ShowAt) : st, EndAt: en,
             Active: isOn_(g.Active), State: state, Targeted: emps.filter(function (e) { return targetHit_(t, e); }).length, Seen: s.length,
             SeenThisYear: kind === 'Birthday' ? s.filter(function (x) { return textOf_(x.Year) === now.slice(0, 4); }).length : null, CreatedAt: String(g.CreatedAt || '') };
  });
  rows.sort(function (a, b) { return a.CreatedAt < b.CreatedAt ? 1 : -1; });
  var md = now.slice(5, 10), soon = [];
  emps.forEach(function (e) { var b = birthMd_(e); if (b) soon.push({ code: codeOf_(e), name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), dept: textOf_(e.Dept), md: b, today: b === md }); });
  soon.sort(function (a, b) { var x = a.md < md ? '1' + a.md : '0' + a.md, y = b.md < md ? '1' + b.md : '0' + b.md; return x < y ? -1 : 1; });
  var depts = {}; emps.forEach(function (e) { var d = textOf_(e.Dept); if (d) depts[d] = 1; });
  return { ok: true, rows: rows, now: now, birthdays: soon.slice(0, 30), noBirth: emps.filter(function (e) { return !birthMd_(e); }).length, depts: Object.keys(depts).sort(),
           people: emps.map(function (e) { return { code: codeOf_(e), name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), dept: textOf_(e.Dept) }; }) };
}
function grSave_(emp, q) {
  requireAdmin_(emp);
  var code = codeOf_(emp), id = String(q.id || ''), kind = q.kind === 'Birthday' ? 'Birthday' : 'Message';
  var title = String(q.title || '').trim(), body = String(q.body || '').trim(), bodyEn = String(q.bodyEn || '').trim();
  if (bodyEn.length > 2000) throw new Error('النص الإنجليزي طويل | The English text is too long');
  if (title.length > 120) throw new Error('العنوان طويل | The title is too long');
  if (body.length < 2 || body.length > 2000) throw new Error('اكتب نص الرسالة (لحد 2000 حرف) | Write the message (up to 2000 characters)');
  var show, end = '';
  if (kind === 'Birthday') { show = String(q.showAt || '09:00').trim().slice(0, 5); if (!/^\d{2}:\d{2}$/.test(show)) throw new Error('اختار الساعة | Choose the time'); }
  else { show = stampIn_(q.showAt, ['يوم ووقت الظهور', 'day and time']); if (q.endAt) { end = stampIn_(q.endAt, ['آخر يوم للظهور', 'last day']); if (end <= show) throw new Error('آخر وقت لازم بعد وقت الظهور | The end must be after the start'); } }
  var imgs = (Array.isArray(q.images) ? q.images : []).filter(function (x) { return x && /^[\w-]{10,}$/.test(String(x.id || '')); }).slice(0, GR_MAX_IMAGES)
    .map(function (x) { return { id: String(x.id), name: String(x.name || '').slice(0, 80), mime: /^image\/[a-z+.-]+$/.test(String(x.mime || '')) ? String(x.mime) : 'image/jpeg' }; });
  var row = { Kind: kind, Title: title, Body: body, BodyEn: bodyEn, Images: JSON.stringify(imgs), Target: JSON.stringify(targetIn_(q.target)), ShowAt: show, EndAt: end };
  ensureSheet_(SHEET_GR, GR_HEADERS); ensureCols_(SHEET_GR, ['BodyEn']); ensureSheet_(SHEET_GRS, GRS_HEADERS);
  if (id) { updateById_(SHEET_GR, 'GreetID', id, row); logEvent_(code, 'greeting-edit', id); }
  else {
    id = 'G' + Date.now() + '-' + Utilities.getUuid().slice(0, 4);
    row.GreetID = id; row.Active = 'Yes'; row.CreatedBy = code; row.CreatedAt = new Date().toISOString();
    appendObj_(SHEET_GR, row); logEvent_(code, 'greeting-new', id + ' ' + kind);
  }
  var out = grList_(emp); out.id = id; return out;
}
function grToggle_(emp, q) {
  requireAdmin_(emp);
  updateById_(SHEET_GR, 'GreetID', String(q.id || ''), { Active: q.del ? 'Deleted' : q.active ? 'Yes' : 'No' });
  logEvent_(codeOf_(emp), 'greeting-' + (q.del ? 'delete' : q.active ? 'on' : 'off'), String(q.id || ''));
  return grList_(emp);
}
function grUpload_(emp, file) {
  requireAdmin_(emp);
  var mime = String(file.mime || '').toLowerCase();
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error('الصورة لازم JPG أو PNG أو WEBP أو GIF | The image must be JPG, PNG, WEBP or GIF');
  var bytes = Utilities.base64Decode(String(file.data || ''));
  if (!bytes.length) throw new Error('الملف فاضي | The file is empty');
  if (bytes.length > GR_MAX_BYTES) throw new Error('الصورة أكبر من 3 ميجا | The image is larger than 3 MB');
  var name = String(file.name || 'image').replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 80);
  var f = grFolder_().createFile(Utilities.newBlob(bytes, mime, 'greeting_' + Date.now() + '_' + name));
  logEvent_(codeOf_(emp), 'greeting-image', name);
  return { ok: true, file: { id: f.getId(), name: name, mime: mime } };
}

/* ---------- custody & assets ---------- */
function asRows_() { return safeRead_(SHEET_AS).filter(function (a) { return textOf_(a.AssetID); }); }
function asView_(a, names) {
  var c = textOf_(a.EmpCode), n = (names && names[c]) || {};
  return { AssetID: textOf_(a.AssetID), EmpCode: c, Name: n.name || '', NameEn: n.nameEn || '', Dept: n.dept || '', Category: textOf_(a.Category), Description: textOf_(a.Description),
           AssetCode: textOf_(a.AssetCode), Serial: textOf_(a.Serial), IssuedAt: safeIso_(a.IssuedAt), Condition: textOf_(a.Condition), Value: a.Value === '' ? '' : num_(a.Value),
           Status: textOf_(a.Status) || 'Issued', ReturnedAt: safeIso_(a.ReturnedAt), Notes: textOf_(a.Notes), AckAt: String(a.AckAt || '') };
}
function assetsMine_(emp) {
  var code = codeOf_(emp);
  var rows = asRows_().filter(function (a) { return textOf_(a.EmpCode) === code; }).map(function (a) { return asView_(a); });
  rows.sort(function (a, b) { return (a.Status === 'Returned' ? 1 : 0) - (b.Status === 'Returned' ? 1 : 0) || (a.IssuedAt < b.IssuedAt ? 1 : -1); });
  return { ok: true, rows: rows };
}
function assetAck_(emp, id) {
  var code = codeOf_(emp), a = asRows_().filter(function (x) { return textOf_(x.AssetID) === String(id || ''); })[0];
  if (!a || textOf_(a.EmpCode) !== code) throw new Error('العهدة غير موجودة | Item not found');
  if ((textOf_(a.Status) || 'Issued') !== 'Issued') throw new Error('العهدة دي اترجعت | This item was returned');
  if (!String(a.AckAt || '')) { updateById_(SHEET_AS, 'AssetID', textOf_(a.AssetID), { AckAt: new Date().toISOString() }); logEvent_(code, 'asset-ack', textOf_(a.AssetID)); }
  return assetsMine_(emp);
}
function asNames_() { var n = {}; readSheet_(SHEET_EMP).forEach(function (e) { n[codeOf_(e)] = { name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), dept: textOf_(e.Dept) }; }); return n; }
function asList_(emp) {
  requireAdmin_(emp);
  var names = asNames_(), rows = asRows_().map(function (a) { return asView_(a, names); });
  rows.sort(function (a, b) { return a.EmpCode < b.EmpCode ? -1 : a.EmpCode > b.EmpCode ? 1 : (a.IssuedAt < b.IssuedAt ? 1 : -1); });
  return { ok: true, rows: rows, cats: AS_CATS_,
           people: activeEmps_().map(function (e) { return { code: codeOf_(e), name: textOf_(e.NameAr) || textOf_(e.NameEn), nameEn: textOf_(e.NameEn), dept: textOf_(e.Dept) }; }) };
}
function asClean_(r, codes) {
  var o = {}, s = function (k, n) { return String(r[k] == null ? '' : r[k]).trim().slice(0, n); };
  o.EmpCode = s('EmpCode', 20).replace(/\.0+$/, '');
  if (!codes[o.EmpCode]) throw new Error('كود الموظف ' + (o.EmpCode || '—') + ' مش موجود | Employee code ' + (o.EmpCode || '—') + ' not found');
  o.Category = s('Category', 40); if (AS_CATS_.indexOf(o.Category) < 0) o.Category = o.Category ? (AS_CATS_.filter(function (c) { return c.toLowerCase() === o.Category.toLowerCase(); })[0] || 'Other') : 'Other';
  o.Description = s('Description', 200); if (o.Description.length < 2) throw new Error('اكتب وصف العهدة | Write the item description');
  o.AssetCode = s('AssetCode', 60); o.Serial = s('Serial', 80); o.Condition = s('Condition', 60); o.Notes = s('Notes', 300);
  var d = String(r.IssuedAt == null ? '' : r.IssuedAt).trim();
  o.IssuedAt = /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : (function () { var m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(d); return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : ''; })();
  if (!o.IssuedAt) o.IssuedAt = todayIso_();
  o.Value = r.Value === '' || r.Value == null || isNaN(Number(r.Value)) ? '' : Number(r.Value);
  var st = s('Status', 20); o.Status = /^returned$|^مرتجع|^اترجع/i.test(st) ? 'Returned' : 'Issued';
  if (o.Status === 'Returned') { var rd = String(r.ReturnedAt == null ? '' : r.ReturnedAt).trim(); o.ReturnedAt = /^\d{4}-\d{2}-\d{2}/.test(rd) ? rd.slice(0, 10) : todayIso_(); } else o.ReturnedAt = '';
  return o;
}
function asNotify_(o, id) {
  notify_(o.EmpCode, 'asset', id, 'اتسجّلت عليك عهدة: ' + o.Description + '. راجعها وأكّد الاستلام من "العهد والأصول"', 'An item was registered in your custody: ' + o.Description + '. Check it and confirm receipt in "Custody & assets"');
}
function asSave_(emp, q) {
  requireAdmin_(emp);
  var code = codeOf_(emp), codes = {}; activeEmps_().forEach(function (e) { codes[codeOf_(e)] = 1; });
  var o = asClean_(q || {}, codes), id = String(q.id || '');
  ensureSheet_(SHEET_AS, AS_HEADERS);
  o.UpdatedAt = new Date().toISOString(); o.UpdatedBy = code;
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (id) {
      var cur = asRows_().filter(function (a) { return textOf_(a.AssetID) === id; })[0];
      if (!cur) throw new Error('العهدة غير موجودة | Item not found');
      if (textOf_(cur.EmpCode) !== o.EmpCode) o.AckAt = '';
      updateById_(SHEET_AS, 'AssetID', id, o);
      if (textOf_(cur.EmpCode) !== o.EmpCode && o.Status === 'Issued') asNotify_(o, id);
      logEvent_(code, 'asset-edit', id);
    } else {
      id = 'AS' + Date.now() + '-' + Utilities.getUuid().slice(0, 4); o.AssetID = id;
      appendObj_(SHEET_AS, o); if (o.Status === 'Issued') asNotify_(o, id);
      logEvent_(code, 'asset-new', id + ' -> ' + o.EmpCode);
    }
  } finally { lock.releaseLock(); }
  var out = asList_(emp); out.id = id; return out;
}
function asReturn_(emp, q) {
  requireAdmin_(emp);
  var id = String(q.id || ''), d = /^\d{4}-\d{2}-\d{2}$/.test(String(q.date || '')) ? String(q.date) : todayIso_();
  var ch = { Status: 'Returned', ReturnedAt: d, UpdatedAt: new Date().toISOString(), UpdatedBy: codeOf_(emp) }, cond = String(q.condition || '').trim().slice(0, 60);
  if (cond) ch.Condition = cond;
  updateById_(SHEET_AS, 'AssetID', id, ch);
  logEvent_(codeOf_(emp), 'asset-return', id);
  return asList_(emp);
}
function asDelete_(emp, q) {
  requireAdmin_(emp);
  var id = String(q.id || ''), sh = sheetOrThrow_(SHEET_AS), vals = sh.getDataRange().getValues(), ic = vals[0].map(function (h) { return String(h).trim(); }).indexOf('AssetID');
  for (var r = 1; r < vals.length; r++) if (String(vals[r][ic]) === id) { sh.deleteRow(r + 1); READ_CACHE_ = READ_CACHE_ ? {} : null; logEvent_(codeOf_(emp), 'asset-delete', id); return asList_(emp); }
  throw new Error('العهدة غير موجودة | Item not found');
}
/** Excel import from the HR app: rows with AssetID update that item, the others are added. Bad rows are skipped and reported. */
function asImport_(emp, q) {
  requireAdmin_(emp);
  var list = Array.isArray(q.rows) ? q.rows : [];
  if (!list.length) throw new Error('الملف مفيهوش صفوف | The file has no rows');
  if (list.length > 3000) throw new Error('الحد الأقصى 3000 صف في المرة | At most 3000 rows at a time');
  var codes = {}; activeEmps_().forEach(function (e) { codes[codeOf_(e)] = 1; });
  ensureSheet_(SHEET_AS, AS_HEADERS);
  var ids = {}; asRows_().forEach(function (a) { ids[textOf_(a.AssetID)] = a; });
  var added = 0, updated = 0, errors = [], me = codeOf_(emp), now = new Date().toISOString();
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = sheetOrThrow_(SHEET_AS), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); }), toAdd = [];
    list.forEach(function (r, i) {
      try {
        var o = asClean_(r || {}, codes), id = String((r || {}).AssetID || '').trim();
        o.UpdatedAt = now; o.UpdatedBy = me;
        if (id && ids[id]) { if (textOf_(ids[id].EmpCode) !== o.EmpCode) o.AckAt = ''; updateById_(SHEET_AS, 'AssetID', id, o); updated++; }
        else { o.AssetID = id || 'AS' + Date.now() + '-' + i + '-' + Utilities.getUuid().slice(0, 4); toAdd.push(o); added++; }
      } catch (e) { errors.push({ row: Number((r || {})._row) || i + 2, error: String(e.message || e) }); }
    });
    if (toAdd.length) {
      var start = sh.getLastRow() + 1;
      sh.getRange(start, 1, toAdd.length, head.length).setValues(toAdd.map(function (o) { return head.map(function (h) { return o[h] === undefined ? '' : cs_(o[h]); }); }));
      READ_CACHE_ = READ_CACHE_ ? {} : null;
      if (q.notify) toAdd.forEach(function (o) { if (o.Status === 'Issued') asNotify_(o, o.AssetID); });
    }
  } finally { lock.releaseLock(); }
  logEvent_(me, 'asset-import', added + ' added, ' + updated + ' updated, ' + errors.length + ' errors');
  var out = asList_(emp); out.added = added; out.updated = updated; out.errors = errors.slice(0, 200); return out;
}

/* ======================================================================
 *  Personal data change requests (type Profile).
 *  Phone, address and education live in the Workforce file: HR writes them from the HR app after approving.
 *  E-mail and the emergency contact are kept by the portal in the EmployeeExtra sheet (marital status is written to the Workforce file by HR and comes back with the pack push; an old EmployeeExtra value is the fallback) (applied with the same button).
 * ====================================================================== */
var SHEET_EXTRA = 'EmployeeExtra', EXTRA_HEADERS = ['EmpCode', 'Email', 'MaritalStatus', 'EmergencyName', 'EmergencyRelation', 'EmergencyPhone', 'UpdatedAt', 'UpdatedBy'];
var PROF_COLS_ = ['ProfChanges', 'ProfApplied', 'Attachments'];
var PROF_FIELDS_ = {
  PhoneNumber: { file: true, max: 20, re: /^\+?[0-9][0-9 ()-]{6,18}$/ }, Address: { file: true, max: 200 }, Email: { max: 100, re: /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/ },
  MaritalStatus: { file: true, max: 20, list: ['Single', 'Married', 'Divorced', 'Widowed'] }, EmergencyName: { max: 80 }, EmergencyRelation: { max: 40 }, EmergencyPhone: { max: 20, re: /^\+?[0-9][0-9 ()-]{6,18}$/ },
  Photo: { max: 1, re: /^Y$/ }, Qualification: { file: true, max: 120 }, University: { file: true, max: 120 }, Specialization: { file: true, max: 120 }, GraduationYear: { file: true, max: 4, re: /^(19[5-9]\d|20\d\d)$/ }
};
var PROF_LABEL_ = { Photo: ['الصورة الشخصية', 'Profile photo'], PhoneNumber: ['رقم التليفون', 'Phone number'], Address: ['العنوان', 'Address'], Email: ['الإيميل', 'E-mail'], MaritalStatus: ['الحالة الاجتماعية', 'Marital status'],
  EmergencyName: ['اسم شخص للطوارئ', 'Emergency contact name'], EmergencyRelation: ['صلة القرابة', 'Relationship'], EmergencyPhone: ['تليفون الطوارئ', 'Emergency phone'],
  Qualification: ['المؤهل', 'Qualification'], University: ['الجامعة / المعهد', 'University / institute'], Specialization: ['التخصص', 'Specialization'], GraduationYear: ['سنة التخرج', 'Graduation year'] };
function profExtra_(code) {
  code = String(code || '').trim();
  return safeRead_(SHEET_EXTRA).filter(function (r) { return String(r.EmpCode).trim().replace(/\.0+$/, '') === code; })[0] || {};
}
function profCurrent_(emp, f) {
  if (f === 'PhoneNumber') return firstOf_(emp, ['Phone', 'PhoneNumber', 'Phone Number']);
  if (f === 'Address') return firstOf_(emp, ['Address', 'العنوان']);
  if (f === 'MaritalStatus') return firstOf_(emp, ['MaritalStatus', 'Marital Status']) || textOf_(profExtra_(codeOf_(emp)).MaritalStatus);
  if (PROF_FIELDS_[f] && PROF_FIELDS_[f].file) return textOf_(emp[f]);
  var x = profExtra_(codeOf_(emp));
  return textOf_(x[f]) || textOf_(emp[f]);
}
function profClean_(f, v) {
  var d = PROF_FIELDS_[f], s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(), lb = PROF_LABEL_[f];
  if (s.length > d.max) throw new Error(lb[0] + ': النص طويل | ' + lb[1] + ': too long');
  if (!s) { if (d.file) throw new Error(lb[0] + ': مينفعش يبقى فاضي | ' + lb[1] + ': cannot be empty'); return ''; }
  if (d.re && !d.re.test(s)) throw new Error(lb[0] + ': القيمة مش صحيحة | ' + lb[1] + ': invalid value');
  if (d.list && d.list.indexOf(s) < 0) throw new Error(lb[0] + ': اختار من القائمة | ' + lb[1] + ': choose from the list');
  if (f === 'GraduationYear' && Number(s) > Number(todayIso_().slice(0, 4))) throw new Error(lb[0] + ': السنة لسه مجتش | ' + lb[1] + ': the year is in the future');
  return s;
}
function profView_(r) {
  if (String(r.Type) !== 'Profile') return null;
  var list = jsonOf_(r.ProfChanges, []) || [];
  return { Changes: list.map(function (c) { var lb = PROF_LABEL_[c.f] || [c.f, c.f]; return { f: c.f, ar: lb[0], en: lb[1], old: c.old, nu: c.nu, file: !!(PROF_FIELDS_[c.f] && PROF_FIELDS_[c.f].file) }; }),
           Applied: textOf_(r.ProfApplied) };
}
/** On HR's final approval of a data change that carries a new photo: the image (attachment named PHOTO_*) is copied into the photo folder as <EmpCode>.<ext>
 *  (the extension comes from the real file type, not from its name); the previous photos of that employee move to the "Old" sub-folder. */
/* ---------- the employee's own photo: add / change / delete from the portal, no approval ----------
   Saved in the photo folder as <EmpCode>.jpg (older photos of the employee go to its Old subfolder). Deleting moves them to Old
   and marks the employee as "no photo" so a PhotoUrl link is not shown either, until a new photo is uploaded. */
var PHOTO_SET_MAX = 2 * 1024 * 1024, PHOTO_PER_DAY = 10;
function photoRemoved_(code) { try { return PropertiesService.getScriptProperties().getProperty('NOPHOTO_' + code) === '1'; } catch (e) { return false; } }
function photoArchive_(root, code) {
  var re = new RegExp('^' + code + '(?![0-9])'), olds = [], it = root.searchFiles('title contains "' + code + '" and trashed = false');
  while (it.hasNext()) { var f = it.next(); if (re.test(String(f.getName()).trim()) && String(f.getMimeType()).indexOf('image/') === 0) olds.push(f); }
  if (olds.length) { var oi = root.getFoldersByName('Old'), old = oi.hasNext() ? oi.next() : root.createFolder('Old'); olds.forEach(function (f) { f.moveTo(old); }); }
  try { CacheService.getScriptCache().remove('photoid_' + code); } catch (e) {}
  return olds.length;
}
function photoSet_(emp, file) {
  var code = codeOf_(emp);
  if (!/^[A-Za-z0-9_-]+$/.test(code) || !photoFolderId_()) throw new Error('فولدر الصور مش متظبط، كلّم HR | The photo folder is not set up, contact HR');
  var mime = String(file.mime || '').toLowerCase();
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('الصورة لازم تكون JPG أو PNG أو WEBP | The photo must be JPG, PNG or WEBP');
  var bytes = Utilities.base64Decode(String(file.data || ''));
  if (!bytes.length) throw new Error('الصورة فاضية | The photo is empty');
  if (bytes.length > PHOTO_SET_MAX) throw new Error('الصورة أكبر من 2 ميجا | The photo is larger than 2 MB');
  var sig = bytes.slice(0, 12).map(function (b) { return b < 0 ? b + 256 : b; });   // the file must really be an image, whatever its name says
  var isJpg = sig[0] === 0xFF && sig[1] === 0xD8, isPng = sig[0] === 0x89 && sig[1] === 0x50 && sig[2] === 0x4E && sig[3] === 0x47, isWebp = sig[0] === 0x52 && sig[1] === 0x49 && sig[8] === 0x57 && sig[9] === 0x45;
  if (!isJpg && !isPng && !isWebp) throw new Error('الملف ده مش صورة | This file is not an image');
  if (!bump_(dayKey_(code, 'photo'), PHOTO_PER_DAY)) throw new Error('وصلت للحد اليومي لتغيير الصورة (' + PHOTO_PER_DAY + ') | Daily limit for photo changes reached (' + PHOTO_PER_DAY + ')');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var root = DriveApp.getFolderById(photoFolderId_());
    photoArchive_(root, code);
    var ext = isPng ? 'png' : isWebp ? 'webp' : 'jpg';
    var nf = root.createFile(Utilities.newBlob(bytes, isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg', code + '.' + ext));
    try { PropertiesService.getScriptProperties().deleteProperty('NOPHOTO_' + code); } catch (e) {}
    try { CacheService.getScriptCache().put('photoid_' + code, nf.getId(), 21600); } catch (e) {}
    logEvent_(code, 'photo-self-updated', nf.getName());
    return { ok: true, photo: photoBlob_(nf) };
  } finally { lock.releaseLock(); }
}
function photoDelete_(emp) {
  var code = codeOf_(emp);
  if (!/^[A-Za-z0-9_-]+$/.test(code)) throw new Error('غير مصرح | Not authorized');
  if (!bump_(dayKey_(code, 'photo'), PHOTO_PER_DAY)) throw new Error('وصلت للحد اليومي لتغيير الصورة (' + PHOTO_PER_DAY + ') | Daily limit for photo changes reached (' + PHOTO_PER_DAY + ')');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (photoFolderId_()) photoArchive_(DriveApp.getFolderById(photoFolderId_()), code);
    PropertiesService.getScriptProperties().setProperty('NOPHOTO_' + code, '1');
    logEvent_(code, 'photo-self-deleted', '');
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function profPhotoMove_(raw) {
  var ch = jsonOf_(raw.ProfChanges, []) || [];
  if (!ch.some(function (c) { return c.f === 'Photo'; })) return false;
  var code = String(raw.EmpCode).trim();
  if (!/^[A-Za-z0-9_-]+$/.test(code) || !photoFolderId_()) return false;
  var a = attList_(raw).filter(function (x) { return /^PHOTO_/.test(String(x.name)) && /^image\/(jpeg|png|webp|heic|heif)$/.test(String(x.mime)); }).pop();
  if (!a) return false;
  var EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
  var blob = DriveApp.getFileById(a.id).getBlob(), root = DriveApp.getFolderById(photoFolderId_());
  var re = new RegExp('^' + code + '(?![0-9])'), olds = [], it = root.searchFiles('title contains "' + code + '" and trashed = false');
  while (it.hasNext()) { var f = it.next(); if (re.test(String(f.getName()).trim()) && String(f.getMimeType()).indexOf('image/') === 0) olds.push(f); }
  if (olds.length) {
    var oi = root.getFoldersByName('Old'), old = oi.hasNext() ? oi.next() : root.createFolder('Old');
    olds.forEach(function (f) { f.moveTo(old); });
  }
  var nf = root.createFile(blob.setName(code + '.' + (EXT[a.mime] || 'jpg')));
  try { CacheService.getScriptCache().remove('photoid_' + code); } catch (e) {}
  try { PropertiesService.getScriptProperties().deleteProperty('NOPHOTO_' + code); } catch (e) {}
  logEvent_(code, 'photo-updated', raw.ReqID + ' -> ' + nf.getName());
  return true;
}
function profFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('PROF_FOLDER_ID') || '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate */ } }
  var f = DriveApp.createFolder('FlexPET Personal Data Documents'); props.setProperty('PROF_FOLDER_ID', f.getId()); return f;
}
/** HR app: after an approved change is written to the Workforce file, the portal-only fields are saved here and the request is marked applied. */
function profApplied_(emp, reqId) {
  var sc = approverScope_(emp);
  if (!sc.approver) throw new Error('غير مصرح | Not authorized');
  var hit = hrItems_().filter(function (r) { return r.Source === 'Requests' && r.ReqID === String(reqId || ''); })[0];
  if (!hit || hit.Type !== 'Profile' || !scopeAllows_(sc, hit.Type, hit.Dept, hit.Cls)) throw new Error('الطلب غير موجود | Request not found');
  if (hit.Stage !== 'approved') throw new Error('الطلب لسه ما اتعتمدش | The request is not approved yet');
  var me = codeOf_(emp), extra = {};
  (hit.Prof && hit.Prof.Changes || []).forEach(function (c) { if (!c.file && EXTRA_HEADERS.indexOf(c.f) >= 0) extra[c.f] = c.nu; });
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    if (Object.keys(extra).length) {
      ensureSheet_(SHEET_EXTRA, EXTRA_HEADERS);
      extra.UpdatedAt = new Date().toISOString(); extra.UpdatedBy = me;
      var sh = sheetOrThrow_(SHEET_EXTRA), vals = sh.getDataRange().getValues(), head = vals[0].map(function (h) { return String(h).trim(); }), done = false;
      for (var r = 1; r < vals.length && !done; r++) {
        if (String(vals[r][head.indexOf('EmpCode')]).trim().replace(/\.0+$/, '') !== hit.EmpCode) continue;
        Object.keys(extra).forEach(function (k) { sh.getRange(r + 1, head.indexOf(k) + 1).setValue(cs_(extra[k])); });
        done = true;
      }
      if (!done) { extra.EmpCode = hit.EmpCode; appendObj_(SHEET_EXTRA, extra); }
      READ_CACHE_ = READ_CACHE_ ? {} : null;
    }
    ensureCols_(SHEET_REQ, PROF_COLS_);
    var stamp = new Date().toISOString() + ' ' + me;
    updateRowIn_(SHEET_REQ, hit.ReqID, { ProfApplied: stamp });
  } finally { lock.releaseLock(); }
  logEvent_(me, 'profile-applied', hit.ReqID + ' for ' + hit.EmpCode);
  notify_(hit.EmpCode, 'profile-applied', hit.ReqID, 'بياناتك الشخصية اتحدّثت حسب طلبك', 'Your personal data was updated as you asked');
  return { ok: true, applied: stamp };
}

/* ======================================================================
 *  Monthly work schedules (rosters) per payroll period (26th -> 25th).
 *  A manager (or anyone above him in the same department) plans the next period for his people until ROSTER_DEADLINE_DAY
 *  of the month before it; after HR approves, the employees see it. While the period is open (until ROSTER_CLOSE_DAY of its
 *  last month) the manager can send changes from the actual operation: HR approves them, otherwise the approved plan stays.
 *  Each day is a shift code of the Shifts sheet (exported by the HR app from the Time Management workbook) or OFF (rest).
 * ====================================================================== */
var SHEET_ROS = 'Rosters', ROS_HEADERS = ['RosterID', 'Period', 'Kind', 'Dept', 'SubmittedBy', 'SubmittedAt', 'Codes', 'Days', 'Changes', 'Note', 'Status', 'DecidedBy', 'DecidedAt', 'HRNote'];
var SHEET_SHIFTS = 'Shifts', ROS_MAX_EMPS = 150, ROS_OFF = 'OFF';
var ROS_EFF_ = null;
function periodEnd_(key) { return key + '-25'; }
function nextKey_(key) { var y = +key.slice(0, 4), m = +key.slice(5, 7) + 1; if (m > 12) { m = 1; y++; } return y + '-' + ('0' + m).slice(-2); }
function rosDays_(key) {
  var out = [], d = new Date(periodStart_(key) + 'T00:00:00Z'), end = periodEnd_(key);
  for (var i = 0; i < 40; i++) { var iso = d.toISOString().slice(0, 10); if (iso > end) break; out.push(iso); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
function rosDayOf_(key, day) { var y = +key.slice(0, 4), m = +key.slice(5, 7), last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return key + '-' + ('0' + Math.min(day, last)).slice(-2); }
/** plan: until the deadline day of the month before the period; adjust: until the close day of the period's last month. */
function rosDeadline_(key) { return rosDayOf_(prevKey_(key), settingNum_('ROSTER_DEADLINE_DAY')); }
function rosClose_(key) { return rosDayOf_(key, settingNum_('ROSTER_CLOSE_DAY')); }
function rosShifts_() {
  var seen = {};
  return safeRead_(SHEET_SHIFTS).map(function (r) { return { code: textOf_(r.Code), start: timeOf_(r.Start) || textOf_(r.Start), end: timeOf_(r.End) || textOf_(r.End) }; })
    .filter(function (s) { var k = s.code.toUpperCase(); if (!s.code || k === ROS_OFF || seen[k]) return false; seen[k] = 1; return true; });
}
function rosRows_() { return safeRead_(SHEET_ROS).filter(function (r) { return textOf_(r.RosterID); }); }
/** Approved schedule per employee of a period: { code: [value per day] } (plans in decision order, then the approved changes). */
function rosEff_(key) {
  ROS_EFF_ = ROS_EFF_ || {};
  if (ROS_EFF_[key]) return ROS_EFF_[key];
  var eff = {}, n = rosDays_(key).length;
  rosRows_().filter(function (r) { return textOf_(r.Period) === key && textOf_(r.Status) === 'Approved'; })
    .sort(function (a, b) { return String(a.DecidedAt) < String(b.DecidedAt) ? -1 : 1; })
    .forEach(function (r) {
      if (textOf_(r.Kind) === 'Plan') { var d = jsonOf_(r.Days, {}); Object.keys(d).forEach(function (c) { var a = String(d[c]).split('|'); while (a.length < n) a.push(''); eff[c] = a.slice(0, n); }); }
      else { var ch = jsonOf_(r.Changes, {}); Object.keys(ch).forEach(function (c) { if (!eff[c]) return; Object.keys(ch[c]).forEach(function (i) { eff[c][+i] = ch[c][i][1]; }); }); }
    });
  ROS_EFF_[key] = eff; return eff;
}
/** The active employees of the same department under this person (any level). */
function rosTeam_(emp) {
  var me = codeOf_(emp), dept = textOf_(emp.Dept).toLowerCase(), by = {}, all = activeEmps_();
  all.forEach(function (x) { by[codeOf_(x)] = x; });
  return all.filter(function (e) {
    if (codeOf_(e) === me || textOf_(e.Dept).toLowerCase() !== dept) return false;
    var cur = e, seen = {};
    for (var i = 0; i < 15 && cur; i++) { var mc = String(cur.ManagerCode || '').trim().replace(/\.0+$/, ''); if (!mc || seen[mc]) return false; if (mc === me) return true; seen[mc] = 1; cur = by[mc]; }
    return false;
  });
}
function rosPeriods_() {
  var today = todayIso_(), cur = periodKey_(today), list = [prevKey_(cur), cur, nextKey_(cur)];
  return list.map(function (k) {
    var dl = rosDeadline_(k), cl = rosClose_(k), start = periodStart_(k);
    var mode = today <= dl ? 'plan' : today <= cl ? 'adjust' : 'view';
    return { key: k, from: start, to: periodEnd_(k), deadline: dl, close: cl, mode: mode };
  });
}
function rosView_(r, names) {
  var by = textOf_(r.SubmittedBy), n = (names || namesMap_())[by] || {};
  return { RosterID: textOf_(r.RosterID), Period: textOf_(r.Period), Kind: textOf_(r.Kind), Dept: textOf_(r.Dept), SubmittedBy: by, SubmittedName: n.ar || '', SubmittedNameEn: n.en || '',
           SubmittedAt: String(r.SubmittedAt || ''), Codes: jsonOf_(r.Codes, []), Note: textOf_(r.Note), Status: textOf_(r.Status), DecidedBy: textOf_(r.DecidedBy), DecidedAt: String(r.DecidedAt || ''), HRNote: textOf_(r.HRNote) };
}
/** Portal (manager): periods, shifts, team and the schedules of one period. */
function rosterInit_(emp, q) {
  typeOnOrThrow_('Roster');
  var team = rosTeam_(emp), me = codeOf_(emp);
  if (!team.length) throw new Error('مفيش موظفين تحت إدارتك في نفس الإدارة | You have no employees under you in the same department');
  var periods = rosPeriods_(), key = String((q || {}).period || '');
  if (!periods.some(function (p) { return p.key === key; })) key = (periods.filter(function (p) { return p.mode === 'plan'; })[0] || periods[1]).key;
  var names = namesMap_(), codes = {}; team.forEach(function (e) { codes[codeOf_(e)] = 1; });
  var eff = rosEff_(key), effTeam = {}; Object.keys(eff).forEach(function (c) { if (codes[c]) effTeam[c] = eff[c]; });
  var subs = rosRows_().filter(function (r) { return textOf_(r.Period) === key && (textOf_(r.SubmittedBy) === me || jsonOf_(r.Codes, []).some(function (c) { return codes[c]; })) && textOf_(r.Status) !== 'Replaced'; })
    .map(function (r) { var v = rosView_(r, names); v.Mine = v.SubmittedBy === me; if (v.Mine && v.Status === 'Pending') { v.Days = jsonOf_(r.Days, {}); v.Changes = jsonOf_(r.Changes, {}); } return v; })
    .sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; });
  var pend = {}; subs.forEach(function (s) { if (s.Status === 'Pending') s.Codes.forEach(function (c) { if (codes[c]) pend[c] = { id: s.RosterID, kind: s.Kind, by: s.SubmittedBy, mine: s.Mine }; }); });
  return { ok: true, periods: periods, period: key, days: rosDays_(key), shifts: rosShifts_(), eff: effTeam, subs: subs, pending: pend,
           team: team.map(function (e) { var c = codeOf_(e); return { code: c, name: (names[c] || {}).ar || '', nameEn: (names[c] || {}).en || '', pos: textOf_(e.Position), posAr: textOf_(e.PositionAr) }; })
             .sort(function (a, b) { return a.code.localeCompare(b.code, 'en', { numeric: true }); }) };
}
function rosHrCodes_(dept) {
  var codes = fixedAdmins_().concat(splitList_(settingText_('EXTRA_ADMINS'))), seen = {}, out = [];
  safeRead_(SHEET_APPR).forEach(function (r) { if (!/^(no|n|false|0|لا)$/i.test(textOf_(r.Active))) codes.push(String(r.EmpCode).trim().replace(/\.0+$/, '')); });
  codes.forEach(function (c) { if (!c || seen[c]) return; seen[c] = 1; var e = findEmp_(c); if (e && scopeAllows_(approverScope_(e), 'Roster', dept)) out.push(c); });
  return out;
}
function rosterSubmit_(emp, q) {
  typeOnOrThrow_('Roster');
  var me = codeOf_(emp), key = String(q.period || ''), kind = q.kind === 'Adjust' ? 'Adjust' : 'Plan';
  var p = rosPeriods_().filter(function (x) { return x.key === key; })[0];
  if (!p) throw new Error('الفترة غير متاحة | This period is not available');
  if (kind === 'Plan' && p.mode !== 'plan') throw new Error('آخر ميعاد لجدول الفترة دي كان ' + p.deadline + '. تقدر تبعت تعديل بس على جدول معتمد | The deadline for this period was ' + p.deadline + '; you can only send changes to an approved schedule');
  if (kind === 'Adjust' && p.mode === 'view') throw new Error('الفترة دي اتقفلت للمرتبات | This period is closed for payroll');
  var team = {}; rosTeam_(emp).forEach(function (e) { team[codeOf_(e)] = e; });
  var shifts = {}; rosShifts_().forEach(function (s) { shifts[s.code.toUpperCase()] = s.code; });
  if (!Object.keys(shifts).length) throw new Error('الورديات مش متسجّلة في البوابة. HR لازم يرفع بيانات البوابة من البرنامج مع ملف الحضور | No shifts in the portal yet; HR must push the portal data with the attendance workbook loaded');
  var clean = function (v) { v = String(v == null ? '' : v).trim().toUpperCase(); if (v === ROS_OFF) return ROS_OFF; if (!shifts[v]) throw new Error('وردية غير معروفة: ' + v + ' | Unknown shift: ' + v); return shifts[v]; };
  var n = rosDays_(key).length, note = String(q.note || '').trim().slice(0, 500), days = {}, changes = {}, codes = [];
  var input = q.days && typeof q.days === 'object' ? q.days : {};
  Object.keys(input).forEach(function (c) { if (!team[c]) throw new Error('الموظف ' + c + ' مش تحت إدارتك | Employee ' + c + ' is not under you'); });
  var eff = rosEff_(key), rows = rosRows_(), names = namesMap_();
  if (kind === 'Plan') {
    Object.keys(input).forEach(function (c) {
      var a = Array.isArray(input[c]) ? input[c] : String(input[c] || '').split('|');
      if (a.every(function (v) { return !String(v || '').trim(); })) return;
      if (a.length !== n || a.some(function (v) { return !String(v || '').trim(); })) throw new Error('جدول ' + ((names[c] || {}).ar || c) + ' ناقص: لازم كل الأيام | The schedule of ' + ((names[c] || {}).en || c) + ' is incomplete: fill every day');
      days[c] = a.map(clean).join('|'); codes.push(c);
    });
  } else {
    if (note.length < 3) throw new Error('اكتب سبب التعديل | Write the reason for the change');
    Object.keys(input).forEach(function (c) {
      if (!eff[c]) throw new Error(((names[c] || {}).ar || c) + ': مفيش جدول معتمد للفترة دي | ' + ((names[c] || {}).en || c) + ': no approved schedule for this period');
      var ch = input[c] && typeof input[c] === 'object' ? input[c] : {}, out = {};
      Object.keys(ch).forEach(function (i) { var ix = Number(i); if (!(ix >= 0 && ix < n && ix === Math.floor(ix))) throw new Error('يوم غير صحيح | Invalid day'); var nu = clean(ch[i]); if (nu !== eff[c][ix]) out[ix] = [eff[c][ix] || '', nu]; });
      if (Object.keys(out).length) { changes[c] = out; codes.push(c); }
    });
  }
  if (!codes.length) throw new Error(kind === 'Plan' ? 'املا جدول موظف واحد على الأقل | Fill the schedule of at least one employee' : 'مفيش أي تغيير عن الجدول المعتمد | Nothing differs from the approved schedule');
  if (codes.length > ROS_MAX_EMPS) throw new Error('الحد الأقصى ' + ROS_MAX_EMPS + ' موظف في المرة | At most ' + ROS_MAX_EMPS + ' employees at a time');
  var id, lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    ensureSheet_(SHEET_ROS, ROS_HEADERS);
    rows = rosRows_();
    var mineOld = [];
    rows.forEach(function (r) {
      if (textOf_(r.Period) !== key || textOf_(r.Status) !== 'Pending') return;
      var overlap = jsonOf_(r.Codes, []).filter(function (c) { return codes.indexOf(c) >= 0; });
      if (!overlap.length) return;
      if (textOf_(r.SubmittedBy) === me && textOf_(r.Kind) === kind) { mineOld.push(textOf_(r.RosterID)); return; }
      var who = (names[textOf_(r.SubmittedBy)] || {});
      throw new Error('فيه ' + (textOf_(r.Kind) === 'Plan' ? 'جدول' : 'تعديل') + ' تحت المراجعة عند HR لـ ' + overlap.slice(0, 3).map(function (c) { return (names[c] || {}).ar || c; }).join('، ') + ' (من ' + (who.ar || textOf_(r.SubmittedBy)) + ') | A schedule under HR review already covers ' + overlap.slice(0, 3).join(', '));
    });
    mineOld.forEach(function (oid) { updateById_(SHEET_ROS, 'RosterID', oid, { Status: 'Replaced' }); });
    id = 'RS' + Date.now() + '-' + Utilities.getUuid().slice(0, 4);
    appendObj_(SHEET_ROS, { RosterID: id, Period: key, Kind: kind, Dept: textOf_(emp.Dept), SubmittedBy: me, SubmittedAt: new Date().toISOString(), Codes: JSON.stringify(codes),
                            Days: kind === 'Plan' ? JSON.stringify(days) : '', Changes: kind === 'Adjust' ? JSON.stringify(changes) : '', Note: note, Status: 'Pending', DecidedBy: '', DecidedAt: '', HRNote: '' });
  } finally { lock.releaseLock(); }
  logEvent_(me, 'roster-' + kind.toLowerCase(), id + ' ' + key + ' x' + codes.length);
  var who = (names[me] || {}), pl = key;
  rosHrCodes_(textOf_(emp.Dept)).forEach(function (c) {
    if (c === me) return;
    notify_(c, 'roster-hr', id, (kind === 'Plan' ? 'جدول عمل ' : 'تعديل جدول عمل ') + pl + ' من ' + (who.ar || me) + ' (' + codes.length + ' موظف) مستني موافقتك', (kind === 'Plan' ? 'Work schedule ' : 'Schedule change ') + pl + ' from ' + (who.en || me) + ' (' + codes.length + ' employees) waits for your decision');
  });
  mailHr_('Roster', textOf_(emp.Dept), who.ar || me, me);
  var out = rosterInit_(emp, { period: key }); out.id = id; return out;
}
function rosterWithdraw_(emp, q) {
  var me = codeOf_(emp), r = rosRows_().filter(function (x) { return textOf_(x.RosterID) === String(q.id || ''); })[0];
  if (!r || textOf_(r.SubmittedBy) !== me) throw new Error('غير موجود | Not found');
  if (textOf_(r.Status) !== 'Pending') throw new Error(ACTED_MSG_);
  updateById_(SHEET_ROS, 'RosterID', textOf_(r.RosterID), { Status: 'Withdrawn' });
  logEvent_(me, 'roster-withdraw', textOf_(r.RosterID));
  return rosterInit_(emp, { period: textOf_(r.Period) });
}
/* ---------- HR (HR app) ---------- */
function rosScope_(emp) { var sc = approverScope_(emp); if (!sc.approver) throw new Error('غير مصرح | Not authorized'); return sc; }
function rosterList_(emp, q) {
  var sc = rosScope_(emp), names = namesMap_(), st = String((q || {}).status || 'Pending');
  var rows = rosRows_().filter(function (r) { return scopeAllows_(sc, 'Roster', textOf_(r.Dept)) && textOf_(r.Status) !== 'Replaced' && (st === 'all' || textOf_(r.Status) === st); })
    .map(function (r) { return rosView_(r, names); }).sort(function (a, b) { return a.SubmittedAt < b.SubmittedAt ? 1 : -1; }).slice(0, 300);
  return { ok: true, rows: rows, periods: rosPeriods_(), shifts: rosShifts_() };
}
function rosterGet_(emp, q) {
  var sc = rosScope_(emp), r = rosRows_().filter(function (x) { return textOf_(x.RosterID) === String((q || {}).id || ''); })[0];
  if (!r || !scopeAllows_(sc, 'Roster', textOf_(r.Dept))) throw new Error('غير موجود | Not found');
  var v = rosView_(r), key = v.Period, eff = rosEff_(key), names = namesMap_(), pos = {};
  readSheet_(SHEET_EMP).forEach(function (e) { pos[codeOf_(e)] = textOf_(e.Position); });
  v.Days = jsonOf_(r.Days, {}); v.Changes = jsonOf_(r.Changes, {}); v.days = rosDays_(key); v.shifts = rosShifts_();
  v.people = v.Codes.map(function (c) { var n = names[c] || {}; return { code: c, name: n.ar || '', nameEn: n.en || '', pos: pos[c] || '', base: eff[c] || null }; });
  return { ok: true, roster: v };
}
function rosterDecide_(emp, q) {
  var sc = rosScope_(emp), me = codeOf_(emp), dec = q.decision === 'Approved' ? 'Approved' : 'Rejected', note = String(q.note || '').trim().slice(0, 500);
  if (dec === 'Rejected' && note.length < 3) throw new Error('اكتب سبب الرفض | Write the reason for rejecting');
  var r, lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    r = rosRows_().filter(function (x) { return textOf_(x.RosterID) === String(q.id || ''); })[0];
    if (!r || !scopeAllows_(sc, 'Roster', textOf_(r.Dept))) throw new Error('غير موجود | Not found');
    if (textOf_(r.Status) !== 'Pending') throw new Error(ACTED_MSG_);
    if (textOf_(r.SubmittedBy) === me) throw new Error('مينفعش توافق على جدول إنت باعته | You cannot decide on a schedule you sent');
    updateById_(SHEET_ROS, 'RosterID', textOf_(r.RosterID), { Status: dec, DecidedBy: me, DecidedAt: new Date().toISOString(), HRNote: note });
  } finally { lock.releaseLock(); }
  ROS_EFF_ = null;
  var id = textOf_(r.RosterID), key = textOf_(r.Period), kind = textOf_(r.Kind), codes = jsonOf_(r.Codes, []);
  logEvent_(me, 'roster-' + dec.toLowerCase(), id);
  notify_(textOf_(r.SubmittedBy), 'roster-done', id, (kind === 'Plan' ? 'جدول العمل ' : 'تعديل جدول العمل ') + key + (dec === 'Approved' ? ' اتعتمد من HR' : ' اترفض من HR: ' + note),
          (kind === 'Plan' ? 'Work schedule ' : 'Schedule change ') + key + (dec === 'Approved' ? ' was approved by HR' : ' was rejected by HR: ' + note));
  if (dec === 'Approved') codes.forEach(function (c) {
    notify_(c, 'roster-mine', id, kind === 'Plan' ? 'جدول عملك لفترة ' + key + ' اتعتمد. شوفه في الحضور' : 'جدول عملك لفترة ' + key + ' اتعدّل. شوفه في الحضور',
            kind === 'Plan' ? 'Your work schedule for ' + key + ' was approved. See it in Attendance' : 'Your work schedule for ' + key + ' was changed. See it in Attendance');
  });
  return rosterList_(emp, { status: q.status || 'Pending' });
}
/** Approved schedules of the given periods (default: previous, current, next) for the attendance engine of the HR app. */
function rosterEffective_(emp, q) {
  var sc = rosScope_(emp), keys = Array.isArray((q || {}).periods) && q.periods.length ? q.periods.slice(0, 6).map(String) : rosPeriods_().map(function (p) { return p.key; });
  var dept = {}; activeEmps_().forEach(function (e) { dept[codeOf_(e)] = textOf_(e.Dept); });
  var map = {}, n = 0;
  keys.forEach(function (k) {
    if (!/^\d{4}-\d{2}$/.test(k)) return;
    var days = rosDays_(k), eff = rosEff_(k);
    Object.keys(eff).forEach(function (c) {
      if (!scopeAllows_(sc, 'Roster', dept[c] || '')) return;
      map[c] = map[c] || {};
      eff[c].forEach(function (v, i) { if (v) { map[c][days[i]] = v; n++; } });
    });
  });
  return { ok: true, periods: keys, map: map, cells: n, shifts: rosShifts_() };
}
/** The employee's own approved schedule (previous, current and next period) for the portal attendance page. */
function rosterMine_(emp) {
  var c = codeOf_(emp), out = {};
  try { if (typesOff_().indexOf('Roster') >= 0) return out; rosPeriods_().forEach(function (p) { var e = rosEff_(p.key)[c]; if (e) rosDays_(p.key).forEach(function (d, i) { if (e[i]) out[d] = e[i]; }); }); } catch (e) { /* no schedules yet */ }
  return out;
}

/* ======================================================================================
   PUSH NOTIFICATIONS (Firebase Cloud Messaging) — the "My day" reminders reach the phone even when the portal is closed.
   Script properties (Project settings → Script properties), all from the Firebase console of your project:
     FCM_CONFIG = the web app config JSON ({"apiKey":…,"authDomain":…,"projectId":…,"messagingSenderId":…,"appId":…})
     FCM_VAPID  = Cloud Messaging → Web Push certificates → the key pair (public key)
     FCM_SA     = Service accounts → Generate new private key → the whole JSON file
   Then run pushSetup() once from the editor: it adds a trigger that runs pushTick() every minute.
   PushTokens: one row per phone / browser (Token, Code …); a token that FCM says is gone is removed.
   ====================================================================================== */
var SHEET_PUSH = 'PushTokens', PUSH_HEADERS = ['Token', 'Code', 'Device', 'Url', 'Lang', 'CreatedAt', 'LastSeen'];
function pushProp_(k) { return String(PropertiesService.getScriptProperties().getProperty(k) || '').trim(); }
function pushWebCfg_() {
  var c = pushProp_('FCM_CONFIG'); if (!c) return null;
  c = c.replace(/^[^{]*/, '').replace(/[^}]*$/, '');   // tolerate "const firebaseConfig = {...};" pasted as is
  try { var o = JSON.parse(c); } catch (e) { try { o = JSON.parse(c.replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/g, '}')); } catch (e2) { return null; } }
  if (!o || !o.apiKey || !o.projectId || !o.messagingSenderId || !o.appId) return null;
  return { apiKey: String(o.apiKey), authDomain: String(o.authDomain || ''), projectId: String(o.projectId), storageBucket: String(o.storageBucket || ''), messagingSenderId: String(o.messagingSenderId), appId: String(o.appId) };
}
function pushSa_() { var s = pushProp_('FCM_SA'); if (!s) return null; try { var o = JSON.parse(s); return o && o.client_email && o.private_key ? o : null; } catch (e) { return null; } }
function pushCfg_(emp) {
  var cfg = pushWebCfg_(), vapid = pushProp_('FCM_VAPID'), on = !!(cfg && vapid && pushSa_());
  return { ok: true, on: on, cfg: on ? cfg : null, vapid: on ? vapid : '', mine: on ? pushRowsOf_(codeOf_(emp)).length : 0 };
}
function pushSheet_() { return ensureSheet_(SHEET_PUSH, PUSH_HEADERS); }
function pushAll_() {
  var sh = pushSheet_(), v = sh.getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) if (String(v[i][0] || '').trim()) out.push({ row: i + 1, token: String(v[i][0]).trim(), code: String(v[i][1]).trim().replace(/\.0+$/, ''), url: String(v[i][3] || ''), lang: String(v[i][4] || 'ar') });
  return out;
}
function pushRowsOf_(code) { return pushAll_().filter(function (r) { return r.code === String(code); }); }
function pushReg_(emp, q) {
  var tok = String(q.token || '').trim(); if (!/^[\w:\-]{20,4096}$/.test(tok)) throw new Error('رمز الإشعارات مش صحيح | Bad notification token');
  var me = codeOf_(emp), url = String(q.url || '').slice(0, 300), lang = q.lang === 'en' ? 'en' : 'ar', dev = String(q.device || '').slice(0, 120), now = new Date().toISOString();
  if (url && !/^https:\/\//.test(url)) url = '';
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = pushSheet_(), all = pushAll_(), hit = all.filter(function (r) { return r.token === tok; })[0];
    if (hit) sh.getRange(hit.row, 2, 1, 6).setValues([[me, dev, url, lang, sh.getRange(hit.row, 6).getValue() || now, now]]);
    else sh.appendRow([tok, me, dev, url, lang, now, now]);
    /* a person keeps at most 8 phones / browsers (the oldest go first) */
    var mine = pushAll_().filter(function (r) { return r.code === me; }); if (mine.length > 8) for (var i = mine.length - 9; i >= 0; i--) sh.deleteRow(mine[i].row);
  } finally { lock.releaseLock(); }
  return { ok: true, mine: pushRowsOf_(me).length };
}
function pushUnreg_(emp, q) {
  var tok = String(q.token || '').trim(); if (!tok) return { ok: true };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { var sh = pushSheet_(), all = pushAll_(); for (var i = all.length - 1; i >= 0; i--) if (all[i].token === tok) sh.deleteRow(all[i].row); } finally { lock.releaseLock(); }
  return { ok: true };
}
function pushB64_(x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); }
function pushAccess_() {
  var c = CacheService.getScriptCache(), t = c.get('fcm_at'); if (t) return t;
  var sa = pushSa_(); if (!sa) throw new Error('FCM_SA is missing');
  var now = Math.floor(Date.now() / 1000);
  var h = pushB64_(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), cl = pushB64_(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  var sig = pushB64_(Utilities.computeRsaSha256Signature(h + '.' + cl, sa.private_key));
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: h + '.' + cl + '.' + sig }, muteHttpExceptions: true });
  var j = JSON.parse(r.getContentText() || '{}'); if (!j.access_token) throw new Error('FCM sign-in failed: ' + r.getContentText().slice(0, 200));
  c.put('fcm_at', j.access_token, 3000); return j.access_token;
}
/** Sends one message to every phone of a person. Returns how many got it; tokens FCM no longer knows are removed. */
function pushSendTo_(code, data) {
  var rows = pushRowsOf_(code); if (!rows.length) return 0;
  var sa = pushSa_(), at = pushAccess_(), url = 'https://fcm.googleapis.com/v1/projects/' + (sa.project_id || (pushWebCfg_() || {}).projectId) + '/messages:send', sent = 0, gone = [];
  rows.forEach(function (r) {
    var src = (r.lang === 'en' && data.en) ? data.en : data, d = {}; Object.keys(src).forEach(function (k) { if (k !== 'en') d[k] = String(src[k] == null ? '' : src[k]); }); d.lang = r.lang === 'en' ? 'en' : 'ar'; if (!d.url) d.url = r.url || '';
    var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + at }, muteHttpExceptions: true,
      payload: JSON.stringify({ message: { token: r.token, data: d, webpush: { headers: { Urgency: 'high', TTL: '900' } } } }) });
    var code_ = res.getResponseCode(), txt = res.getContentText();
    if (code_ === 200) sent++; else if (code_ === 404 || /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT.*token/i.test(txt)) gone.push(r.token);
    else console.warn('FCM ' + code_ + ' ' + txt.slice(0, 300));
  });
  if (gone.length) { try { var sh = pushSheet_(), all = pushAll_(); for (var i = all.length - 1; i >= 0; i--) if (gone.indexOf(all[i].token) >= 0) sh.deleteRow(all[i].row); } catch (e) {} }
  return sent;
}
function pushTest_(emp) {
  var me = codeOf_(emp); if (!pushRowsOf_(me).length) throw new Error('فعّل الإشعارات على الجهاز ده الأول | Turn on notifications on this device first');
  var n = pushSendTo_(me, { title: 'Flex PET', body: 'الإشعارات شغالة على الجهاز ده ✓', tag: 'push-test', en: { title: 'Flex PET', body: 'Notifications are on for this device ✓', tag: 'push-test' } });
  return { ok: true, sent: n };
}
/* the same days as "My day" in the browser */
function pushDate_(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
function pushDiff_(a, b) { return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5); }
function pushHit_(t, d) {
  var r = t.rep || { type: 'once' }, st = pushDate_(t.start); if (!st) return false; var n = pushDiff_(st, d); if (n < 0) return false; var w = d.getDay();
  switch (r.type) {
    case 'once': return n === 0; case 'daily': return true; case 'workdays': return w <= 4; case 'weekly': return (r.days || []).indexOf(w) >= 0;
    case 'every': return n % Math.max(1, +r.n || 1) === 0;
    case 'monthly': var dom = Math.max(1, Math.min(31, +r.dom || 1)), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return d.getDate() === Math.min(dom, last);
  }
  return false;
}
function pushOccurs_(t, d) {
  if (!t || t.paused || !pushHit_(t, d)) return false; var e = t.end || { type: 'never' };
  if (e.type === 'date') { var ed = pushDate_(e.date); if (ed && pushDiff_(ed, d) > 0) return false; }
  if (e.type === 'count' && (t.rep || {}).type !== 'once') { var st = pushDate_(t.start), lim = Math.max(1, +e.count || 1), c = 0, x = new Date(st.getTime()), n = pushDiff_(st, d); if (n > 3700) return false;
    for (var i = 0; i <= n; i++) { if (pushHit_(t, x)) c++; x.setDate(x.getDate() + 1); } if (c > lim) return false; }
  return true;
}
/* ---- buttons on the phone notification (Snooze 10 min / Done) and opening the task ----
   Each reminder carries a key (HMAC of task + day + owner) that works for that task on that day only, so the buttons need no sign-in. */
function pushActSecret_() {
  var p = PropertiesService.getScriptProperties(), k = p.getProperty('PUSH_ACT_SECRET');
  if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('PUSH_ACT_SECRET', k); }
  return k;
}
function pushActKey_(id, day, owner) { return pushB64_(Utilities.computeHmacSha256Signature(String(id) + '|' + day + '|' + owner, pushActSecret_())).slice(0, 32); }
function pushApiUrl_() { try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; } }
function pushRemData_(t, owner, ds, bAr, bEn) {
  var base = { tag: 'rem-' + t.id, id: t.id, v: t.v || '', day: ds, ak: pushActKey_(t.id, ds, owner), api: pushApiUrl_() };
  var ar = Object.assign({ title: '🔔 ' + t.title, body: bAr, snz: 'أجّل ١٠ دقايق', done: 'تمت' }, base);
  ar.en = Object.assign({ title: '🔔 ' + t.title, body: bEn, snz: 'Snooze 10 min', done: 'Done' }, base);
  return ar;
}
var PUSH_SNZ_KEY = 'PUSH_SNOOZES';
function pushSnzRead_() { try { var a = JSON.parse(PropertiesService.getScriptProperties().getProperty(PUSH_SNZ_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function pushSnzWrite_(a) { PropertiesService.getScriptProperties().setProperty(PUSH_SNZ_KEY, JSON.stringify(a.slice(-200))); }
function pushAct_(q) {
  var id = String(q.id || ''), day = String(q.day || ''), ak = String(q.ak || ''), act = String(q.act || '');
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !ak) throw new Error('bad request');
  var r = taskFind_(id); if (!r || String(r.Status || '') === 'deleted') throw new Error('المهمة اتمسحت | The task was deleted');
  var owner = String(r.Owner || '').trim().replace(/\.0+$/, '');
  if (pushActKey_(id, day, owner) !== ak) throw new Error('مش مسموح | Not allowed');
  if (act === 'snooze') {
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try { var a = pushSnzRead_().filter(function (x) { return !(x.id === id && x.day === day); }); a.push({ id: id, day: day, owner: owner, at: Date.now() + 10 * 60000 }); pushSnzWrite_(a); } finally { lock.releaseLock(); }
    return { ok: true, snoozed: 10 };
  }
  if (act === 'done') {
    var lk = LockService.getScriptLock(); lk.waitLock(20000);
    try { var d = taskJson_(r.Done, {}); d[day] = { at: new Date().toISOString(), by: owner }; taskWrite_(r.ID, { Done: JSON.stringify(d), UpdatedAt: new Date().toISOString() }); } finally { lk.releaseLock(); }
    try { var b = pushSnzRead_(), n = b.filter(function (x) { return !(x.id === id && x.day === day); }); if (n.length !== b.length) pushSnzWrite_(n); } catch (e) {}
    return { ok: true, done: true };
  }
  throw new Error('bad action');
}
/* snoozed reminders whose 10 minutes are up go out again (unless the task was done meanwhile) */
function pushSnzTick_(names) {
  var a = pushSnzRead_(); if (!a.length) return;
  var now = Date.now(), keep = [], due = [];
  a.forEach(function (x) { if (now - x.at > 864e5) return; if (x.at <= now) due.push(x); else keep.push(x); });
  if (!due.length && keep.length === a.length) return;
  pushSnzWrite_(keep);
  due.forEach(function (x) {
    var r = taskFind_(x.id); if (!r || String(r.Status || '') === 'deleted' || String(r.Paused) === 'Yes') return;
    var t = taskObj_(r, names), o = String(r.Owner || '').trim().replace(/\.0+$/, ''); if ((t.done || {})[x.day]) return;
    var m = /^(\d{1,2}):(\d{2})/.exec(t.time || ''), h12 = m ? ((+m[1]) % 12 || 12) + ':' + m[2] : '', pm = m && +m[1] >= 12;
    var bAr = 'تذكير مؤجل' + (h12 ? ' · ميعادها ' + h12 + (pm ? ' م' : ' ص') : ''), bEn = 'Snoozed reminder' + (h12 ? ' · due ' + h12 + (pm ? ' PM' : ' AM') : '');
    try { pushSendTo_(o, pushRemData_(t, o, x.day, bAr, bEn)); } catch (e) { console.warn('snooze push ' + e); }
  });
}
/** Runs every minute (trigger from pushSetup): sends the reminders that are due now. */
function pushTick() {
  if (!pushSa_()) return;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(2000)) return;
  try {
    try { pushSnzTick_(taskNames_()); } catch (e) { console.warn('snooze ' + e); }
    var codes = {}; pushAll_().forEach(function (r) { codes[r.code] = 1; }); if (!Object.keys(codes).length) return;
    var now = new Date(), ds = Utilities.formatDate(now, TZ_, 'yyyy-MM-dd'), nm = (+Utilities.formatDate(now, TZ_, 'H')) * 60 + (+Utilities.formatDate(now, TZ_, 'm'));
    var day = pushDate_(ds), cache = CacheService.getScriptCache(), names = null;
    taskRows_().forEach(function (r) {
      var o = String(r.Owner || '').trim().replace(/\.0+$/, ''); if (!codes[o] || String(r.Paused) === 'Yes') return;
      var t = taskObj_(r, names || (names = taskNames_())); if (!(t.rem >= 0) || !t.time || (t.done || {})[ds] || !pushOccurs_(t, day)) return;
      var m = /^(\d{1,2}):(\d{2})/.exec(t.time); if (!m) return; var tm = (+m[1]) * 60 + (+m[2]), at = tm - t.rem;
      if (nm < at || nm >= at + 15) return;                       // up to 15 minutes late if a run was missed
      var key = 'push|' + t.id + '|' + ds + '|' + t.time + '|' + t.rem; if (cache.get(key)) return; cache.put(key, '1', 21600);
      var h12 = ((+m[1]) % 12 || 12) + ':' + m[2], pm = +m[1] >= 12, left = tm - nm;
      var bAr = h12 + (pm ? ' م' : ' ص') + (left > 0 ? ' · بعد ' + (left === 1 ? 'دقيقة' : left === 2 ? 'دقيقتين' : left <= 10 ? left + ' دقايق' : left + ' دقيقة') : '') + (t.by && t.by !== o ? ' · من: ' + t.byName : '') + (t.label ? ' · ' + t.label : '');
      var bEn = h12 + (pm ? ' PM' : ' AM') + (left > 0 ? ' · in ' + left + ' min' : '') + (t.by && t.by !== o ? ' · from: ' + t.byName : '') + (t.label ? ' · ' + t.label : '');
      try { pushSendTo_(o, pushRemData_(t, o, ds, bAr, bEn)); } catch (e) { console.warn('push ' + e); }
    });
  } finally { lock.releaseLock(); }
}
/** Run once from the Apps Script editor: adds the every-minute trigger for pushTick (and asks for the permissions it needs). */
function pushSetup() {
  ScriptApp.getProjectTriggers().forEach(function (tr) { if (tr.getHandlerFunction() === 'pushTick') ScriptApp.deleteTrigger(tr); });
  ScriptApp.newTrigger('pushTick').timeBased().everyMinutes(1).create();
  pushSheet_();
  var ok = !!(pushWebCfg_() && pushProp_('FCM_VAPID') && pushSa_());
  if (ok) pushAccess_();
  Logger.log(ok ? 'Push is ready: the trigger runs every minute.' : 'Trigger added, but FCM_CONFIG / FCM_VAPID / FCM_SA are missing or not valid.');
}

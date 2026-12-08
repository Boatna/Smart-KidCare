const SPREADSHEET_ID = "1bePdeRo_aHmPK-764Kt_6ePXGra85_6h1KUIWwXRVsI";

let _dbCache = null;

function getDB() {
  if (_dbCache) return _dbCache;
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) { _dbCache = active; return _dbCache; }
  } catch (e) {}

  if (SPREADSHEET_ID && SPREADSHEET_ID.trim() !== "") {
    try {
      _dbCache = SpreadsheetApp.openById(SPREADSHEET_ID.trim());
      return _dbCache;
    } catch (err) {
      console.warn("Could not open spreadsheet by ID, falling back to active:", err);
    }
  }
  _dbCache = SpreadsheetApp.getActiveSpreadsheet();
  return _dbCache;
}

const TZ = "Asia/Bangkok";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_SECONDS = 900;
const CONTACT_STATUSES = ["Open", "In Progress", "Closed"];
const NEWS_CACHE_KEY = "news_active_v2";
const NEWS_CACHE_SEC = 300;
const VIDEOS_CACHE_KEY = "videos_active_v1";
const VIDEOS_CACHE_SEC = 300;
const APPS_CACHE_KEY = "apps_active_raw_v1";
const APPS_CACHE_SEC = 300;
const DEFAULT_LOG_RETENTION_MONTHS = 6;
const ARCHIVE_TRIGGER_FN = "runMonthlyLogArchive";
const CONTACT_RATE_MAX = 5;
const CONTACT_RATE_WINDOW_SEC = 600;
const DEFAULT_VIDEOS = [
  ["yt-1", "หลักสูตรอุปกรณ์คุ้มครองความปลอดภัยส่วนบุคคล", "https://youtu.be/T1CSETUYaEo?si=y0CkQ9_GhPeFtBN-", "แนวทางปฏิบัติตามมาตรฐานความปลอดภัย อาชีวอนามัย และการบริหารจัดการสิ่งแวดล้อมอย่างยั่งยืน", "หลักสูตรแนะนำ", 1, "Active"],
  ["yt-2", "[เรียนรู้ 5ส.] ส.สะดวก", "https://youtu.be/TMy6mko6zHU?si=LcPBYO3ccRQ7m7Yd", "แนวทางปฏิบัติตามมาตรฐานความปลอดภัย อาชีวอนามัย และการบริหารจัดการสิ่งแวดล้อมอย่างยั่งยืน", "เรียนรู้ 5 ส.", 2, "Active"],
  ["yt-3", "[สื่อการสอนงานติดตั้งเครื่องปรับอากาศขนาดเล็ก] เครื่องมือสำหรับงานติดตั้ง", "https://youtu.be/3u_ybJdNzOU?si=C9K4gfO-6SSVe8IE", "แนวทางปฏิบัติตามมาตรฐานความปลอดภัย อาชีวอนามัย และการบริหารจัดการสิ่งแวดล้อมอย่างยั่งยืน", "สื่อการสอน", 3, "Active"]
];

let _tzCache = null;
function getSheetTz_() {
  if (_tzCache) return _tzCache;
  try { _tzCache = getDB().getSpreadsheetTimeZone() || TZ; } catch (e) { _tzCache = TZ; }
  return _tzCache;
}

function nowString_() {
  return Utilities.formatDate(new Date(), getSheetTz_(), "yyyy-MM-dd HH:mm:ss");
}

function dateValue_(s) {
  if (!s) return 0;
  if (s instanceof Date) return isNaN(s.getTime()) ? 0 : s.getTime();
  const str = String(s).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    return new Date(
      Number(m[1]), Number(m[2]) - 1, Number(m[3]),
      Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0)
    ).getTime();
  }
  const t = new Date(str.replace(" ", "T")).getTime();
  return isNaN(t) ? 0 : t;
}

function safeCell_(v) {
  if (typeof v !== "string") return v;
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function getSessionSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty("SESSION_SECRET");
  if (!secret) {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      secret = props.getProperty("SESSION_SECRET");
      if (!secret) {
        secret = Utilities.getUuid() + Utilities.getUuid();
        props.setProperty("SESSION_SECRET", secret);
      }
    } finally {
      lock.releaseLock();
    }
  }
  return secret;
}

function getPinPepper_() {
  const props = PropertiesService.getScriptProperties();
  let pepper = props.getProperty("PIN_PEPPER");
  if (!pepper) {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      pepper = props.getProperty("PIN_PEPPER");
      if (!pepper) {
        pepper = Utilities.getUuid() + Utilities.getUuid();
        props.setProperty("PIN_PEPPER", pepper);
      }
    } finally {
      lock.releaseLock();
    }
  }
  return pepper;
}

function initSecurity() {
  getSessionSecret_();
  getPinPepper_();
  return { success: true, message: "สร้างกุญแจความปลอดภัยเรียบร้อย (SESSION_SECRET, PIN_PEPPER)" };
}

function normIdForHash_(employeeId) {
  const s = cleanId(employeeId).toLowerCase();
  return /^\d+$/.test(s) ? (s.replace(/^0+/, "") || "0") : s;
}

function hashPin_(employeeId, pin) {
  const raw = getPinPepper_() + "|" + normIdForHash_(employeeId) + "|" + String(pin);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return "h:" + Utilities.base64EncodeWebSafe(digest);
}

function hashPinLegacy_(employeeId, pin) {
  const raw = getPinPepper_() + "|" + cleanId(employeeId).toLowerCase() + "|" + String(pin);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return "h:" + Utilities.base64EncodeWebSafe(digest);
}

function genId_(prefix) {
  const stamp = Utilities.formatDate(new Date(), TZ, "yyMMddHHmmss");
  const rand = Math.floor(Math.random() * 90000) + 10000; // 5 หลัก: ลดโอกาส ID ซ้ำเมื่อบันทึกพร้อมกันในวินาทีเดียวกัน
  return prefix + stamp + rand;
}

function sameEmpId_(a, b) {
  const x = cleanId(a).toLowerCase();
  const y = cleanId(b).toLowerCase();
  if (!x || !y) return false;
  if (x === y) return true;
  return /^\d+$/.test(x) && /^\d+$/.test(y) && x.replace(/^0+/, "") === y.replace(/^0+/, "");
}

function isHashedPin_(value) {
  return String(value || "").indexOf("h:") === 0;
}

function loginFailKey_(employeeId) {
  return "loginfail_" + normIdForHash_(employeeId).replace(/[^a-z0-9]/g, "").slice(0, 40);
}

function reserveLoginAttempt_(cache, failKey) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const count = Number(cache.get(failKey) || 0);
    if (count >= MAX_LOGIN_FAILS) return false;
    cache.put(failKey, String(count + 1), LOCKOUT_SECONDS);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function clearNewsCache_() {
  try { CacheService.getScriptCache().remove(NEWS_CACHE_KEY); } catch (e) {}
}

function clearVideosCache_() {
  try { CacheService.getScriptCache().remove(VIDEOS_CACHE_KEY); } catch (e) {}
}

function clearAppsCache_() {
  try { CacheService.getScriptCache().remove(APPS_CACHE_KEY); } catch (e) {}
}

function signSession_(employeeId) {
  const body = Utilities.base64EncodeWebSafe(employeeId + "|" + (Date.now() + SESSION_TTL_MS));
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, getSessionSecret_()));
  return body + "." + sig;
}

function verifySession_(token) {
  try {
    if (!token) return "";
    const parts = String(token).split(".");
    if (parts.length !== 2) return "";
    const expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], getSessionSecret_()));
    if (expected !== parts[1]) return "";
    const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    const idx = decoded.lastIndexOf("|");
    const exp = Number(decoded.slice(idx + 1));
    if (!exp || Date.now() > exp) return "";
    return decoded.slice(0, idx);
  } catch (e) {
    return "";
  }
}

function authError_(code, message) {
  return { success: false, code: code, message: message };
}

function userCacheKey_(employeeId) {
  return "uactive_" + normIdForHash_(employeeId).replace(/[^a-z0-9]/g, "").slice(0, 40);
}

function userDeptCacheKey_(employeeId) {
  return "udept_" + normIdForHash_(employeeId).replace(/[^a-z0-9]/g, "").slice(0, 40);
}

function clearUserActiveCache_(employeeId) {
  try {
    const cache = CacheService.getScriptCache();
    cache.remove(userCacheKey_(employeeId));
    cache.remove(userDeptCacheKey_(employeeId));
  } catch (e) {}
}

function isUserActive_(employeeId) {
  const key = userCacheKey_(employeeId);
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    const hit = cache.get(key);
    if (hit !== null) return hit === "1";
  } catch (e) {}

  let active = true;
  try {
    const sheet = getDB().getSheetByName("Users");
    if (sheet) {
      const data = sheet.getDataRange().getValues();
      if (data.length > 1) {
        const headers = data[0].map(normalizeHeader_);
        const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;
        const statusCol = headers.indexOf("status");
        const target = cleanId(employeeId);
        let found = false;
        for (let i = 1; i < data.length; i++) {
          const rowId = cleanId(data[i][empIdCol]);
          const match = rowId.toLowerCase() === target.toLowerCase() ||
            (/^\d+$/.test(rowId) && /^\d+$/.test(target) && rowId.replace(/^0+/, "") === target.replace(/^0+/, ""));
          if (match) {
            found = true;
            active = statusCol === -1 ? true : String(data[i][statusCol] || "Active").trim().toLowerCase() === "active";
            break;
          }
        }
        if (!found) active = false;
      }
    }
  } catch (e) {}

  try { if (cache) cache.put(key, active ? "1" : "0", 120); } catch (e) {}
  return active;
}

function requireSession_(token) {
  const id = verifySession_(token);
  if (!id) return { error: authError_("AUTH_REQUIRED", "เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่") };
  if (!isUserActive_(id)) return { error: authError_("AUTH_REQUIRED", "บัญชีนี้ถูกปิดใช้งานหรือไม่พบในระบบ กรุณาติดต่อผู้ดูแลระบบ") };
  return { employeeId: id };
}

function requireAdmin_(token) {
  const s = requireSession_(token);
  if (s.error) return s;
  if (!checkAdminStatus(s.employeeId).isAdmin) {
    return { error: authError_("FORBIDDEN", "สิทธิ์ไม่เพียงพอ: เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น") };
  }
  return { employeeId: s.employeeId };
}

const SHEET_HEADERS = {
  Users: ["EmployeeID", "Name", "Department", "Position", "Plant", "PIN", "Status", "TermsAcceptedAt"],
  Admin: ["EmployeeID", "Name", "Role", "Status"],
  LoginLog: ["DateTime", "EmployeeID", "Name", "IP", "Status"],
  LogAdmin: ["DateTime", "AdminID", "Action", "Detail"],
  News: ["ID", "Title", "Detail", "URL", "ImageUrl", "Category", "Status", "PublishDate", "TitleMy", "DetailMy"],
  Apps: ["ID", "AppName", "Description", "URL", "Icon", "Category", "Status", "Type", "AppNameMy", "DescriptionMy", "AllowedDepartments"],
  ContactRequest: ["ID", "EmployeeID", "Name", "Topic", "Detail", "CreatedDate", "Status"],
  Videos: ["ID", "Title", "URL", "Description", "Category", "Order", "Status", "TitleMy", "DescriptionMy", "CategoryMy"],
  PushSubscriptions: ["DateTime", "EmployeeID", "Name", "Subscription", "UserAgent", "Status"]
};

const HEADER_ALIASES = {
  // EmployeeID
  "employeeid": "employeeid",
  "empid": "employeeid",
  "empcode": "employeeid",
  "employeecode": "employeeid",
  "รหัสพนักงาน": "employeeid",
  "รหัส": "employeeid",

  // Name
  "name": "name",
  "fullname": "name",
  "ชื่อ": "name",
  "ชื่อนามสกุล": "name",
  "ชื่อพนักงาน": "name",

  // Department
  "department": "department",
  "dept": "department",
  "แผนก": "department",
  "ฝ่าย": "department",
  "หน่วยงาน": "department",

  // Position
  "position": "position",
  "pos": "position",
  "ตำแหน่ง": "position",

  // Plant / Company
  "plant": "plant",
  "company": "plant",
  "บริษัท": "plant",
  "โรงงาน": "plant",
  "สังกัด": "plant",
  "สาขา": "plant",

  // PIN / Password
  "pin": "pin",
  "pincode": "pin",
  "password": "pin",
  "passcode": "pin",
  "รหัสผ่าน": "pin",
  "รหัสpin": "pin",
  "รหัสเข้าระบบ": "pin",
  "รหัสเข้าใช้งาน": "pin",
  "รหัสผู้ใช้": "pin",
  "รหัสบัญชี": "pin",

  // Status
  "status": "status",
  "สถานะ": "status",
  "สถานะบัญชี": "status",
  "สถานะการใช้งาน": "status",

  // Title / AppName / Subject
  "title": "title",
  "หัวข้อ": "title",
  "ชื่อเรื่อง": "title",
  "หัวข้อข่าว": "title",
  "appname": "appname",
  "ชื่อแอป": "appname",

  // Detail / Description
  "detail": "detail",
  "description": "detail",
  "desc": "detail",
  "รายละเอียด": "detail",
  "เนื้อหา": "detail",
  "รายละเอียดข่าว": "detail",
  "คำอธิบาย": "detail",

  // Image / Icon
  "imageurl": "imageurl",
  "image": "imageurl",
  "img": "imageurl",
  "picture": "imageurl",
  "photo": "imageurl",
  "icon": "imageurl",
  "รูปภาพ": "imageurl",
  "รูปภาพข่าว": "imageurl",
  "ภาพ": "imageurl",
  "รูป": "imageurl",
  "ภาพข่าว": "imageurl",
  "ภาพประกอบ": "imageurl",
  "ไอคอน": "imageurl",

  // Category
  "category": "category",
  "cat": "category",
  "หมวดหมู่": "category",

  // PublishDate
  "publishdate": "publishdate",
  "วันที่เผยแพร่": "publishdate",
  "วันที่": "publishdate",
  "date": "publishdate",

  // URL / Link
  "url": "url",
  "ลิงก์": "url",
  "link": "url",

  // Type
  "type": "type",
  "ประเภท": "type",

  // Topic for ContactRequest
  "topic": "topic",
  "เรื่อง": "topic",
  "หัวข้อติดต่อ": "topic",

  // Bilingual Myanmar fields & Department Access
  "titlemy": "titlemy",
  "titlemm": "titlemy",
  "หัวข้อพม่า": "titlemy",
  "หัวข้อข่าวพม่า": "titlemy",

  "detailmy": "detailmy",
  "detailmm": "detailmy",
  "รายละเอียดพม่า": "detailmy",
  "เนื้อหาพม่า": "detailmy",

  "appnamemy": "appnamemy",
  "appnamemm": "appnamemy",
  "ชื่อแอปพม่า": "appnamemy",

  "descriptionmy": "descriptionmy",
  "descriptionmm": "descriptionmy",
  "คำอธิบายพม่า": "descriptionmy",

  "categorymy": "categorymy",
  "categorymm": "categorymy",
  "หมวดหมู่พม่า": "categorymy",

  "alloweddepartments": "alloweddepartments",
  "departments": "alloweddepartments",
  "deptaccess": "alloweddepartments",
  "แผนกที่อนุญาต": "alloweddepartments",
  "สิทธิ์แผนก": "alloweddepartments",

  // Terms & Onboarding Consent
  "termsacceptedat": "termsacceptedat",
  "consentat": "termsacceptedat",
  "acceptedat": "termsacceptedat",
  "ยินยอมเมื่อ": "termsacceptedat"
};

function normalizeHeader_(value) {
  const key = String(value === null || value === undefined ? "" : value)
    .replace(/\uFEFF/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_\-.]+/g, "");
  return HEADER_ALIASES[key] || key;
}

function cleanId(v) {
  return String(v !== undefined && v !== null ? v : "")
    .replace(/[\uFEFF\u00A0]/g, "")
    .trim()
    .replace(/^'+/, "")
    .replace(/\.0$/, "");
}

function findHeaderIndex_(headers, names) {
  const normalized = headers.map(normalizeHeader_);
  for (let i = 0; i < names.length; i++) {
    const idx = normalized.indexOf(normalizeHeader_(names[i]));
    if (idx !== -1) return idx;
  }
  return -1;
}

function findPinColumn_(headers) {
  return findHeaderIndex_(headers, ["PIN", "Password", "Passcode", "PIN Code", "รหัสผ่าน", "รหัส PIN"]);
}

function safeFallbackCol_(headers, foundIdx, defaultIdx, claimedIndices) {
  if (foundIdx !== -1) return foundIdx;
  if (defaultIdx < 0 || defaultIdx >= headers.length) return -1;
  if (claimedIndices && claimedIndices.indexOf(defaultIdx) !== -1) return -1;
  const h = String(headers[defaultIdx] || "").trim();
  if (h && HEADER_ALIASES[h] !== undefined) return -1;
  return defaultIdx;
}

function getHeaderValues_(sheet) {
  if (!sheet || sheet.getLastRow() === 0) return [];
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0];
}

function ensureSheetHeaders_(sheet, defaultHeaders) {
  if (sheet && sheet.getLastRow() === 0) {
    sheet.appendRow(defaultHeaders);
    formatHeaderRow(sheet);
    return true;
  }
  return false;
}

function ensureColumn_(sheet, names) {
  const headers = getHeaderValues_(sheet);
  const existing = findHeaderIndex_(headers, names);
  if (existing !== -1) return existing;
  if (sheet.getLastRow() === 0) return -1;

  const newIndex = Math.max(headers.length, sheet.getLastColumn());
  sheet.getRange(1, newIndex + 1)
    .setValue(names[0])
    .setBackground("#004A99")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold");
  return newIndex;
}

function migrateDatabaseSchema() {
  const ss = getDB();
  const messages = [];

  const users = ss.getSheetByName("Users");
  if (users) {
    if (ensureColumn_(users, ["TermsAcceptedAt"]) !== -1) {
      messages.push("Users.TermsAcceptedAt ready");
    }
  }

  const news = ss.getSheetByName("News");
  if (news) {
    if (ensureColumn_(news, ["PublishDate", "Publish Date", "Date"]) !== -1) {
      messages.push("News.PublishDate ready");
    }
    if (ensureColumn_(news, ["URL", "Link"]) !== -1) {
      messages.push("News.URL ready");
    }
    if (ensureColumn_(news, ["TitleMy"]) !== -1) {
      messages.push("News.TitleMy ready");
    }
    if (ensureColumn_(news, ["DetailMy"]) !== -1) {
      messages.push("News.DetailMy ready");
    }
  }

  const apps = ss.getSheetByName("Apps");
  if (apps) {
    if (ensureColumn_(apps, ["Type"]) !== -1) {
      messages.push("Apps.Type ready");
    }
    if (ensureColumn_(apps, ["AppNameMy"]) !== -1) {
      messages.push("Apps.AppNameMy ready");
    }
    if (ensureColumn_(apps, ["DescriptionMy"]) !== -1) {
      messages.push("Apps.DescriptionMy ready");
    }
    if (ensureColumn_(apps, ["AllowedDepartments"]) !== -1) {
      messages.push("Apps.AllowedDepartments ready");
    }
  }

  const videos = ss.getSheetByName("Videos");
  if (videos) {
    if (ensureColumn_(videos, ["TitleMy"]) !== -1) {
      messages.push("Videos.TitleMy ready");
    }
    if (ensureColumn_(videos, ["DescriptionMy"]) !== -1) {
      messages.push("Videos.DescriptionMy ready");
    }
    if (ensureColumn_(videos, ["CategoryMy"]) !== -1) {
      messages.push("Videos.CategoryMy ready");
    }
  }

  clearNewsCache_();
  clearVideosCache_();
  clearAppsCache_();

  return { success: true, message: "Schema migration complete: " + messages.join(", ") };
}

function ensureAllSheets() {
  const ss = getDB();
  const created = [];

  Object.keys(SHEET_HEADERS).forEach(name => {
    if (!ss.getSheetByName(name)) {
      const sheet = ss.insertSheet(name);
      sheet.appendRow(SHEET_HEADERS[name]);
      formatHeaderRow(sheet);
      created.push(name);
    }
  });

  migrateDatabaseSchema();

  return {
    success: true,
    message: created.length
      ? "สร้างชีตที่ยังไม่มีเรียบร้อย: " + created.join(", ")
      : "มีชีตครบทั้ง " + Object.keys(SHEET_HEADERS).length + " แผ่นอยู่แล้ว"
  };
}

function getSchemaInfo() {
  const ss = getDB();
  const names = Object.keys(SHEET_HEADERS);
  const headers = {};

  names.forEach(name => {
    const sheet = ss.getSheetByName(name);
    headers[name] = sheet ? getHeaderValues_(sheet).map(v => String(v || "").trim()) : null;
  });

  return { success: true, headers: headers };
}

const READ_ACTIONS = ["ping", "getNews", "getNewsById", "getApps", "getUsers", "getAdmins", "checkAdmin",
  "getContactRequests", "getLoginLogs", "getAdminLogs", "getDashboardStats", "getVideos", "getSchemaInfo", "getDepartments",
  "getPushConfig", "getArchiveStatus", "getTermsStatus"];

function handleRead_(action, params, token) {
  params = params || {};
  const wantsAll = String(params.all) === "true";
  if (wantsAll) params.all = "true";

  // ---- Authorization ----
  const ADMIN_ONLY = ["getUsers", "getAdmins", "checkAdmin", "getContactRequests", "getLoginLogs", "getAdminLogs",
    "getDashboardStats", "getSchemaInfo", "getDepartments", "getArchiveStatus"];
  const ALL_FLAG_ACTIONS = ["getNews", "getApps", "getVideos"];

  let sessionEmployeeId = "";
  if (ADMIN_ONLY.indexOf(action) !== -1 || (wantsAll && ALL_FLAG_ACTIONS.indexOf(action) !== -1)) {
    const auth = requireAdmin_(token);
    if (auth.error) return auth.error;
    sessionEmployeeId = auth.employeeId;
  } else if (action === "getApps" || action === "getTermsStatus") {
    const auth = requireSession_(token);
    if (auth.error) return auth.error;
    sessionEmployeeId = auth.employeeId;
  }

  switch (action) {
    case "ping":
      return { success: true, message: "Employee Portal API is live!", timestamp: new Date().toISOString() };
    case "getNews": return getNewsData(params);
    case "getNewsById": return getNewsByIdData(params.id);
    case "getApps": return getAppsData(params, sessionEmployeeId);
    case "getUsers": return getUsersData(params);
    case "getAdmins": return getAdminsData();
    case "checkAdmin": return checkAdminStatus(params.employeeId);
    case "getContactRequests": return getContactRequestsData(params);
    case "getLoginLogs": return getLoginLogsData(params);
    case "getAdminLogs": return getAdminLogsData(params);
    case "getDashboardStats": return getDashboardStatsData();
    case "getVideos": return getVideosData(params);
    case "getSchemaInfo": return getSchemaInfo();
    case "getDepartments": return getDepartmentsData();
    case "getPushConfig": return getPushConfigData();
    case "getArchiveStatus": return getArchiveStatusData();
    case "getTermsStatus": return getTermsStatusData(sessionEmployeeId);
    default: return { success: false, message: "Unknown GET action: " + action };
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    return createJsonResponse(handleRead_(params.action || "", params, params.token || ""));
  } catch (error) {
    return createJsonResponse({ success: false, message: error.toString() });
  }
}

function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      try {
        payload = JSON.parse(e.postData.contents);
      } catch (err) {
        payload = e.parameter || {};
      }
    } else if (e && e.parameter) {
      payload = e.parameter;
    }
    if (!payload || typeof payload !== "object") payload = {};
    delete payload._sessionId;

    const action = (e && e.parameter && e.parameter.action) || payload.action || "";
    const token = payload.token || (e && e.parameter && e.parameter.token) || "";
    delete payload.token;

    if (READ_ACTIONS.indexOf(action) !== -1) {
      return createJsonResponse(handleRead_(action, payload, token));
    }

    const PUBLIC_ACTIONS = ["login", "submitContact", "savePushToken"];
    const USER_ACTIONS = ["acceptTerms"];
    if (PUBLIC_ACTIONS.indexOf(action) !== -1) {
      const sid = verifySession_(token);
      if (sid) payload._sessionId = sid;
      delete payload.adminId;
    } else if (USER_ACTIONS.indexOf(action) !== -1) {
      const auth = requireSession_(token);
      if (auth.error) return createJsonResponse(auth.error);
      payload._sessionId = auth.employeeId;
      delete payload.adminId;
    } else {
      const auth = requireAdmin_(token);
      if (auth.error) return createJsonResponse(auth.error);
      payload.adminId = auth.employeeId;
    }

    let lock = null;
    if (["login", "submitContact", "savePushToken", "uploadNewsImage"].indexOf(action) === -1) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }

    let result;
    try {
      result = dispatchPost_(action, payload);
    } finally {
      if (lock) lock.releaseLock();
    }

    return createJsonResponse(result);
  } catch (error) {
    return createJsonResponse({ success: false, message: error.toString() });
  }
}

function dispatchPost_(action, payload) {
  switch (action) {
    case "login": return handleLogin(payload);
    case "submitContact": return handleContactSubmit(payload);
    case "savePushToken": return handleSavePushToken(payload);
    case "acceptTerms": return handleAcceptTerms(payload);
    case "addNews": return handleAddNews(payload);
    case "updateNews": return handleUpdateNews(payload);
    case "deleteNews": return handleDeleteNews(payload);
    case "toggleNewsStatus": return handleToggleStatus("News", payload.id, payload.status, payload.adminId);
    case "addApp": return handleAddApp(payload);
    case "updateApp": return handleUpdateApp(payload);
    case "deleteApp": return handleDeleteApp(payload);
    case "toggleAppStatus": return handleToggleStatus("Apps", payload.id, payload.status, payload.adminId);
    case "saveAppPermissions": return handleSaveAppPermissions(payload);
    case "addUser": return handleAddUser(payload);
    case "updateUser": return handleUpdateUser(payload);
    case "changePin": return handleChangePin(payload);
    case "toggleUserStatus": return handleToggleUserStatus(payload);
    case "unlockUser": return handleUnlockUser(payload);
    case "updateContactStatus": return handleUpdateContactStatus(payload);
    case "updateVideos": return handleUpdateVideos(payload);
    case "uploadNewsImage": return handleUploadNewsImage(payload);
    case "savePushConfig": return handleSavePushConfig(payload);
    case "testPushNotification": return handleTestPushNotification(payload);
    case "archiveLogsNow": return handleArchiveLogsNow(payload);
    case "toggleArchiveTrigger": return handleToggleArchiveTrigger(payload);
    case "ensureSheets": return ensureAllSheets();
    case "setupDatabase":
      if (PropertiesService.getScriptProperties().getProperty("ALLOW_SEED") !== "true") {
        return { success: false, message: "ปิดการสร้างข้อมูลเริ่มต้นไว้เพื่อความปลอดภัย (ต้องตั้ง Script Property ALLOW_SEED = true ก่อน)" };
      }
      return setupInitialDatabase();
    case "migrateSchema": return migrateDatabaseSchema();
    default: return { success: false, message: "Unknown POST action: " + action };
  }
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function handleLogin(payload) {
  const employeeId = cleanId(payload.employeeId);
  const pin = cleanId(payload.pin);
  const clientIp = String(payload.ip || "Client Browser").slice(0, 64);

  if (!employeeId || !pin) {
    return { success: false, message: "กรุณากรอก Employee ID และ PIN ให้ครบถ้วน" };
  }

  const cache = CacheService.getScriptCache();
  const failKey = loginFailKey_(employeeId);
  let allowed = false;
  try {
    allowed = reserveLoginAttempt_(cache, failKey);
  } catch (e) {
    return { success: false, message: "ระบบกำลังประมวลผลหลายรายการ กรุณาลองใหม่อีกครั้ง" };
  }
  if (!allowed) {
    recordLoginLog(employeeId, "Unknown", clientIp, "Failed (Locked)");
    try {
      const noteKey = "lockednote_" + failKey;
      if (!cache.get(noteKey)) {
        cache.put(noteKey, "1", LOCKOUT_SECONDS);
        recordAdminLog("SYSTEM", "Lock User (auto)", "Too many failed PIN attempts for Employee: " + employeeId + " (locked " + (LOCKOUT_SECONDS / 60) + " min)");
      }
    } catch (e) {}
    return { success: false, message: "ใส่ PIN ผิดหลายครั้งเกินกำหนด กรุณารอ 15 นาทีแล้วลองใหม่" };
  }

  const ss = getDB();
  const usersSheet = ss.getSheetByName("Users");
  if (!usersSheet) {
    return { success: false, message: "Database error: Users sheet not found" };
  }

  const usersData = usersSheet.getDataRange().getValues();
  if (usersData.length <= 1) {
    return { success: false, message: "ไม่พบข้อมูลผู้ใช้ในระบบ" };
  }

  const headers = usersData[0].map(normalizeHeader_);
  const pinCol = findPinColumn_(headers);
  const rawEmpIdCol = headers.indexOf("employeeid");
  const rawNameCol = headers.indexOf("name");
  const rawDeptCol = headers.indexOf("department");
  const rawPosCol = headers.indexOf("position");
  const rawPlantCol = headers.indexOf("plant");
  const rawStatusCol = headers.indexOf("status");
  const termsCol = headers.indexOf("termsacceptedat");
  const claimed = [pinCol, rawEmpIdCol, rawNameCol, rawDeptCol, rawPosCol, rawPlantCol, rawStatusCol, termsCol].filter(c => c !== -1);

  const empIdCol = safeFallbackCol_(headers, rawEmpIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const deptCol = safeFallbackCol_(headers, rawDeptCol, 2, claimed);
  const posCol = safeFallbackCol_(headers, rawPosCol, 3, claimed);
  const plantCol = safeFallbackCol_(headers, rawPlantCol, 4, claimed);
  const statusCol = rawStatusCol;

  if (pinCol === -1) {
    return {
      success: false,
      message: "ตั้งค่า Sheet Users ไม่ถูกต้อง: ไม่พบคอลัมน์ PIN (header ต้องชื่อ PIN หรือ Password)"
    };
  }

  let matchedUser = null;
  let employeeFound = false;
  let employeeName = "Unknown";

  for (let i = 1; i < usersData.length; i++) {
    const row = usersData[i];
    const rowEmpId = cleanId(row[empIdCol]);
    const rowPin = cleanId(row[pinCol]);

    const empMatches = (rowEmpId.toLowerCase() === employeeId.toLowerCase()) ||
      (/^\d+$/.test(rowEmpId) && /^\d+$/.test(employeeId) && rowEmpId.replace(/^0+/, "") === employeeId.replace(/^0+/, ""));

    if (!empMatches) continue;

    employeeFound = true;
    if (employeeName === "Unknown") employeeName = (nameCol !== -1 ? row[nameCol] : "") || "Unknown";

    let pinMatches = false;
    let needsHashUpgrade = false;
    if (rowPin !== "") {
      if (isHashedPin_(rowPin)) {
        const newHash = hashPin_(rowEmpId, pin);
        pinMatches = (rowPin === newHash) || (rowPin === hashPinLegacy_(rowEmpId, pin));
        needsHashUpgrade = pinMatches && rowPin !== newHash;
      } else {
        // PIN แบบเก่า (ข้อความธรรมดา) ยังใช้ได้ แล้วจะถูกอัปเกรดเป็น hash อัตโนมัติ
        pinMatches = (rowPin === pin) ||
          (rowPin.length < 4 && rowPin.padStart(4, "0") === pin) ||
          (pin.length < 4 && pin.padStart(4, "0") === rowPin);
        needsHashUpgrade = pinMatches;
      }
    }

    if (pinMatches) {
      const acceptedVal = termsCol !== -1 ? String(formatDateString(row[termsCol]) || "").trim() : "";
      matchedUser = {
        employeeId: rowEmpId,
        name: nameCol !== -1 ? (row[nameCol] || "") : "",
        department: deptCol !== -1 ? (row[deptCol] || "") : "",
        position: posCol !== -1 ? (row[posCol] || "") : "",
        plant: plantCol !== -1 ? (row[plantCol] || "") : "",
        status: statusCol !== -1 ? String(row[statusCol] || "Active").trim() : "Active",
        termsAccepted: Boolean(acceptedVal),
        termsAcceptedAt: acceptedVal
      };
      if (needsHashUpgrade) {
        try {
          const upgradeLock = LockService.getScriptLock();
          upgradeLock.waitLock(5000);
          try {
            const currentCellId = cleanId(usersSheet.getRange(i + 1, empIdCol + 1).getValue());
            if (sameEmpId_(currentCellId, rowEmpId)) {
              usersSheet.getRange(i + 1, pinCol + 1).setNumberFormat("@").setValue(hashPin_(rowEmpId, pin));
            }
          } finally {
            upgradeLock.releaseLock();
          }
        } catch (e) {}
      }
      break;
    }
  }

  if (!matchedUser) {
    recordLoginLog(employeeId, employeeFound ? employeeName : "Unknown", clientIp,
      employeeFound ? "Failed (Invalid PIN)" : "Failed (User Not Found)");
    return { success: false, message: "รหัสพนักงานหรือ PIN ไม่ถูกต้อง" };
  }

  if (matchedUser.status.toLowerCase() !== "active") {
    recordLoginLog(matchedUser.employeeId, matchedUser.name, clientIp, "Failed (Account Inactive)");
    return { success: false, message: "บัญชีนี้ถูกปิดใช้งาน กรุณาติดต่อผู้ดูแลระบบ" };
  }

  const adminCheck = checkAdminStatus(matchedUser.employeeId);
  const isAdmin = adminCheck.isAdmin;
  const role = isAdmin ? (adminCheck.role || "Admin") : "Employee";

  cache.remove(failKey);
  recordLoginLog(matchedUser.employeeId, matchedUser.name, clientIp, "Success");

  return {
    success: true,
    message: "เข้าสู่ระบบสำเร็จ",
    user: {
      employeeId: matchedUser.employeeId,
      name: matchedUser.name,
      department: matchedUser.department,
      position: matchedUser.position,
      plant: matchedUser.plant,
      role: role,
      isAdmin: isAdmin,
      termsAccepted: Boolean(matchedUser.termsAccepted),
      termsAcceptedAt: matchedUser.termsAcceptedAt || "",
      token: signSession_(matchedUser.employeeId)
    }
  };
}

function getTermsStatusData(employeeId) {
  const targetId = cleanId(employeeId);
  if (!targetId) return { success: false, code: "AUTH_REQUIRED", message: "กรุณาเข้าสู่ระบบ" };

  const sheet = getDB().getSheetByName("Users");
  if (!sheet || sheet.getLastRow() <= 1) {
    return { success: true, termsAccepted: false, termsAcceptedAt: "" };
  }

  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(normalizeHeader_);
  const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;
  const termsCol = headers.indexOf("termsacceptedat");
  if (termsCol === -1) {
    return { success: true, termsAccepted: false, termsAcceptedAt: "" };
  }

  for (let i = 1; i < data.length; i++) {
    const rowId = cleanId(data[i][empIdCol]);
    if (sameEmpId_(rowId, targetId)) {
      const acceptedAt = String(formatDateString(data[i][termsCol]) || "").trim();
      return {
        success: true,
        termsAccepted: Boolean(acceptedAt),
        termsAcceptedAt: acceptedAt
      };
    }
  }
  return { success: true, termsAccepted: false, termsAcceptedAt: "" };
}

function handleAcceptTerms(payload) {
  const employeeId = cleanId(payload._sessionId || "");
  if (!employeeId || !isUserActive_(employeeId)) {
    return authError_("AUTH_REQUIRED", "กรุณาเข้าสู่ระบบก่อนดำเนินการ");
  }

  const ss = getDB();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return { success: false, message: "Users sheet not found" };

  ensureSheetHeaders_(sheet, SHEET_HEADERS.Users);
  const termsCol = ensureColumn_(sheet, ["TermsAcceptedAt"]);
  if (termsCol === -1) return { success: false, message: "ไม่สามารถสร้างคอลัมน์ TermsAcceptedAt ได้" };

  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(normalizeHeader_);
  const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;

  for (let i = 1; i < data.length; i++) {
    const rowId = cleanId(data[i][empIdCol]);
    if (sameEmpId_(rowId, employeeId)) {
      const existing = String(formatDateString(data[i][termsCol]) || "").trim();
      if (existing) {
        return {
          success: true,
          termsAccepted: true,
          termsAcceptedAt: existing,
          message: "ยินยอมการใช้งานเรียบร้อยแล้ว"
        };
      }
      const ts = nowString_();
      sheet.getRange(i + 1, termsCol + 1).setNumberFormat("@").setValue(ts);
      return {
        success: true,
        termsAccepted: true,
        termsAcceptedAt: ts,
        message: "บันทึกการรับทราบและยินยอมเรียบร้อยแล้ว"
      };
    }
  }

  return { success: false, message: "ไม่พบข้อมูลผู้ใช้งานในระบบ" };
}

function checkAdminStatus(employeeId) {
  if (!employeeId) return { isAdmin: false, role: "Employee" };
  const targetId = cleanId(employeeId);
  const ss = getDB();
  const adminSheet = ss.getSheetByName("Admin");
  if (!adminSheet) return { isAdmin: false, role: "Employee" };

  const adminData = adminSheet.getDataRange().getValues();
  if (adminData.length <= 1) return { isAdmin: false, role: "Employee" };

  const headers = adminData[0].map(normalizeHeader_);
  const rawEmpIdCol = headers.indexOf("employeeid");
  const rawRoleCol = headers.indexOf("role");
  const rawStatusCol = headers.indexOf("status");
  const claimed = [rawEmpIdCol, rawRoleCol, rawStatusCol].filter(c => c !== -1);
  const empIdCol = safeFallbackCol_(headers, rawEmpIdCol, 0, claimed);
  const roleCol = safeFallbackCol_(headers, rawRoleCol, 2, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 3, claimed);

  for (let i = 1; i < adminData.length; i++) {
    const row = adminData[i];
    const rowEmpId = empIdCol !== -1 ? cleanId(row[empIdCol]) : "";
    const role = roleCol !== -1 ? (row[roleCol] || "Admin") : "Admin";
    const status = statusCol !== -1 ? String(row[statusCol] || "active").trim().toLowerCase() : "active";

    const idMatches = (rowEmpId.toLowerCase() === targetId.toLowerCase()) ||
      (/^\d+$/.test(rowEmpId) && /^\d+$/.test(targetId) && rowEmpId.replace(/^0+/, "") === targetId.replace(/^0+/, ""));

    if (idMatches && status === "active") {
      return { isAdmin: true, role: role };
    }
  }
  return { isAdmin: false, role: "Employee" };
}

function recordLoginLog(employeeId, name, ip, status) {
  try {
    const sheet = getDB().getSheetByName("LoginLog");
    if (!sheet) return;
    sheet.appendRow([nowString_(), employeeId, name, ip, status].map(safeCell_));
  } catch (e) {
    Logger.log("Error logging login: " + e.toString());
  }
}

function recordAdminLog(adminId, action, detail) {
  try {
    const sheet = getDB().getSheetByName("LogAdmin");
    if (!sheet) return;
    sheet.appendRow([nowString_(), adminId || "System", action, detail].map(safeCell_));
  } catch (e) {
    Logger.log("Error logging admin action: " + e.toString());
  }
}

function getNewsData(params) {
  const wantsActiveOnly = !(params && params.all === "true");
  if (wantsActiveOnly) {
    try {
      const hit = CacheService.getScriptCache().get(NEWS_CACHE_KEY);
      if (hit) return JSON.parse(hit);
    } catch (e) {}
  }
  const result = getNewsDataUncached_(params);
  if (wantsActiveOnly && result && result.success) {
    try { CacheService.getScriptCache().put(NEWS_CACHE_KEY, JSON.stringify(result), NEWS_CACHE_SEC); } catch (e) {} 
  }
  return result;
}

function getNewsDataUncached_(params) {
  const ss = getDB();
  const sheet = ss.getSheetByName("News");
  if (!sheet) return { success: true, data: [] };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, data: [] };

  const headers = data[0].map(normalizeHeader_);
  const idCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const titleCol = findHeaderIndex_(headers, ["title", "appname", "name", "หัวข้อข่าว", "หัวข้อ", "ชื่อเรื่อง", "ชื่อแอป"]);
  const detailCol = findHeaderIndex_(headers, ["detail", "description", "รายละเอียด", "เนื้อหา", "รายละเอียดข่าว", "คำอธิบาย"]);
  const urlCol = findHeaderIndex_(headers, ["url", "link", "ลิงก์"]);
  const imgCol = findHeaderIndex_(headers, ["imageurl", "icon", "image", "img", "picture", "photo", "รูปภาพ", "รูปภาพข่าว", "ภาพ"]);
  const catCol = findHeaderIndex_(headers, ["category", "cat", "หมวดหมู่", "ประเภทข่าว"]);
  const statusCol = findHeaderIndex_(headers, ["status", "สถานะ", "สถานะการใช้งาน"]);
  const dateCol = findHeaderIndex_(headers, ["publishdate", "date", "วันที่เผยแพร่", "วันที่", "createddate"]);
  const titleMyCol = findHeaderIndex_(headers, ["titlemy", "titlemm", "หัวข้อพม่า", "หัวข้อข่าวพม่า"]);
  const detailMyCol = findHeaderIndex_(headers, ["detailmy", "detailmm", "รายละเอียดพม่า", "เนื้อหาพม่า"]);

  const claimed = [idCol, titleCol, detailCol, urlCol, imgCol, catCol, statusCol, dateCol, titleMyCol, detailMyCol].filter(c => c !== -1);
  const resolvedIdCol = safeFallbackCol_(headers, idCol, 0, claimed);
  const resolvedTitleCol = safeFallbackCol_(headers, titleCol, 1, claimed);
  const resolvedDetailCol = safeFallbackCol_(headers, detailCol, 2, claimed);
  const resolvedUrlCol = safeFallbackCol_(headers, urlCol, 3, claimed);
  const resolvedImgCol = safeFallbackCol_(headers, imgCol, 4, claimed);
  const resolvedCatCol = safeFallbackCol_(headers, catCol, 5, claimed);
  const resolvedStatusCol = safeFallbackCol_(headers, statusCol, 6, claimed);
  const resolvedDateCol = safeFallbackCol_(headers, dateCol, 7, claimed);

  const list = [];
  const onlyActive = params && params.all === "true" ? false : true;

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const id = resolvedIdCol !== -1 ? String(row[resolvedIdCol] || "").trim() : "";
    const title = resolvedTitleCol !== -1 ? String(row[resolvedTitleCol] || "").trim() : "";
    if (!id && !title) continue;

    const status = resolvedStatusCol !== -1 ? String(row[resolvedStatusCol] || "Active").trim() : "Active";

    if (onlyActive && status.toLowerCase() !== "active") {
      continue;
    }

    list.push({
      id: id,
      title: title,
      titleMy: titleMyCol !== -1 ? String(row[titleMyCol] || "") : "",
      detail: resolvedDetailCol !== -1 ? String(row[resolvedDetailCol] || "") : "",
      detailMy: detailMyCol !== -1 ? String(row[detailMyCol] || "") : "",
      imageUrl: resolvedImgCol !== -1 ? String(row[resolvedImgCol] || "") : "",
      category: resolvedCatCol !== -1 ? String(row[resolvedCatCol] || "General") : "General",
      publishDate: resolvedDateCol !== -1 ? formatDateString(row[resolvedDateCol]) : "",
      status: status || "Active",
      url: resolvedUrlCol !== -1 ? String(row[resolvedUrlCol] || "") : ""
    });
  }

  list.sort((a, b) => (dateValue_(b.publishDate) - dateValue_(a.publishDate)) || (String(b.id).localeCompare(String(a.id))));

  return { success: true, data: list };
}

function getNewsByIdData(id) {
  const targetId = String(id == null ? "" : id).trim();
  if (!targetId) return { success: false, message: "News not found" };

  const ss = getDB();
  const sheet = ss.getSheetByName("News");
  if (!sheet) return { success: false, message: "News sheet not found" };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "News not found" };

  const headers = data[0].map(normalizeHeader_);
  const idCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const titleCol = findHeaderIndex_(headers, ["title", "appname", "name", "หัวข้อข่าว", "หัวข้อ", "ชื่อเรื่อง", "ชื่อแอป"]);
  const detailCol = findHeaderIndex_(headers, ["detail", "description", "รายละเอียด", "เนื้อหา", "รายละเอียดข่าว", "คำอธิบาย"]);
  const urlCol = findHeaderIndex_(headers, ["url", "link", "ลิงก์"]);
  const imgCol = findHeaderIndex_(headers, ["imageurl", "icon", "image", "img", "picture", "photo", "รูปภาพ", "รูปภาพข่าว", "ภาพ"]);
  const catCol = findHeaderIndex_(headers, ["category", "cat", "หมวดหมู่", "ประเภทข่าว"]);
  const statusCol = findHeaderIndex_(headers, ["status", "สถานะ", "สถานะการใช้งาน"]);
  const dateCol = findHeaderIndex_(headers, ["publishdate", "date", "วันที่เผยแพร่", "วันที่", "createddate"]);
  const titleMyCol = findHeaderIndex_(headers, ["titlemy", "titlemm", "หัวข้อพม่า", "หัวข้อข่าวพม่า"]);
  const detailMyCol = findHeaderIndex_(headers, ["detailmy", "detailmm", "รายละเอียดพม่า", "เนื้อหาพม่า"]);

  const claimedById = [idCol, titleCol, detailCol, urlCol, imgCol, catCol, statusCol, dateCol, titleMyCol, detailMyCol].filter(c => c !== -1);
  const resolvedIdCol = safeFallbackCol_(headers, idCol, 0, claimedById);
  const resolvedTitleCol = safeFallbackCol_(headers, titleCol, 1, claimedById);
  const resolvedDetailCol = safeFallbackCol_(headers, detailCol, 2, claimedById);
  const resolvedUrlCol = safeFallbackCol_(headers, urlCol, 3, claimedById);
  const resolvedImgCol = safeFallbackCol_(headers, imgCol, 4, claimedById);
  const resolvedCatCol = safeFallbackCol_(headers, catCol, 5, claimedById);
  const resolvedStatusCol = safeFallbackCol_(headers, statusCol, 6, claimedById);
  const resolvedDateCol = safeFallbackCol_(headers, dateCol, 7, claimedById);

  if (resolvedIdCol === -1) return { success: false, message: "News not found" };

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (String(row[resolvedIdCol]).trim() === targetId) {
      const status = resolvedStatusCol !== -1 ? String(row[resolvedStatusCol] || "Active").trim() : "Active";
      if (status.toLowerCase() !== "active") {
        return { success: false, message: "News not found" };
      }
      return {
        success: true,
        data: {
          id: String(row[resolvedIdCol] || "").trim(),
          title: resolvedTitleCol !== -1 ? String(row[resolvedTitleCol] || "") : "",
          titleMy: titleMyCol !== -1 ? String(row[titleMyCol] || "") : "",
          detail: resolvedDetailCol !== -1 ? String(row[resolvedDetailCol] || "") : "",
          detailMy: detailMyCol !== -1 ? String(row[detailMyCol] || "") : "",
          imageUrl: resolvedImgCol !== -1 ? String(row[resolvedImgCol] || "") : "",
          category: resolvedCatCol !== -1 ? String(row[resolvedCatCol] || "General") : "General",
          publishDate: resolvedDateCol !== -1 ? formatDateString(row[resolvedDateCol]) : "",
          status: status || "Active",
          url: resolvedUrlCol !== -1 ? String(row[resolvedUrlCol] || "") : ""
        }
      };
    }
  }
  return { success: false, message: "News not found" };
}

function defaultVideosList_() {
  return DEFAULT_VIDEOS.map(v => ({
    id: v[0], title: v[1], url: v[2], description: v[3], category: v[4], order: v[5], status: v[6]
  }));
}

function getVideosData(params) {
  const wantsActiveOnly = !(params && params.all === "true");
  if (wantsActiveOnly) {
    try {
      const hit = CacheService.getScriptCache().get(VIDEOS_CACHE_KEY);
      if (hit) return JSON.parse(hit);
    } catch (e) {}
  }
  const result = getVideosDataUncached_(params);
  if (wantsActiveOnly && result && result.success) {
    try { CacheService.getScriptCache().put(VIDEOS_CACHE_KEY, JSON.stringify(result), VIDEOS_CACHE_SEC); } catch (e) {}
  }
  return result;
}

function getVideosDataUncached_(params) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Videos");
  if (!sheet) return { success: true, data: defaultVideosList_() };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, data: [] };

  const headers = data[0].map(normalizeHeader_);
  const foundIdCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const idCol = foundIdCol !== -1 ? foundIdCol : 0;
  const titleCol = headers.indexOf("title") !== -1 ? headers.indexOf("title") : 1;
  const urlCol = headers.indexOf("url") !== -1 ? headers.indexOf("url") : 2;
  const descCol = headers.indexOf("description") !== -1 ? headers.indexOf("description") : (headers.indexOf("detail") !== -1 ? headers.indexOf("detail") : 3);
  const catCol = headers.indexOf("category") !== -1 ? headers.indexOf("category") : 4;
  const orderCol = headers.indexOf("order") !== -1 ? headers.indexOf("order") : 5;
  const statusCol = headers.indexOf("status") !== -1 ? headers.indexOf("status") : 6;
  const titleMyCol = headers.indexOf("titlemy");
  const descMyCol = headers.indexOf("descriptionmy");
  const catMyCol = headers.indexOf("categorymy");

  const onlyActive = params && params.all === "true" ? false : true;

  const list = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const id = String(row[idCol] || "").trim();
    const url = String(row[urlCol] || "").trim();
    if (!id && !url) continue;

    const status = statusCol !== -1 ? String(row[statusCol] || "Active").trim() : "Active";
    if (onlyActive && status.toLowerCase() !== "active") continue;

    list.push({
      id: id || "yt-" + i,
      title: String(row[titleCol] || "คลิปวิดีโอประชาสัมพันธ์"),
      titleMy: titleMyCol !== -1 ? String(row[titleMyCol] || "") : "",
      url: url,
      description: String(row[descCol] || ""),
      descriptionMy: descMyCol !== -1 ? String(row[descMyCol] || "") : "",
      category: String(row[catCol] || "วิดีโอประชาสัมพันธ์"),
      categoryMy: catMyCol !== -1 ? String(row[catMyCol] || "") : "",
      order: orderCol !== -1 ? Number(row[orderCol]) || i : i,
      status: status
    });
  }

  list.sort((a, b) => a.order - b.order);
  return { success: true, data: list };
}

function handleUpdateVideos(payload) {
  const adminId = payload.adminId || "";
  const adminCheck = checkAdminStatus(adminId);
  if (!adminCheck.isAdmin) {
    return { success: false, message: "สิทธิ์ไม่เพียงพอ: เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขวิดีโอได้" };
  }

  const ss = getDB();
  let sheet = ss.getSheetByName("Videos");
  if (!sheet) {
    sheet = ss.insertSheet("Videos");
    sheet.appendRow(SHEET_HEADERS.Videos);
    formatHeaderRow(sheet);
  }

  if (!Array.isArray(payload.videos)) {
    return { success: false, message: "Invalid videos payload" };
  }
  const videos = payload.videos.slice(0, 3);
  for (let i = 0; i < videos.length; i++) {
    if (!/^https?:\/\/((www|m|music)\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(String((videos[i] && videos[i].url) || "").trim())) {
      return { success: false, message: "ลิงก์ YouTube ช่องที่ " + (i + 1) + " ไม่ถูกต้อง" };
    }
  }

  ensureSheetHeaders_(sheet, SHEET_HEADERS.Videos);
  ensureColumn_(sheet, ["TitleMy"]);
  ensureColumn_(sheet, ["DescriptionMy"]);
  ensureColumn_(sheet, ["CategoryMy"]);

  const headers = getHeaderValues_(sheet).map(normalizeHeader_);
  const rows = videos.map((v, idx) => {
    const row = new Array(headers.length).fill("");
    headers.forEach((h, colIdx) => {
      if (h === "id") row[colIdx] = v.id || ("yt-" + (idx + 1));
      else if (h === "title") row[colIdx] = v.title || "";
      else if (h === "url") row[colIdx] = v.url || "";
      else if (h === "description" || h === "detail") row[colIdx] = v.description || "";
      else if (h === "category") row[colIdx] = v.category || "วิดีโอประชาสัมพันธ์";
      else if (h === "order") row[colIdx] = idx + 1;
      else if (h === "status") row[colIdx] = v.status || "Active";
      else if (h === "titlemy") row[colIdx] = v.titleMy || "";
      else if (h === "descriptionmy") row[colIdx] = v.descriptionMy || "";
      else if (h === "categorymy") row[colIdx] = v.categoryMy || "";
    });
    return row;
  });

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    if (lastRow > 1 + rows.length) {
      sheet.deleteRows(2 + rows.length, lastRow - (1 + rows.length));
    }
  }

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows.map(r => r.map(safeCell_)));
  }

  recordAdminLog(adminId, "Update Videos", "Updated YouTube showcase videos (3 slots)");
  clearVideosCache_();
  return { success: true, message: "บันทึกลิงก์วิดีโอ YouTube สำเร็จ" };
}

const NEWS_IMAGE_FOLDER_NAME = "Employee Portal - News Images";

function getOrCreateNewsFolder_() {
  const ss = getDB();
  let folder = null;
  try {
    const file = DriveApp.getFileById(ss.getId());
    const parents = file.getParents();
    if (parents.hasNext()) {
      const parentFolder = parents.next();
      const subFolders = parentFolder.getFoldersByName(NEWS_IMAGE_FOLDER_NAME);
      if (subFolders.hasNext()) {
        folder = subFolders.next();
      } else {
        folder = parentFolder.createFolder(NEWS_IMAGE_FOLDER_NAME);
      }
    }
  } catch (e) {
    console.warn("Could not check parent folder:", e);
  }
  if (!folder) {
    const folders = DriveApp.getFoldersByName(NEWS_IMAGE_FOLDER_NAME);
    if (folders.hasNext()) {
      folder = folders.next();
    } else {
      folder = DriveApp.createFolder(NEWS_IMAGE_FOLDER_NAME);
    }
  }

  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}

  return folder;
}

function handleUploadNewsImage(payload) {
  const adminId = payload.adminId || "";
  const adminCheck = checkAdminStatus(adminId);
  if (!adminCheck.isAdmin) {
    return { success: false, message: "สิทธิ์ไม่เพียงพอ: เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถอัปโหลดรูปภาพได้" };
  }

  const fileData = payload.fileData || "";
  if (!fileData) {
    return { success: false, message: "ไม่พบข้อมูลไฟล์รูปภาพ" };
  }

  const originalName = String(payload.fileName || ("news_" + new Date().getTime() + ".jpg")).replace(/[\\\/:*?"<>|]/g, "_").slice(0, 100);
  let mimeType = payload.mimeType || "image/jpeg";
  let base64Content = fileData;

  const match = fileData.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    mimeType = match[1];
    base64Content = match[2];
  }

  if (["image/jpeg", "image/png", "image/webp", "image/gif"].indexOf(mimeType) === -1) {
    return { success: false, message: "รองรับเฉพาะไฟล์ภาพ JPG, PNG, WEBP, GIF" };
  }
  if (base64Content.length > 7 * 1024 * 1024) {
    return { success: false, message: "ไฟล์รูปภาพมีขนาดใหญ่เกินไป (สูงสุดประมาณ 5 MB)" };
  }

  try {
    base64Content = String(base64Content).replace(/\s/g, "");
    const bytes = Utilities.base64Decode(base64Content);
    const blob = Utilities.newBlob(bytes, mimeType, originalName);

    const folder = getOrCreateNewsFolder_();
    const file = folder.createFile(blob);

    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (e) {}

    const fileId = file.getId();
    const directUrl = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`;

    recordAdminLog(adminId, "Upload News Image", `Uploaded image "${originalName}" to Google Drive folder "${NEWS_IMAGE_FOLDER_NAME}" (ID: ${fileId})`);

    return {
      success: true,
      message: "อัปโหลดรูปภาพไปยัง Google Drive สำเร็จ",
      fileId: fileId,
      imageUrl: directUrl,
      fileName: originalName
    };
  } catch (err) {
    return {
      success: false,
      message: "เกิดข้อผิดพลาดในการบันทึกรูปภาพลง Google Drive: " + err.toString()
    };
  }
}

function handleAddNews(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("News");
  if (!sheet) return { success: false, message: "News sheet not found" };

  // If a file is uploaded as base64, save to Google Drive first
  let imageUrl = payload.imageUrl || "";
  if (payload.fileData) {
    const uploadRes = handleUploadNewsImage(payload);
    if (!uploadRes || !uploadRes.success) {
      return uploadRes || { success: false, message: "อัปโหลดรูปภาพไม่สำเร็จ" };
    }
    if (uploadRes.imageUrl) {
      imageUrl = uploadRes.imageUrl;
    }
  }

  ensureSheetHeaders_(sheet, SHEET_HEADERS.News);
  ensureColumn_(sheet, ["PublishDate", "Publish Date", "Date"]);
  ensureColumn_(sheet, ["URL"]);
  ensureColumn_(sheet, ["TitleMy"]);
  ensureColumn_(sheet, ["DetailMy"]);

  const id = genId_("N");
  const title = payload.title || "";
  const titleMy = payload.titleMy || "";
  const detail = payload.detail || "";
  const detailMy = payload.detailMy || "";
  const category = payload.category || "General";
  const publishDate = payload.publishDate || Utilities.formatDate(new Date(), getSheetTz_(), "yyyy-MM-dd");
  const status = payload.status || "Active";
  const url = payload.url || "";

  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(normalizeHeader_);
  const newRow = new Array(headers.length).fill("");
  headers.forEach((h, idx) => {
    if (h === "id") newRow[idx] = id;
    else if (h === "title" || h === "appname") newRow[idx] = title;
    else if (h === "titlemy") newRow[idx] = titleMy;
    else if (h === "detail" || h === "description") newRow[idx] = detail;
    else if (h === "detailmy") newRow[idx] = detailMy;
    else if (h === "url") newRow[idx] = url;
    else if (h === "imageurl" || h === "icon") newRow[idx] = imageUrl;
    else if (h === "category") newRow[idx] = category;
    else if (h === "publishdate" || h === "date") newRow[idx] = publishDate;
    else if (h === "status") newRow[idx] = status;
  });
  sheet.appendRow(newRow.map(safeCell_));

  recordAdminLog(payload.adminId, "Create News", `Added News ID: ${id} - Title: ${title}`);
  if (String(status).toLowerCase() === "active") sendPushNotification_(title, detail, id);
  clearNewsCache_();
  return { success: true, message: "เพิ่มข่าวสารสำเร็จ", id: id };
}

function handleSavePushToken(payload) {
  try {
    const ss = getDB();
    let sheet = ss.getSheetByName("PushSubscriptions");
    if (!sheet) {
      sheet = ss.insertSheet("PushSubscriptions");
      sheet.appendRow(SHEET_HEADERS.PushSubscriptions);
      formatHeaderRow(sheet);
    }
    const sid = cleanId(payload._sessionId || "");
    if (!sid || !isUserActive_(sid)) {
      return { success: false, message: "ต้องเข้าสู่ระบบก่อนบันทึกการแจ้งเตือน" };
    }
    const empId = sid.slice(0, 30);
    const subscription = String(payload.subscription || "").slice(0, 4000);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (sameEmpId_(data[i][1], empId) && String(data[i][3]) === subscription) {
        return { success: true, message: "บันทึกข้อมูลการแจ้งเตือนสำเร็จ" };
      }
    }

    sheet.appendRow([
      nowString_(),
      empId,
      String(payload.name || "Anonymous").slice(0, 100),
      subscription,
      String(payload.userAgent || "").slice(0, 300),
      "Active"
    ].map(safeCell_));
    return { success: true, message: "บันทึกข้อมูลการแจ้งเตือนสำเร็จ" };
  } catch (e) {
    return { success: false, message: e.toString() };
  }
}

function getPushConfigData() {
  const props = PropertiesService.getScriptProperties();
  const appId = String(props.getProperty("ONESIGNAL_APP_ID") || "").trim();
  const apiKey = String(props.getProperty("ONESIGNAL_REST_API_KEY") || "").trim();
  const portalUrl = String(props.getProperty("PORTAL_URL") || "").trim();
  return {
    success: true,
    configured: Boolean(appId && apiKey && portalUrl),
    appId: appId,
    hasApiKey: Boolean(apiKey),
    portalUrl: portalUrl
  };
}

function setupOneSignalProperties(appId, restApiKey, portalUrl) {
  const props = PropertiesService.getScriptProperties();
  if (appId !== undefined && appId !== null && String(appId).trim() !== "") {
    props.setProperty("ONESIGNAL_APP_ID", String(appId).trim());
  }
  if (restApiKey !== undefined && restApiKey !== null && String(restApiKey).trim() !== "") {
    props.setProperty("ONESIGNAL_REST_API_KEY", String(restApiKey).trim());
  }
  if (portalUrl !== undefined && portalUrl !== null && String(portalUrl).trim() !== "") {
    props.setProperty("PORTAL_URL", String(portalUrl).trim().replace(/\/+$/, "") + "/");
  }
  return getPushConfigData();
}

function handleSavePushConfig(payload) {
  const appId = String(payload.appId || "").trim();
  const apiKey = String(payload.restApiKey || "").trim();
  const rawUrl = String(payload.portalUrl || "").trim();

  if (!appId) return { success: false, message: "กรุณาระบุ OneSignal App ID" };
  if (!/^[a-z0-9-]{8,64}$/i.test(appId)) {
    return { success: false, message: "รูปแบบ OneSignal App ID ไม่ถูกต้อง" };
  }
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    return { success: false, message: "กรุณาระบุ Portal URL ที่ขึ้นต้นด้วย http:// หรือ https://" };
  }

  const props = PropertiesService.getScriptProperties();
  const existingKey = String(props.getProperty("ONESIGNAL_REST_API_KEY") || "").trim();
  if (!apiKey && !existingKey) {
    return { success: false, message: "กรุณาระบุ OneSignal REST API Key" };
  }

  const normalizedUrl = rawUrl.replace(/\/+$/, "") + "/";
  props.setProperty("ONESIGNAL_APP_ID", appId);
  if (apiKey) {
    props.setProperty("ONESIGNAL_REST_API_KEY", apiKey);
  }
  props.setProperty("PORTAL_URL", normalizedUrl);

  recordAdminLog(payload.adminId, "Update Push Config", `Updated OneSignal settings (App ID: ${appId}, URL: ${normalizedUrl})`);
  return Object.assign(getPushConfigData(), { message: "บันทึกการตั้งค่า OneSignal สำเร็จ" });
}

function handleTestPushNotification(payload) {
  const cfg = getPushConfigData();
  if (!cfg.configured) {
    return { success: false, message: "ยังตั้งค่า OneSignal ไม่ครบ (ต้องมี App ID, REST API Key และ Portal URL)" };
  }
  const title = String(payload.title || "ทดสอบการแจ้งเตือน Employee Portal").trim();
  const detail = String(payload.detail || "ระบบ OneSignal Web Push พร้อมใช้งานแล้ว!").trim();
  const res = sendPushNotification_(title, detail, "");
  if (res.ok) {
    recordAdminLog(payload.adminId, "Test Push", `Sent test push via OneSignal (ID: ${res.id || "-"}, recipients: ${res.recipients ?? "-"})`);
    return {
      success: true,
      message: `ส่ง Push ทดสอบสำเร็จ${res.recipients !== undefined ? " (ผู้รับ: " + res.recipients + ")" : ""}`,
      oneSignalId: res.id || "",
      recipients: res.recipients
    };
  }
  return {
    success: false,
    message: "ส่ง Push ไม่สำเร็จ: " + (res.error || ("HTTP " + res.status))
  };
}

function sendPushNotification_(title, detail, newsId) {
  try {
    const props = PropertiesService.getScriptProperties();
    const oneSignalAppId = String(props.getProperty("ONESIGNAL_APP_ID") || "").trim();
    const oneSignalApiKey = String(props.getProperty("ONESIGNAL_REST_API_KEY") || "").trim();
    const portalUrl = String(props.getProperty("PORTAL_URL") || "").trim();

    if (!oneSignalAppId || !oneSignalApiKey || !portalUrl) {
      return { ok: false, error: "Not configured" };
    }

    const baseUrl = portalUrl.replace(/\/+$/, "");
    const targetUrl = newsId
      ? `${baseUrl}/index.html?newsId=${encodeURIComponent(newsId)}`
      : `${baseUrl}/index.html`;
    const bodyText = detail ? String(detail).slice(0, 120) : "กดเพื่อเปิดอ่านข่าวสารใหม่";
    const payload = {
      app_id: oneSignalAppId,
      included_segments: ["Subscribed Users"],
      headings: { "en": "📢 ข่าวใหม่: " + title, "th": "📢 ข่าวใหม่: " + title },
      contents: { "en": bodyText, "th": bodyText },
      url: targetUrl
    };
    const authHeader = oneSignalApiKey.indexOf("os_v2_") === 0
      ? ("Key " + oneSignalApiKey)
      : ("Basic " + oneSignalApiKey);

    const resp = UrlFetchApp.fetch("https://api.onesignal.com/notifications", {
      method: "post",
      contentType: "application/json",
      headers: { "Authorization": authHeader },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    let parsed = {};
    try { parsed = JSON.parse(resp.getContentText() || "{}"); } catch (e) {}

    if (code >= 200 && code < 300 && (!parsed.errors || parsed.errors.length === 0)) {
      if (newsId) {
        recordAdminLog("SYSTEM", "Push Broadcast", `Dispatched notification for news ID: ${newsId} - "${title}"`);
      }
      return { ok: true, status: code, id: parsed.id || "", recipients: parsed.recipients };
    }

    const errMsg = Array.isArray(parsed.errors) ? parsed.errors.join("; ") : (resp.getContentText() || ("HTTP " + code));
    Logger.log("sendPushNotification_ failed (" + code + "): " + errMsg);
    return { ok: false, status: code, error: errMsg };
  } catch (err) {
    console.warn("sendPushNotification_ error:", err.toString());
    return { ok: false, error: err.toString() };
  }
}

function handleUpdateNews(payload) {
  const id = String(payload.id == null ? "" : payload.id).trim();
  if (!id) return { success: false, message: "ไม่พบรหัสข่าวที่ต้องการแก้ไข" };

  const ss = getDB();
  const sheet = ss.getSheetByName("News");
  if (!sheet) return { success: false, message: "News sheet not found" };

  // If new image file was uploaded as base64, save to Google Drive first
  if (payload.fileData) {
    const uploadRes = handleUploadNewsImage(payload);
    if (!uploadRes || !uploadRes.success) {
      return uploadRes || { success: false, message: "อัปโหลดรูปภาพไม่สำเร็จ" };
    }
    if (uploadRes.imageUrl) {
      payload.imageUrl = uploadRes.imageUrl;
    }
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "News sheet is empty" };

  const headers = data[0].map(normalizeHeader_);
  const rawIdCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const rawTitleCol = findHeaderIndex_(headers, ["title", "appname", "name", "หัวข้อข่าว", "หัวข้อ", "ชื่อเรื่อง", "ชื่อแอป"]);
  const rawDetailCol = findHeaderIndex_(headers, ["detail", "description", "รายละเอียด", "เนื้อหา", "รายละเอียดข่าว", "คำอธิบาย"]);
  const rawImgCol = findHeaderIndex_(headers, ["imageurl", "icon", "image", "img", "picture", "photo", "รูปภาพ", "รูปภาพข่าว", "ภาพ"]);
  const rawCatCol = findHeaderIndex_(headers, ["category", "cat", "หมวดหมู่", "ประเภทข่าว"]);
  let dateCol = findHeaderIndex_(headers, ["publishdate", "date", "วันที่เผยแพร่", "วันที่", "createddate"]);
  const rawStatusCol = findHeaderIndex_(headers, ["status", "สถานะ", "สถานะการใช้งาน"]);
  let urlCol = findHeaderIndex_(headers, ["url", "link", "ลิงก์"]);
  let titleMyCol = findHeaderIndex_(headers, ["titlemy", "titlemm", "หัวข้อพม่า", "หัวข้อข่าวพม่า"]);
  let detailMyCol = findHeaderIndex_(headers, ["detailmy", "detailmm", "รายละเอียดพม่า", "เนื้อหาพม่า"]);

  const claimed = [rawIdCol, rawTitleCol, rawDetailCol, urlCol, rawImgCol, rawCatCol, rawStatusCol, dateCol, titleMyCol, detailMyCol].filter(c => c !== -1);
  const resolvedIdCol = safeFallbackCol_(headers, rawIdCol, 0, claimed);
  const titleCol = safeFallbackCol_(headers, rawTitleCol, 1, claimed);
  const detailCol = safeFallbackCol_(headers, rawDetailCol, 2, claimed);
  const imgCol = safeFallbackCol_(headers, rawImgCol, 4, claimed);
  const catCol = safeFallbackCol_(headers, rawCatCol, 5, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 6, claimed);
  if (urlCol === -1) urlCol = safeFallbackCol_(headers, urlCol, 3, claimed);
  if (dateCol === -1) dateCol = safeFallbackCol_(headers, dateCol, 7, claimed);
  if (resolvedIdCol === -1) return { success: false, message: "ไม่พบคอลัมน์ ID ใน Sheet News" };

  // Older News sheets might lack PublishDate, URL, or Myanmar columns. Create on first edit.
  if (dateCol === -1 && payload.publishDate !== undefined) {
    dateCol = ensureColumn_(sheet, ["PublishDate", "Publish Date", "Date"]);
  }
  if (urlCol === -1 && payload.url !== undefined) {
    urlCol = ensureColumn_(sheet, ["URL", "Link", "ลิงก์"]);
  }
  if (titleMyCol === -1 && payload.titleMy !== undefined) {
    titleMyCol = ensureColumn_(sheet, ["TitleMy"]);
  }
  if (detailMyCol === -1 && payload.detailMy !== undefined) {
    detailMyCol = ensureColumn_(sheet, ["DetailMy"]);
  }

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][resolvedIdCol]).trim() === id) {
      const rowIndex = i + 1;
      if (payload.title !== undefined && titleCol !== -1) sheet.getRange(rowIndex, titleCol + 1).setValue(safeCell_(payload.title));
      if (payload.titleMy !== undefined && titleMyCol !== -1) sheet.getRange(rowIndex, titleMyCol + 1).setValue(safeCell_(payload.titleMy));
      if (payload.detail !== undefined && detailCol !== -1) sheet.getRange(rowIndex, detailCol + 1).setValue(safeCell_(payload.detail));
      if (payload.detailMy !== undefined && detailMyCol !== -1) sheet.getRange(rowIndex, detailMyCol + 1).setValue(safeCell_(payload.detailMy));
      if (payload.imageUrl !== undefined && imgCol !== -1) sheet.getRange(rowIndex, imgCol + 1).setValue(safeCell_(payload.imageUrl));
      if (payload.category !== undefined && catCol !== -1) sheet.getRange(rowIndex, catCol + 1).setValue(safeCell_(payload.category));
      if (payload.publishDate !== undefined && dateCol !== -1) sheet.getRange(rowIndex, dateCol + 1).setValue(safeCell_(payload.publishDate));
      if (payload.status !== undefined && statusCol !== -1) sheet.getRange(rowIndex, statusCol + 1).setValue(safeCell_(payload.status));
      if (payload.url !== undefined && urlCol !== -1) sheet.getRange(rowIndex, urlCol + 1).setValue(safeCell_(payload.url));

      recordAdminLog(payload.adminId, "Update News", `Updated News ID: ${id} - Title: ${payload.title || (titleCol !== -1 ? data[i][titleCol] : "")}`);
      clearNewsCache_();
      return { success: true, message: "อัปเดตข่าวสารสำเร็จ" };
    }
  }

  return { success: false, message: "ไม่พบข่าวที่ต้องการแก้ไข" };
}

function handleDeleteNews(payload) {
  const id = String(payload.id == null ? "" : payload.id).trim();
  if (!id) return { success: false, message: "ไม่พบรหัสข่าวสารที่ต้องการลบ" };

  const ss = getDB();
  const sheet = ss.getSheetByName("News");
  if (!sheet) return { success: false, message: "News sheet not found" };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบข่าวสารที่ต้องการลบ" };

  // FIX: resolve ID/Title columns from the header row instead of assuming A/B.
  const headers = data[0].map(normalizeHeader_);
  const rawIdCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const rawTitleCol = findHeaderIndex_(headers, ["title", "appname", "name", "หัวข้อข่าว", "หัวข้อ", "ชื่อเรื่อง", "ชื่อแอป"]);
  const claimed = [rawIdCol, rawTitleCol].filter(c => c !== -1);
  const idCol = safeFallbackCol_(headers, rawIdCol, 0, claimed);
  const titleCol = safeFallbackCol_(headers, rawTitleCol, 1, claimed);
  if (idCol === -1) return { success: false, message: "ไม่พบคอลัมน์ ID ใน Sheet News" };

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]).trim() === id) {
      const newsTitle = titleCol !== -1 ? data[i][titleCol] : "";
      sheet.deleteRow(i + 1);
      recordAdminLog(payload.adminId, "Delete News", `Deleted News ID: ${id} - Title: ${newsTitle}`);
      clearNewsCache_();
      return { success: true, message: "ลบข่าวสารเรียบร้อยแล้ว" };
    }
  }

  return { success: false, message: "ไม่พบข่าวสารที่ต้องการลบ" };
}

function parseAllowedDepartments_(value) {
  let rawList = [];
  if (Array.isArray(value)) {
    rawList = value;
  } else if (value !== undefined && value !== null) {
    rawList = String(value).split(/[,;\n]+/);
  }
  const seen = new Set();
  const result = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = String(rawList[i] || "").trim();
    if (!item) continue;
    const low = item.toLowerCase();
    if (low === "all" || low === "*" || item === "ทั้งหมด" || item === "ทุกแผนก") {
      return [];
    }
    if (!seen.has(low)) {
      seen.add(low);
      result.push(item);
    }
  }
  return result;
}

function formatAllowedDepartments_(value) {
  return parseAllowedDepartments_(value).join(", ");
}

function getUserDepartment_(employeeId) {
  if (!employeeId) return "";
  const key = userDeptCacheKey_(employeeId);
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    const hit = cache.get(key);
    if (hit !== null) return hit;
  } catch (e) {}

  let dept = "";
  const sheet = getDB().getSheetByName("Users");
  if (sheet) {
    const data = sheet.getDataRange().getValues();
    if (data.length > 1) {
      const headers = data[0].map(normalizeHeader_);
      const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;
      const deptCol = headers.indexOf("department") !== -1 ? headers.indexOf("department") : 2;
      if (deptCol !== -1) {
        for (let i = 1; i < data.length; i++) {
          if (sameEmpId_(data[i][empIdCol], employeeId)) {
            dept = String(data[i][deptCol] || "").trim();
            break;
          }
        }
      }
    }
  }
  try { if (cache) cache.put(key, dept, 120); } catch (e) {}
  return dept;
}

function isDepartmentAllowed_(userDept, allowedList) {
  if (!allowedList || allowedList.length === 0) return true;
  const u = String(userDept || "").trim().toLowerCase();
  if (!u) return false;
  return allowedList.some(d => String(d || "").trim().toLowerCase() === u);
}

function getDepartmentsData() {
  const ss = getDB();
  const seen = new Set();
  const list = [];
  const addDept = (val) => {
    const s = String(val || "").trim();
    if (!s) return;
    const low = s.toLowerCase();
    if (low === "all" || low === "*" || s === "ทั้งหมด" || s === "ทุกแผนก") return;
    if (!seen.has(low)) {
      seen.add(low);
      list.push(s);
    }
  };

  const usersSheet = ss.getSheetByName("Users");
  if (usersSheet && usersSheet.getLastRow() > 1) {
    const uData = usersSheet.getDataRange().getValues();
    const uHeaders = uData[0].map(normalizeHeader_);
    const deptCol = uHeaders.indexOf("department") !== -1 ? uHeaders.indexOf("department") : 2;
    for (let i = 1; i < uData.length; i++) {
      addDept(uData[i][deptCol]);
    }
  }

  const appsSheet = ss.getSheetByName("Apps");
  if (appsSheet && appsSheet.getLastRow() > 1) {
    const aData = appsSheet.getDataRange().getValues();
    const aHeaders = aData[0].map(normalizeHeader_);
    const allowedCol = aHeaders.indexOf("alloweddepartments");
    if (allowedCol !== -1) {
      for (let i = 1; i < aData.length; i++) {
        parseAllowedDepartments_(aData[i][allowedCol]).forEach(addDept);
      }
    }
  }

  list.sort((a, b) => a.localeCompare(b, "th"));
  return { success: true, data: list };
}

function getAppsData(params, employeeId) {
  const onlyActive = !(params && params.all === "true");
  let activeApps = null;

  if (onlyActive) {
    try {
      const hit = CacheService.getScriptCache().get(APPS_CACHE_KEY);
      if (hit) activeApps = JSON.parse(hit);
    } catch (e) {}
  }

  if (!Array.isArray(activeApps)) {
    activeApps = getAppsListUncached_(onlyActive);
    if (onlyActive) {
      try { CacheService.getScriptCache().put(APPS_CACHE_KEY, JSON.stringify(activeApps), APPS_CACHE_SEC); } catch (e) {}
    }
  }

  if (!onlyActive) {
    return { success: true, data: activeApps };
  }

  const userDept = getUserDepartment_(employeeId);
  const filtered = activeApps.filter(app => isDepartmentAllowed_(userDept, app.allowedDepartments));
  return { success: true, data: filtered };
}

function getAppsListUncached_(onlyActive) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Apps");
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  const headers = data[0].map(normalizeHeader_);
  const rawIdCol = headers.indexOf("id");
  const rawNameCol = headers.indexOf("appname") !== -1 ? headers.indexOf("appname") : (headers.indexOf("name") !== -1 ? headers.indexOf("name") : headers.indexOf("title"));
  const rawDescCol = headers.indexOf("description") !== -1 ? headers.indexOf("description") : headers.indexOf("detail");
  const rawUrlCol = headers.indexOf("url");
  // หมายเหตุ: normalizeHeader_ แปลง "Icon" เป็น "imageurl" แล้ว
  const rawIconCol = headers.indexOf("imageurl");
  const rawCatCol = headers.indexOf("category");
  const typeCol = headers.indexOf("type");
  const statusCol = headers.indexOf("status");
  const nameMyCol = headers.indexOf("appnamemy");
  const descMyCol = headers.indexOf("descriptionmy");
  const allowedCol = headers.indexOf("alloweddepartments");
  const claimed = [rawIdCol, rawNameCol, rawDescCol, rawUrlCol, rawIconCol, rawCatCol, typeCol, statusCol, nameMyCol, descMyCol, allowedCol].filter(c => c !== -1);

  const idCol = safeFallbackCol_(headers, rawIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const descCol = safeFallbackCol_(headers, rawDescCol, 2, claimed);
  const urlCol = safeFallbackCol_(headers, rawUrlCol, 3, claimed);
  const iconCol = safeFallbackCol_(headers, rawIconCol, 4, claimed);
  const catCol = safeFallbackCol_(headers, rawCatCol, 5, claimed);

  const list = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const id = idCol !== -1 ? String(row[idCol] || "").trim() : "";
    const appName = nameCol !== -1 ? String(row[nameCol] || "").trim() : "";
    if (!id && !appName) continue;

    const status = statusCol !== -1 ? String(row[statusCol] || "Active").trim() : "Active";
    if (onlyActive && status.toLowerCase() !== "active") {
      continue;
    }

    const allowedDepartments = allowedCol !== -1 ? parseAllowedDepartments_(row[allowedCol]) : [];
    const url = urlCol !== -1 ? String(row[urlCol] || "").trim() : "";
    const type = typeCol !== -1 && String(row[typeCol] || "").trim() !== ""
      ? String(row[typeCol]).trim()
      : (/^https?:/i.test(url) ? "External" : "Internal");

    list.push({
      id: id,
      appName: appName,
      appNameMy: nameMyCol !== -1 ? String(row[nameMyCol] || "") : "",
      description: descCol !== -1 ? String(row[descCol] || "") : "",
      descriptionMy: descMyCol !== -1 ? String(row[descMyCol] || "") : "",
      url: url,
      icon: iconCol !== -1 ? String(row[iconCol] || "layout-grid") : "layout-grid",
      category: catCol !== -1 ? String(row[catCol] || "General") : "General",
      type: type,
      status: status || "Active",
      allowedDepartments: allowedDepartments
    });
  }

  return list;
}

function handleAddApp(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Apps");
  if (!sheet) return { success: false, message: "Apps sheet not found" };

  ensureSheetHeaders_(sheet, SHEET_HEADERS.Apps);
  ensureColumn_(sheet, ["Type"]);
  ensureColumn_(sheet, ["AppNameMy"]);
  ensureColumn_(sheet, ["DescriptionMy"]);
  ensureColumn_(sheet, ["AllowedDepartments"]);

  const id = genId_("APP");
  const appName = payload.appName || "";
  const appNameMy = payload.appNameMy || "";
  const description = payload.description || "";
  const descriptionMy = payload.descriptionMy || "";
  const url = String(payload.url || "").trim();
  const icon = payload.icon || "layout-grid";
  const category = payload.category || "HR";
  const type = payload.type || (/^https?:/i.test(url) ? "External" : "Internal");
  const status = payload.status || "Active";
  const allowedDepts = formatAllowedDepartments_(payload.allowedDepartments);

  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(normalizeHeader_);
  const newRow = new Array(headers.length).fill("");
  headers.forEach((h, idx) => {
    if (h === "id") newRow[idx] = id;
    else if (h === "appname" || h === "name" || h === "title") newRow[idx] = appName;
    else if (h === "appnamemy") newRow[idx] = appNameMy;
    else if (h === "description" || h === "detail") newRow[idx] = description;
    else if (h === "descriptionmy") newRow[idx] = descriptionMy;
    else if (h === "url") newRow[idx] = url;
    else if (h === "icon" || h === "imageurl") newRow[idx] = icon;
    else if (h === "category") newRow[idx] = category;
    else if (h === "type") newRow[idx] = type;
    else if (h === "status") newRow[idx] = status;
    else if (h === "alloweddepartments") newRow[idx] = allowedDepts;
  });
  sheet.appendRow(newRow.map(safeCell_));

  recordAdminLog(payload.adminId, "Create App", `Added App ID: ${id} - Name: ${appName} (Depts: ${allowedDepts || "ALL"})`);
  clearAppsCache_();
  return { success: true, message: "เพิ่มรายการแอปพลิเคชันสำเร็จ", id: id };
}

function handleUpdateApp(payload) {
  const id = String(payload.id == null ? "" : payload.id).trim();
  if (!id) return { success: false, message: "ไม่พบรหัสแอปที่ต้องการแก้ไข" };

  const ss = getDB();
  const sheet = ss.getSheetByName("Apps");
  if (!sheet) return { success: false, message: "Apps sheet not found" };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "Apps sheet is empty" };

  const headers = data[0].map(normalizeHeader_);
  const rawIdCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const rawNameCol = findHeaderIndex_(headers, ["appname", "name", "title", "ชื่อแอป"]);
  const rawDescCol = findHeaderIndex_(headers, ["description", "detail", "รายละเอียด", "คำอธิบาย"]);
  const rawUrlCol = findHeaderIndex_(headers, ["url", "link", "ลิงก์"]);
  const rawIconCol = findHeaderIndex_(headers, ["icon", "imageurl", "ไอคอน"]);
  const rawCatCol = findHeaderIndex_(headers, ["category", "cat", "หมวดหมู่"]);
  let typeCol = headers.indexOf("type");
  const rawStatusCol = findHeaderIndex_(headers, ["status", "สถานะ"]);
  let nameMyCol = headers.indexOf("appnamemy");
  let descMyCol = headers.indexOf("descriptionmy");
  let allowedCol = headers.indexOf("alloweddepartments");

  const claimed = [rawIdCol, rawNameCol, rawDescCol, rawUrlCol, rawIconCol, rawCatCol, typeCol, rawStatusCol, nameMyCol, descMyCol, allowedCol].filter(c => c !== -1);
  const idCol = safeFallbackCol_(headers, rawIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const descCol = safeFallbackCol_(headers, rawDescCol, 2, claimed);
  const urlCol = safeFallbackCol_(headers, rawUrlCol, 3, claimed);
  const iconCol = safeFallbackCol_(headers, rawIconCol, 4, claimed);
  const catCol = safeFallbackCol_(headers, rawCatCol, 5, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 6, claimed);
  if (idCol === -1) return { success: false, message: "ไม่พบคอลัมน์ ID ใน Sheet Apps" };

  if (typeCol === -1 && payload.type !== undefined) {
    typeCol = ensureColumn_(sheet, ["Type"]);
  }
  if (nameMyCol === -1 && payload.appNameMy !== undefined) {
    nameMyCol = ensureColumn_(sheet, ["AppNameMy"]);
  }
  if (descMyCol === -1 && payload.descriptionMy !== undefined) {
    descMyCol = ensureColumn_(sheet, ["DescriptionMy"]);
  }
  if (allowedCol === -1 && payload.allowedDepartments !== undefined) {
    allowedCol = ensureColumn_(sheet, ["AllowedDepartments"]);
  }

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]).trim() === id) {
      const rowIndex = i + 1;
      if (payload.appName !== undefined && nameCol !== -1) sheet.getRange(rowIndex, nameCol + 1).setValue(safeCell_(payload.appName));
      if (payload.appNameMy !== undefined && nameMyCol !== -1) sheet.getRange(rowIndex, nameMyCol + 1).setValue(safeCell_(payload.appNameMy));
      if (payload.description !== undefined && descCol !== -1) sheet.getRange(rowIndex, descCol + 1).setValue(safeCell_(payload.description));
      if (payload.descriptionMy !== undefined && descMyCol !== -1) sheet.getRange(rowIndex, descMyCol + 1).setValue(safeCell_(payload.descriptionMy));
      if (payload.url !== undefined && urlCol !== -1) sheet.getRange(rowIndex, urlCol + 1).setValue(safeCell_(payload.url));
      if (payload.icon !== undefined && iconCol !== -1) sheet.getRange(rowIndex, iconCol + 1).setValue(safeCell_(payload.icon));
      if (payload.category !== undefined && catCol !== -1) sheet.getRange(rowIndex, catCol + 1).setValue(safeCell_(payload.category));
      if (payload.type !== undefined && typeCol !== -1) sheet.getRange(rowIndex, typeCol + 1).setValue(safeCell_(payload.type));
      if (payload.status !== undefined && statusCol !== -1) sheet.getRange(rowIndex, statusCol + 1).setValue(safeCell_(payload.status));
      if (payload.allowedDepartments !== undefined && allowedCol !== -1) {
        sheet.getRange(rowIndex, allowedCol + 1).setValue(safeCell_(formatAllowedDepartments_(payload.allowedDepartments)));
      }

      recordAdminLog(payload.adminId, "Update App", `Updated App ID: ${id} - Name: ${payload.appName || (nameCol !== -1 ? data[i][nameCol] : "")}`);
      clearAppsCache_();
      return { success: true, message: "อัปเดตข้อมูลแอปสำเร็จ" };
    }
  }

  return { success: false, message: "ไม่พบแอปที่ต้องการแก้ไข" };
}

function handleSaveAppPermissions(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Apps");
  if (!sheet) return { success: false, message: "Apps sheet not found" };

  if (!Array.isArray(payload.permissions)) {
    return { success: false, message: "Invalid permissions payload" };
  }

  ensureSheetHeaders_(sheet, SHEET_HEADERS.Apps);
  const allowedCol = ensureColumn_(sheet, ["AllowedDepartments"]);
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "Apps sheet is empty" };

  const headers = data[0].map(normalizeHeader_);
  const foundIdCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const idCol = foundIdCol !== -1 ? foundIdCol : 0;
  const rowById = {};
  for (let i = 1; i < data.length; i++) {
    const rowId = String(data[i][idCol] || "").trim();
    if (rowId) rowById[rowId] = i + 1;
  }

  let updated = 0;
  payload.permissions.forEach((item) => {
    if (!item || !item.id) return;
    const rowIndex = rowById[String(item.id).trim()];
    if (!rowIndex) return;
    const formatted = formatAllowedDepartments_(item.allowedDepartments);
    sheet.getRange(rowIndex, allowedCol + 1).setValue(safeCell_(formatted));
    updated++;
  });

  recordAdminLog(payload.adminId, "Update App Permissions", `Updated department access for ${updated} app(s)`);
  clearAppsCache_();
  return { success: true, message: `บันทึกสิทธิ์แผนกสำหรับ ${updated} แอปพลิเคชันสำเร็จ` };
}

function handleDeleteApp(payload) {
  const id = String(payload.id == null ? "" : payload.id).trim();
  if (!id) return { success: false, message: "ไม่พบรหัสแอปที่ต้องการลบ" };

  const ss = getDB();
  const sheet = ss.getSheetByName("Apps");
  if (!sheet) return { success: false, message: "Apps sheet not found" };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบแอปที่ต้องการลบ" };

  const headers = data[0].map(normalizeHeader_);
  const rawIdCol = findHeaderIndex_(headers, ["id", "รหัส"]);
  const rawNameCol = findHeaderIndex_(headers, ["appname", "name", "title", "ชื่อแอป"]);
  const claimed = [rawIdCol, rawNameCol].filter(c => c !== -1);
  const idCol = safeFallbackCol_(headers, rawIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  if (idCol === -1) return { success: false, message: "ไม่พบคอลัมน์ ID ใน Sheet Apps" };

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]).trim() === id) {
      const appName = nameCol !== -1 ? data[i][nameCol] : "";
      sheet.deleteRow(i + 1);
      recordAdminLog(payload.adminId, "Delete App", `Deleted App ID: ${id} - Name: ${appName}`);
      clearAppsCache_();
      return { success: true, message: "ลบแอปพลิเคชันเรียบร้อยแล้ว" };
    }
  }

  return { success: false, message: "ไม่พบแอปที่ต้องการลบ" };
}

function getUsersData(params) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return { success: true, data: [] };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, data: [] };

  // Pre-load active admins for fast lookup
  const adminSheet = ss.getSheetByName("Admin");
  const adminIds = new Set();
  if (adminSheet) {
    const adminData = adminSheet.getDataRange().getValues();
    if (adminData.length > 1) {
      const aHeaders = adminData[0].map(normalizeHeader_);
      const rawAEmpIdCol = aHeaders.indexOf("employeeid");
      const rawAStatusCol = aHeaders.indexOf("status");
      const aClaimed = [rawAEmpIdCol, rawAStatusCol].filter(c => c !== -1);
      const aEmpIdCol = safeFallbackCol_(aHeaders, rawAEmpIdCol, 0, aClaimed);
      const aStatusCol = safeFallbackCol_(aHeaders, rawAStatusCol, 3, aClaimed);
      for (let j = 1; j < adminData.length; j++) {
        const aId = aEmpIdCol !== -1 ? cleanId(adminData[j][aEmpIdCol]) : "";
        const aStatus = aStatusCol !== -1 ? String(adminData[j][aStatusCol] || "active").trim().toLowerCase() : "active";
        if (aId && aStatus === "active") {
          adminIds.add(aId.toLowerCase());
          if (/^\d+$/.test(aId)) adminIds.add(aId.replace(/^0+/, ""));
        }
      }
    }
  }

  const headers = data[0].map(normalizeHeader_);
  const pinCol = findPinColumn_(headers);
  const rawEmpIdCol = headers.indexOf("employeeid");
  const rawNameCol = headers.indexOf("name");
  const rawDeptCol = headers.indexOf("department");
  const rawPosCol = headers.indexOf("position");
  const rawPlantCol = headers.indexOf("plant");
  const rawStatusCol = headers.indexOf("status");
  const termsCol = headers.indexOf("termsacceptedat");
  const claimed = [pinCol, rawEmpIdCol, rawNameCol, rawDeptCol, rawPosCol, rawPlantCol, rawStatusCol, termsCol].filter(c => c !== -1);

  const empIdCol = safeFallbackCol_(headers, rawEmpIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const deptCol = safeFallbackCol_(headers, rawDeptCol, 2, claimed);
  const posCol = safeFallbackCol_(headers, rawPosCol, 3, claimed);
  const plantCol = safeFallbackCol_(headers, rawPlantCol, 4, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 6, claimed);

  const list = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const employeeId = empIdCol !== -1 ? cleanId(row[empIdCol]) : "";
    if (!employeeId) continue;

    const isUserAdmin = adminIds.has(employeeId.toLowerCase()) ||
      (/^\d+$/.test(employeeId) && adminIds.has(employeeId.replace(/^0+/, "")));

    list.push({
      employeeId: employeeId,
      name: nameCol !== -1 ? String(row[nameCol] || "") : "",
      department: deptCol !== -1 ? String(row[deptCol] || "") : "",
      position: posCol !== -1 ? String(row[posCol] || "") : "",
      plant: plantCol !== -1 ? String(row[plantCol] || "") : "",
      status: statusCol !== -1 ? String(row[statusCol] || "Active") : "Active",
      isAdmin: isUserAdmin
    });
  }

  return { success: true, data: list };
}

function getAdminsData() {
  const ss = getDB();
  const sheet = ss.getSheetByName("Admin");
  if (!sheet) return { success: true, data: [] };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, data: [] };

  const headers = data[0].map(normalizeHeader_);
  const rawEmpIdCol = headers.indexOf("employeeid");
  const rawNameCol = headers.indexOf("name");
  const rawRoleCol = headers.indexOf("role");
  const rawStatusCol = headers.indexOf("status");
  const claimed = [rawEmpIdCol, rawNameCol, rawRoleCol, rawStatusCol].filter(c => c !== -1);
  const empIdCol = safeFallbackCol_(headers, rawEmpIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const roleCol = safeFallbackCol_(headers, rawRoleCol, 2, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 3, claimed);

  const list = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const employeeId = empIdCol !== -1 ? cleanId(row[empIdCol]) : "";
    if (!employeeId) continue;

    list.push({
      employeeId: employeeId,
      name: nameCol !== -1 ? (row[nameCol] || "") : "",
      role: roleCol !== -1 ? (row[roleCol] || "Admin") : "Admin",
      status: statusCol !== -1 ? (row[statusCol] || "Active") : "Active"
    });
  }

  return { success: true, data: list };
}

function syncAdminRole_(ss, employeeId, name, shouldBeAdmin, role) {
  let adminSheet = ss.getSheetByName("Admin");
  if (!adminSheet) {
    if (!shouldBeAdmin) return;
    adminSheet = ss.insertSheet("Admin");
    adminSheet.appendRow(SHEET_HEADERS.Admin);
    formatHeaderRow(adminSheet);
  }
  ensureSheetHeaders_(adminSheet, SHEET_HEADERS.Admin);

  const adminData = adminSheet.getDataRange().getValues();
  const headers = adminData[0].map(normalizeHeader_);
  const rawEmpIdCol = headers.indexOf("employeeid");
  const rawNameCol = headers.indexOf("name");
  const rawRoleCol = headers.indexOf("role");
  const rawStatusCol = headers.indexOf("status");
  const claimed = [rawEmpIdCol, rawNameCol, rawRoleCol, rawStatusCol].filter(c => c !== -1);
  const empIdCol = safeFallbackCol_(headers, rawEmpIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const roleCol = safeFallbackCol_(headers, rawRoleCol, 2, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 3, claimed);

  const targetId = cleanId(employeeId);
  let foundRowIndex = -1;

  for (let i = 1; i < adminData.length; i++) {
    const rowId = empIdCol !== -1 ? cleanId(adminData[i][empIdCol]) : "";
    if (sameEmpId_(rowId, targetId)) {
      foundRowIndex = i + 1;
      break;
    }
  }

  if (foundRowIndex !== -1) {
    if (name && nameCol !== -1) adminSheet.getRange(foundRowIndex, nameCol + 1).setValue(safeCell_(name));
    if (statusCol !== -1) {
      adminSheet.getRange(foundRowIndex, statusCol + 1).setValue(shouldBeAdmin ? "Active" : "Inactive");
    }
    if (role && roleCol !== -1) {
      adminSheet.getRange(foundRowIndex, roleCol + 1).setValue(safeCell_(role));
    }
  } else if (shouldBeAdmin) {
    const newRow = new Array(headers.length).fill("");
    if (empIdCol !== -1) newRow[empIdCol] = targetId;
    if (nameCol !== -1) newRow[nameCol] = name || "";
    if (roleCol !== -1) newRow[roleCol] = role || "Admin";
    if (statusCol !== -1) newRow[statusCol] = "Active";
    adminSheet.appendRow(newRow.map(safeCell_));
    if (empIdCol !== -1) {
      try { adminSheet.getRange(adminSheet.getLastRow(), empIdCol + 1).setNumberFormat("@").setValue(safeCell_(targetId)); } catch (e) {}
    }
  }
}

function handleAddUser(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return { success: false, message: "Users sheet not found" };

  const employeeId = cleanId(payload.employeeId);
  const name = payload.name || "";
  const pin = cleanId(payload.pin || "1234");
  const department = payload.department || "";
  const position = payload.position || "";
  const plant = payload.plant || "";
  const status = payload.status || "Active";

  if (!employeeId) {
    return { success: false, message: "กรุณากรอกรหัสพนักงาน" };
  }

  if (!/^\d{4}$/.test(pin)) {
    return { success: false, message: "PIN ต้องเป็นตัวเลข 4 หลัก" };
  }

  ensureSheetHeaders_(sheet, SHEET_HEADERS.Users);

  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(normalizeHeader_);
  const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;

  if (findPinColumn_(headers) === -1) {
    return { success: false, message: "ไม่พบคอลัมน์ PIN ใน Sheet Users จึงไม่สามารถเพิ่มผู้ใช้ได้" };
  }
  if (headers.indexOf("status") === -1) {
    ensureColumn_(sheet, ["Status", "สถานะ"]);
  }

  for (let i = 1; i < data.length; i++) {
    const existingId = cleanId(data[i][empIdCol]);
    if (sameEmpId_(existingId, employeeId)) {
      return { success: false, message: "รหัสพนักงานนี้มีอยู่ในระบบแล้ว" };
    }
  }

  const updatedData = sheet.getDataRange().getValues();
  const updatedHeaders = updatedData[0].map(normalizeHeader_);
  const newRow = new Array(updatedHeaders.length).fill("");
  updatedHeaders.forEach((h, idx) => {
    if (h === "employeeid") newRow[idx] = employeeId;
    else if (h === "name") newRow[idx] = name;
    else if (h === "department") newRow[idx] = department;
    else if (h === "position") newRow[idx] = position;
    else if (h === "plant") newRow[idx] = plant;
    else if (h === "pin" || h === "password") newRow[idx] = hashPin_(employeeId, pin);
    else if (h === "status") newRow[idx] = status;
  });

  sheet.appendRow(newRow.map(safeCell_));
  try { sheet.getRange(sheet.getLastRow(), empIdCol + 1).setNumberFormat("@").setValue(safeCell_(employeeId)); } catch (e) {}
  clearUserActiveCache_(employeeId);

  if (payload.isAdmin) {
    syncAdminRole_(ss, employeeId, name, true, payload.role || "Admin");
  }

  recordAdminLog(payload.adminId, "Create User", `Created User: ${employeeId} - Name: ${name}`);
  return { success: true, message: "เพิ่มผู้ใช้งานสำเร็จ" };
}

function handleUpdateUser(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return { success: false, message: "Users sheet not found" };

  const employeeId = cleanId(payload.employeeId);
  if (!employeeId) return { success: false, message: "ไม่พบรหัสพนักงาน" };
  if (sameEmpId_(employeeId, payload.adminId)) {
    if (payload.isAdmin !== undefined && !payload.isAdmin) return { success: false, message: "ไม่สามารถถอดสิทธิ์ Admin ของตัวเองได้" };
    if (payload.status !== undefined && String(payload.status).toLowerCase() !== "active") return { success: false, message: "ไม่สามารถปิดการใช้งานบัญชีของตัวเองได้" };
  }
  if (payload.pin !== undefined && !/^\d{4}$/.test(cleanId(payload.pin))) {
    return { success: false, message: "PIN ต้องเป็นตัวเลข 4 หลัก" };
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบผู้ใช้ที่ต้องการแก้ไข" };

  const headers = data[0].map(normalizeHeader_);
  const pinCol = findPinColumn_(headers);
  const rawEmpIdCol = headers.indexOf("employeeid");
  const rawNameCol = headers.indexOf("name");
  const rawDeptCol = headers.indexOf("department");
  const rawPosCol = headers.indexOf("position");
  const rawPlantCol = headers.indexOf("plant");
  const rawStatusCol = headers.indexOf("status");
  const termsCol = headers.indexOf("termsacceptedat");
  const claimed = [pinCol, rawEmpIdCol, rawNameCol, rawDeptCol, rawPosCol, rawPlantCol, rawStatusCol, termsCol].filter(c => c !== -1);

  const empIdCol = safeFallbackCol_(headers, rawEmpIdCol, 0, claimed);
  const nameCol = safeFallbackCol_(headers, rawNameCol, 1, claimed);
  const deptCol = safeFallbackCol_(headers, rawDeptCol, 2, claimed);
  const posCol = safeFallbackCol_(headers, rawPosCol, 3, claimed);
  const plantCol = safeFallbackCol_(headers, rawPlantCol, 4, claimed);
  const statusCol = safeFallbackCol_(headers, rawStatusCol, 6, claimed);

  for (let i = 1; i < data.length; i++) {
    const rowEmpId = empIdCol !== -1 ? cleanId(data[i][empIdCol]) : "";
    if (sameEmpId_(rowEmpId, employeeId)) {
      const rowIndex = i + 1;
      if (payload.name !== undefined && nameCol !== -1) sheet.getRange(rowIndex, nameCol + 1).setValue(safeCell_(payload.name));
      if (payload.department !== undefined && deptCol !== -1) sheet.getRange(rowIndex, deptCol + 1).setValue(safeCell_(payload.department));
      if (payload.position !== undefined && posCol !== -1) sheet.getRange(rowIndex, posCol + 1).setValue(safeCell_(payload.position));
      if (payload.plant !== undefined && plantCol !== -1) sheet.getRange(rowIndex, plantCol + 1).setValue(safeCell_(payload.plant));
      if (payload.pin !== undefined && pinCol !== -1) sheet.getRange(rowIndex, pinCol + 1).setNumberFormat("@").setValue(hashPin_(rowEmpId, cleanId(payload.pin)));
      if (payload.status !== undefined && statusCol !== -1) sheet.getRange(rowIndex, statusCol + 1).setValue(safeCell_(payload.status));
      clearUserActiveCache_(employeeId);

      const goingInactive = payload.status !== undefined && String(payload.status).toLowerCase() !== "active";
      const currentName = nameCol !== -1 ? data[i][nameCol] : "";
      if (goingInactive) {
        // ปิดบัญชีแล้ว ต้องถอนสิทธิ์ Admin ด้วย (เหมือนกับ toggleUserStatus)
        syncAdminRole_(ss, employeeId, "", false);
      } else if (payload.isAdmin !== undefined) {
        syncAdminRole_(ss, employeeId, payload.name || currentName, Boolean(payload.isAdmin), payload.role);
      }

      recordAdminLog(payload.adminId, "Update User", `Updated User: ${employeeId} - Name: ${payload.name || currentName}`);
      return { success: true, message: "อัปเดตข้อมูลผู้ใช้งานสำเร็จ" };
    }
  }

  return { success: false, message: "ไม่พบผู้ใช้ที่ต้องการแก้ไข" };
}

function handleChangePin(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return { success: false, message: "Users sheet not found" };

  const employeeId = cleanId(payload.employeeId);
  const newPin = cleanId(payload.newPin || "");
  if (!employeeId) return { success: false, message: "ไม่พบรหัสพนักงาน" };

  if (!/^\d{4}$/.test(newPin)) {
    return { success: false, message: "PIN ต้องเป็นตัวเลข 4 หลัก" };
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบรหัสพนักงาน" };

  const headers = data[0].map(normalizeHeader_);
  const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;
  const pinCol = findPinColumn_(headers);

  if (pinCol === -1) {
    return { success: false, message: "ไม่พบคอลัมน์ PIN ใน Sheet Users" };
  }

  for (let i = 1; i < data.length; i++) {
    const rowEmpId = cleanId(data[i][empIdCol]);
    if (sameEmpId_(rowEmpId, employeeId)) {
      const rowIndex = i + 1;
      sheet.getRange(rowIndex, pinCol + 1).setNumberFormat("@").setValue(hashPin_(rowEmpId, newPin));
      try { CacheService.getScriptCache().remove(loginFailKey_(rowEmpId)); } catch (e) {} // เปลี่ยน PIN แล้วปลดล็อกให้ด้วย
      recordAdminLog(payload.adminId, "Change PIN", `Changed PIN for Employee: ${employeeId}`);
      return { success: true, message: "เปลี่ยน PIN สำเร็จแล้ว" };
    }
  }

  return { success: false, message: "ไม่พบรหัสพนักงาน" };
}

function handleToggleUserStatus(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return { success: false, message: "Users sheet not found" };

  const employeeId = cleanId(payload.employeeId);
  const newStatus = payload.status || "Active";
  if (!employeeId) return { success: false, message: "ไม่พบผู้ใช้ที่ระบุ" };
  if (["active", "inactive"].indexOf(String(newStatus).toLowerCase()) === -1) return { success: false, message: "สถานะไม่ถูกต้อง" };
  if (String(newStatus).toLowerCase() !== "active" && sameEmpId_(payload.adminId, employeeId)) {
    return { success: false, message: "ไม่สามารถปิดการใช้งานบัญชีของตัวเองได้" };
  }
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบผู้ใช้ที่ระบุ" };

  const headers = data[0].map(normalizeHeader_);
  const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;
  const statusCol = headers.indexOf("status") !== -1 ? headers.indexOf("status") : -1;

  if (statusCol === -1) {
    return { success: false, message: "ไม่พบคอลัมน์ Status ใน Sheet Users (ต้องมี header ชื่อ Status)" };
  }

  for (let i = 1; i < data.length; i++) {
    const rowEmpId = cleanId(data[i][empIdCol]);
    if (sameEmpId_(rowEmpId, employeeId)) {
      const rowIndex = i + 1;
      sheet.getRange(rowIndex, statusCol + 1).setValue(newStatus);

      clearUserActiveCache_(employeeId);

      // If user is deactivated, deactivate in Admin sheet as well
      if (newStatus.toLowerCase() !== "active") {
        syncAdminRole_(ss, employeeId, "", false);
      }

      recordAdminLog(payload.adminId, "Toggle User Status", `Set status of User ${employeeId} to ${newStatus}`);
      return { success: true, message: `เปลี่ยนสถานะเป็น ${newStatus} สำเร็จ` };
    }
  }

  return { success: false, message: "ไม่พบผู้ใช้ที่ระบุ" };
}

function handleUnlockUser(payload) {
  const employeeId = cleanId(payload.employeeId);
  if (!employeeId) return { success: false, message: "ไม่พบรหัสพนักงาน" };
  try { CacheService.getScriptCache().remove(loginFailKey_(employeeId)); } catch (e) {}
  recordAdminLog(payload.adminId, "Unlock User", `Unlocked login for Employee: ${employeeId}`);
  return { success: true, message: "ปลดล็อกการเข้าสู่ระบบสำเร็จ" };
}

function handleToggleStatus(sheetName, id, status, adminId) {
  if (["News", "Apps"].indexOf(sheetName) === -1) return { success: false, message: "Invalid sheet" };
  const targetId = String(id == null ? "" : id).trim();
  if (!targetId) return { success: false, message: "ไม่พบรหัสข้อมูลที่ต้องการเปลี่ยนสถานะ" };
  if (["active", "inactive"].indexOf(String(status).toLowerCase()) === -1) return { success: false, message: "สถานะไม่ถูกต้อง" };
  const ss = getDB();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return { success: false, message: sheetName + " sheet not found" };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบข้อมูลที่ต้องการเปลี่ยนสถานะ" };

  const headers = data[0].map(normalizeHeader_);
  const foundIdCol = findHeaderIndex_(headers, ["id", "ticketid", "รหัส"]);
  const idCol = foundIdCol !== -1 ? foundIdCol : 0;
  const statusCol = headers.indexOf("status") !== -1 ? headers.indexOf("status") : -1;

  if (statusCol === -1) {
    return { success: false, message: "ไม่พบคอลัมน์ Status ใน Sheet " + sheetName };
  }

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]).trim() === targetId) {
      const rowIndex = i + 1;
      sheet.getRange(rowIndex, statusCol + 1).setValue(status);
      recordAdminLog(adminId, `Toggle ${sheetName} Status`, `Changed status of ${sheetName} ID ${targetId} to ${status}`);
      if (sheetName === "News") clearNewsCache_();
      if (sheetName === "Apps") clearAppsCache_();
      return { success: true, message: `เปลี่ยนสถานะเป็น ${status} สำเร็จ` };
    }
  }

  return { success: false, message: "ไม่พบข้อมูลที่ต้องการเปลี่ยนสถานะ" };
}

function handleContactSubmit(payload) {
  const ss = getDB();
  const sheet = ss.getSheetByName("ContactRequest");
  if (!sheet) return { success: false, message: "ContactRequest sheet not found" };

  const id = genId_("REQ");
  // ต้อง Login เท่านั้น: ใช้รหัสพนักงานจาก token (กันการปลอมตัวส่งเรื่องแทนคนอื่น)
  const employeeId = cleanId(payload._sessionId || "").slice(0, 30);
  if (!employeeId || !isUserActive_(employeeId)) {
    return { success: false, code: "AUTH_REQUIRED", message: "กรุณาเข้าสู่ระบบก่อนส่งเรื่อง" };
  }
  const name = String(payload.name || "").trim().slice(0, 100);
  const topic = String(payload.topic || "").trim().slice(0, 200);
  const detail = String(payload.detail || "").trim().slice(0, 2000);
  const createdDate = nowString_();
  const status = "Open";

  if (!employeeId || !topic || !detail) {
    return { success: false, message: "กรุณากรอกข้อมูลให้ครบถ้วน" };
  }

  // จำกัดความถี่การส่งเรื่อง กันสแปม
  const rlCache = CacheService.getScriptCache();
  const rlKey = "contactrl_" + employeeId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
  const rlCount = Number(rlCache.get(rlKey) || 0);
  if (rlCount >= CONTACT_RATE_MAX) {
    return { success: false, message: "ส่งเรื่องบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง" };
  }
  rlCache.put(rlKey, String(rlCount + 1), CONTACT_RATE_WINDOW_SEC);

  ensureSheetHeaders_(sheet, SHEET_HEADERS.ContactRequest);

  // อ่านเฉพาะแถว Header (ไม่อ่านทั้งชีต เพราะ Ticket จะเพิ่มขึ้นเรื่อยๆ และฟังก์ชันนี้ทุกคนเรียกใช้)
  const headers = getHeaderValues_(sheet).map(normalizeHeader_);
  const newRow = new Array(headers.length).fill("");
  headers.forEach((h, idx) => {
    if (h === "id" || h === "ticketid") newRow[idx] = id;
    else if (h === "employeeid") newRow[idx] = employeeId;
    else if (h === "name") newRow[idx] = name;
    else if (h === "topic" || h === "title") newRow[idx] = topic;
    else if (h === "detail" || h === "description") newRow[idx] = detail;
    else if (h === "createddate" || h === "date" || h === "publishdate") newRow[idx] = createdDate;
    else if (h === "status") newRow[idx] = status;
  });
  sheet.appendRow(newRow.map(safeCell_));

  return {
    success: true,
    message: "ส่งข้อมูลแจ้งปัญหา/ติดต่อสอบถามเรียบร้อยแล้ว",
    ticketId: id
  };
}

function getContactRequestsData(params) {
  const ss = getDB();
  const sheet = ss.getSheetByName("ContactRequest");
  if (!sheet) return { success: true, data: [] };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, data: [] };

  const headers = data[0].map(normalizeHeader_);
  const idCol = findHeaderIndex_(headers, ["id", "ticketid", "รหัส"]);
  const empIdCol = findHeaderIndex_(headers, ["employeeid", "empid", "รหัสพนักงาน"]);
  const nameCol = findHeaderIndex_(headers, ["name", "ชื่อ", "ผู้ส่ง"]);
  const topicCol = findHeaderIndex_(headers, ["topic", "หัวข้อ", "เรื่อง", "title"]);
  const detailCol = findHeaderIndex_(headers, ["detail", "description", "รายละเอียด"]);
  const dateCol = findHeaderIndex_(headers, ["createddate", "date", "datetime", "วันที่"]);
  const statusCol = findHeaderIndex_(headers, ["status", "สถานะ"]);

  const resolvedIdCol = idCol !== -1 ? idCol : 0;
  const resolvedEmpIdCol = empIdCol !== -1 ? empIdCol : 1;
  const resolvedNameCol = nameCol !== -1 ? nameCol : 2;
  const resolvedTopicCol = topicCol !== -1 ? topicCol : 3;
  const resolvedDetailCol = detailCol !== -1 ? detailCol : 4;
  const resolvedDateCol = dateCol !== -1 ? dateCol : 5;
  const resolvedStatusCol = statusCol !== -1 ? statusCol : 6;

  const list = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const id = String(row[resolvedIdCol] || "").trim();
    const topic = String(row[resolvedTopicCol] || "").trim();
    if (!id && !topic) continue;

    list.push({
      id: id,
      employeeId: cleanId(row[resolvedEmpIdCol]),
      name: String(row[resolvedNameCol] || ""),
      topic: topic,
      detail: String(row[resolvedDetailCol] || ""),
      createdDate: formatDateString(row[resolvedDateCol]),
      status: String(row[resolvedStatusCol] || "Open")
    });
  }

  list.sort((a, b) => dateValue_(b.createdDate) - dateValue_(a.createdDate));

  return { success: true, data: list };
}

function handleUpdateContactStatus(payload) {
  const id = String(payload.id == null ? "" : payload.id).trim();
  if (!id) return { success: false, message: "ไม่พบรหัสรายการที่ต้องการแก้ไข" };

  const ss = getDB();
  const sheet = ss.getSheetByName("ContactRequest");
  if (!sheet) return { success: false, message: "ContactRequest sheet not found" };

  const newStatus = payload.status || "In Progress";
  if (CONTACT_STATUSES.indexOf(newStatus) === -1) return { success: false, message: "สถานะไม่ถูกต้อง" };
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: false, message: "ไม่พบรายการที่ต้องการแก้ไข" };

  const headers = data[0].map(normalizeHeader_);
  const foundIdCol = findHeaderIndex_(headers, ["id", "ticketid", "รหัส"]);
  const idCol = foundIdCol !== -1 ? foundIdCol : 0;
  const statusCol = headers.indexOf("status") !== -1 ? headers.indexOf("status") : -1;

  if (statusCol === -1) {
    return { success: false, message: "ไม่พบคอลัมน์ Status ใน Sheet ContactRequest" };
  }

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]).trim() === id) {
      const rowIndex = i + 1;
      sheet.getRange(rowIndex, statusCol + 1).setValue(newStatus);
      recordAdminLog(payload.adminId, "Update Contact Status", `Set Contact Request ID ${id} status to ${newStatus}`);
      return { success: true, message: `อัปเดตสถานะเป็น ${newStatus} สำเร็จ` };
    }
  }

  return { success: false, message: "ไม่พบรายการที่ต้องการแก้ไข" };
}

const LOG_READ_LIMIT = 2000; // อ่านเฉพาะแถวล่าสุด กันชีต Log โตแล้วโหลดช้า

function readLastRows_(sheet, maxRows) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];
  const count = Math.min(maxRows, lastRow - 1);
  return sheet.getRange(lastRow - count + 1, 1, count, lastCol).getValues();
}

function getLoginLogsData(params) {
  const sheet = getDB().getSheetByName("LoginLog");
  if (!sheet) return { success: true, data: [] };

  const list = [];
  readLastRows_(sheet, LOG_READ_LIMIT).forEach(row => {
    const dateTime = formatDateString(row[0]);
    const employeeId = cleanId(row[1]);
    if (!dateTime && !employeeId) return;
    list.push({
      dateTime: dateTime,
      employeeId: employeeId,
      name: String(row[2] || ""),
      ip: String(row[3] || ""),
      status: String(row[4] || "")
    });
  });

  list.sort((a, b) => dateValue_(b.dateTime) - dateValue_(a.dateTime));
  if (list.length > 1000) list.length = 1000;
  return { success: true, data: list };
}

function getAdminLogsData(params) {
  const sheet = getDB().getSheetByName("LogAdmin");
  if (!sheet) return { success: true, data: [] };

  const list = [];
  readLastRows_(sheet, LOG_READ_LIMIT).forEach(row => {
    const dateTime = formatDateString(row[0]);
    const adminId = String(row[1] || "").trim();
    if (!dateTime && !adminId) return;
    list.push({
      dateTime: dateTime,
      adminId: adminId,
      action: String(row[2] || ""),
      detail: String(row[3] || "")
    });
  });

  list.sort((a, b) => dateValue_(b.dateTime) - dateValue_(a.dateTime));
  if (list.length > 1000) list.length = 1000;
  return { success: true, data: list };
}

function getDashboardStatsData() {
  const ss = getDB();
  const countRows = (sheetName, onlyActive) => {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) return 0;
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return 0;

    // ไม่ต้องกรองสถานะ: อ่านเฉพาะคอลัมน์แรก (เร็วกว่าอ่านทั้งชีต โดยเฉพาะ LoginLog)
    if (!onlyActive) {
      const firsts = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      let n = 0;
      for (let i = 0; i < firsts.length; i++) {
        const v = firsts[i][0];
        if (v !== null && v !== undefined && String(v).trim() !== "") n++;
      }
      return n;
    }

    const values = sheet.getDataRange().getValues();
    const headers = values[0].map(normalizeHeader_);
    const statusCol = headers.indexOf("status");
    const idCol = findHeaderIndex_(headers, ["id", "employeeid", "ticketid", "รหัส"]);
    const altCol = findHeaderIndex_(headers, ["title", "appname", "name", "topic"]);
    const primaryCol = idCol !== -1 ? idCol : 0;
    let count = 0;
    for (let i = 1; i < values.length; i++) {
      const primaryVal = values[i][primaryCol];
      const altVal = altCol !== -1 ? values[i][altCol] : "";
      const hasPrimary = primaryVal !== null && primaryVal !== undefined && String(primaryVal).trim() !== "";
      const hasAlt = altVal !== null && altVal !== undefined && String(altVal).trim() !== "";
      if (!hasPrimary && !hasAlt) continue;
      if (statusCol !== -1 && String(values[i][statusCol] || "Active").trim().toLowerCase() !== "active") continue;
      count++;
    }
    return count;
  };

  return {
    success: true,
    stats: {
      users: countRows("Users", false),
      news: countRows("News", true),
      apps: countRows("Apps", true),
      contacts: countRows("ContactRequest", false),
      logins: countRows("LoginLog", false)
    }
  };
}

function setupInitialDatabase() {
  const ss = getDB();
  let usersSheet = ss.getSheetByName("Users");
  if (!usersSheet) {
    usersSheet = ss.insertSheet("Users");
    usersSheet.appendRow(SHEET_HEADERS.Users);
    // ข้อมูลตัวอย่างเท่านั้น (PIN เริ่มต้น 1234) — เปลี่ยน PIN และแก้รายชื่อจริงใน Sheet ทันทีหลังติดตั้ง
    usersSheet.appendRow(["10001", "Admin ตัวอย่าง", "งานไอที", "IT Support", "Tasaki", hashPin_("10001", "1234"), "Active", ""]);
    usersSheet.appendRow(["10002", "พนักงาน ตัวอย่าง", "แผนกประกอบแอร์", "พนักงาน", "Tasaki", hashPin_("10002", "1234"), "Active", ""]);
    formatHeaderRow(usersSheet);
  }

  let adminSheet = ss.getSheetByName("Admin");
  if (!adminSheet) {
    adminSheet = ss.insertSheet("Admin");
    adminSheet.appendRow(["EmployeeID", "Name", "Role", "Status"]);
    adminSheet.appendRow(["10001", "Admin ตัวอย่าง", "admin", "Active"]);
    formatHeaderRow(adminSheet);
  }

  let loginLogSheet = ss.getSheetByName("LoginLog");
  if (!loginLogSheet) {
    loginLogSheet = ss.insertSheet("LoginLog");
    loginLogSheet.appendRow(["DateTime", "EmployeeID", "Name", "IP", "Status"]);
    formatHeaderRow(loginLogSheet);
  }

  let logAdminSheet = ss.getSheetByName("LogAdmin");
  if (!logAdminSheet) {
    logAdminSheet = ss.insertSheet("LogAdmin");
    logAdminSheet.appendRow(["DateTime", "AdminID", "Action", "Detail"]);
    formatHeaderRow(logAdminSheet);
  }

  let newsSheet = ss.getSheetByName("News");
  if (!newsSheet) {
    newsSheet = ss.insertSheet("News");
    newsSheet.appendRow(SHEET_HEADERS.News);
    newsSheet.appendRow([
      "N001",
      "ประกาศนโยบายการทำงานแบบ Hybrid Workplace ประจำปี 2026",
      "บริษัทมุ่งมั่นส่งเสริมสมดุลชีวิตและการทำงาน (Work-Life Balance) โดยอนุญาตให้พนักงานสามารถเลือกทำงานแบบ Work from Anywhere ได้สัปดาห์ละ 2 วันตามข้อตกลงของแต่ละแผนก",
      "",
      "https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=1200&q=80",
      "Announcement",
      "Active",
      "2026-11-15"
    ]);
    newsSheet.appendRow([
      "N002",
      "กิจกรรมตรวจสุขภาพประจำปี 2026 สำหรับพนักงานทุกคน",
      "ขอเชิญชวนเพื่อนพนักงานทุกคนเข้ารับการตรวจสุขภาพประจำปี ณ อาคารอเนกประสงค์ ชั้น 2 ในวันที่ 25-27 พฤศจิกายน 2026 ตั้งแต่เวลา 08:30 - 15:00 น. กรุณางดน้ำและอาหารหลัง 20:00 น.",
      "",
      "https://images.unsplash.com/photo-1505751172876-fa1923c5c528?auto=format&fit=crop&w=1200&q=80",
      "Activity",
      "Active",
      "2026-11-10"
    ]);
    newsSheet.appendRow([
      "N003",
      "โครงการปรับปรุงระบบประหยัดพลังงานและความปลอดภัยในโรงงาน",
      "ฝ่ายวิศวกรรมและซ่อมบำรุงจะดำเนินการติดตั้งระบบโซลาร์เซลล์และเซนเซอร์ความปลอดภัยอัจฉริยะในพื้นที่ผลิตโซน B โดยจะเริ่มดำเนินการตั้งแต่วันเสาร์นี้เป็นต้นไป",
      "",
      "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=1200&q=80",
      "Production",
      "Active",
      "2026-11-05"
    ]);
    formatHeaderRow(newsSheet);
  }

  let appsSheet = ss.getSheetByName("Apps");
  if (!appsSheet) {
    appsSheet = ss.insertSheet("Apps");
    appsSheet.appendRow(SHEET_HEADERS.Apps);
    appsSheet.appendRow(["APP01", "ระบบยื่นใบลาออนไลน์ (Leave Request)", "ยื่นขอลาพักร้อน ลาป่วย ตรวจสอบวันลาคงเหลือ", "modules/leave/index.html", "calendar-days", "HR", "Active", "Internal"]);
    appsSheet.appendRow(["APP02", "ระบบจองห้องประชุม (Meeting Rooms)", "จองห้องประชุม ตรวจสอบตารางการใช้ห้องประชุม", "modules/meeting/index.html", "users", "HR", "Active", "Internal"]);
    appsSheet.appendRow(["APP03", "ระบบลงทะเบียนผู้มาติดต่อ (Visitor)", "แจ้งนัดหมายล่วงหน้าและบันทึกผู้เข้าพบ", "modules/visitor/index.html", "shield-check", "Quality", "Active", "Internal"]);
    appsSheet.appendRow(["APP04", "ระบบตรวจสอบคุณภาพ (QA Inspection)", "บันทึกผลตรวจสอบชิ้นงานและสถิติข้อบกพร่อง", "modules/quality/index.html", "clipboard-check", "Quality", "Active", "Internal"]);
    appsSheet.appendRow(["APP05", "Power BI Executive Dashboard", "รายงานวิเคราะห์ยอดขายและผลประกอบการผู้บริหาร", "https://app.powerbi.com", "bar-chart-3", "Dashboard", "Active", "External"]);
    appsSheet.appendRow(["APP06", "ระบบ ERP องค์กร (SAP WebGUI)", "ระบบบริหารจัดการทรัพยากรและการสั่งซื้อ", "https://my-sap-enterprise.com", "database", "Finance", "Active", "External"]);
    appsSheet.appendRow(["APP07", "ระบบ MES ติดตามการผลิต", "Manufacturing Execution System ติดตามไลน์ผลิต Real-time", "https://mes-production.internal", "cog", "Production", "Active", "External"]);
    appsSheet.appendRow(["APP08", "แบบประเมินความพึงพอใจ (Google Form)", "สำรวจความคิดเห็นพนักงานประจำไตรมาส", "https://forms.google.com", "file-text", "External Link", "Active", "External"]);
    formatHeaderRow(appsSheet);
  }

  // 7. ContactRequest
  let contactSheet = ss.getSheetByName("ContactRequest");
  if (!contactSheet) {
    contactSheet = ss.insertSheet("ContactRequest");
    contactSheet.appendRow(["ID", "EmployeeID", "Name", "Topic", "Detail", "CreatedDate", "Status"]);
    contactSheet.appendRow(["REQ001", "10002", "พนักงาน ตัวอย่าง", "ขอสิทธิ์เข้าใช้งานระบบ MES", "ต้องการขอสิทธิ์เข้าใช้งาน MES ในส่วนของ Line 4 กะเช้าครับ", "2026-11-16 09:30:00", "Open"]);
    formatHeaderRow(contactSheet);
  }

  // 8. Videos (YouTube 3 Slots)
  let videosSheet = ss.getSheetByName("Videos");
  if (!videosSheet) {
    videosSheet = ss.insertSheet("Videos");
    videosSheet.appendRow(SHEET_HEADERS.Videos);
    DEFAULT_VIDEOS.forEach(v => videosSheet.appendRow(v));
    formatHeaderRow(videosSheet);
  }

  migrateDatabaseSchema();

  return { success: true, message: "สร้างฐานข้อมูล Google Sheets และใส่ Seed Data เรียบร้อยแล้ว!" };
}

// รันครั้งเดียวจาก Apps Script Editor (เลือกฟังก์ชันนี้ แล้วกด Run) เพื่อแปลง PIN เดิมทั้งชีตเป็น hash ทันที
// ถ้าไม่รัน PIN เดิมของแต่ละคนจะถูกแปลงเองเมื่อเขาเข้าสู่ระบบสำเร็จครั้งถัดไป
function migratePinsToHash() {
  const sheet = getDB().getSheetByName("Users");
  if (!sheet) return { success: false, message: "Users sheet not found" };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, message: "ไม่มีข้อมูลผู้ใช้" };

  const headers = data[0].map(normalizeHeader_);
  const empIdCol = headers.indexOf("employeeid") !== -1 ? headers.indexOf("employeeid") : 0;
  const pinCol = findPinColumn_(headers);
  if (pinCol === -1) return { success: false, message: "ไม่พบคอลัมน์ PIN ใน Sheet Users" };

  let converted = 0;
  for (let i = 1; i < data.length; i++) {
    const id = cleanId(data[i][empIdCol]);
    const pin = cleanId(data[i][pinCol]);
    if (!id || !pin || isHashedPin_(pin) || !/^\d{1,4}$/.test(pin)) continue;
    const normalized = pin.padStart(4, "0");
    sheet.getRange(i + 1, pinCol + 1).setNumberFormat("@").setValue(hashPin_(id, normalized));
    converted++;
  }
  const msg = "แปลง PIN เป็น hash แล้ว " + converted + " บัญชี";
  Logger.log(msg);
  return { success: true, message: msg };
}

function formatHeaderRow(sheet) {
  if (!sheet) return;
  const lastCol = sheet.getLastColumn();
  if (lastCol <= 0) return;
  const header = sheet.getRange(1, 1, 1, lastCol);
  header.setBackground("#004A99");
  header.setFontColor("#FFFFFF");
  header.setFontWeight("bold");
  sheet.setFrozenRows(1);
}

function formatDateString(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, getSheetTz_(), "yyyy-MM-dd HH:mm:ss");
  }
  return String(val);
}

function getConfiguredRetentionMonths_(overrideMonths) {
  const props = PropertiesService.getScriptProperties();
  const raw = overrideMonths !== undefined && overrideMonths !== null && overrideMonths !== ""
    ? overrideMonths
    : (props.getProperty("LOG_RETENTION_MONTHS") || DEFAULT_LOG_RETENTION_MONTHS);
  const n = parseInt(raw, 10);
  if (!isFinite(n) || n < 1) return DEFAULT_LOG_RETENTION_MONTHS;
  return Math.min(n, 36);
}

function getArchiveSpreadsheet_(sourceSS) {
  const archiveId = String(PropertiesService.getScriptProperties().getProperty("ARCHIVE_SPREADSHEET_ID") || "").trim();
  if (archiveId && archiveId !== sourceSS.getId()) {
    try {
      return SpreadsheetApp.openById(archiveId);
    } catch (err) {
      Logger.log("Could not open ARCHIVE_SPREADSHEET_ID (" + archiveId + "), falling back to current spreadsheet: " + err);
    }
  }
  return sourceSS;
}

function getArchiveStatusData() {
  const props = PropertiesService.getScriptProperties();
  const retentionMonths = getConfiguredRetentionMonths_();
  const archiveId = String(props.getProperty("ARCHIVE_SPREADSHEET_ID") || "").trim();
  const lastRun = String(props.getProperty("LAST_LOG_ARCHIVE_AT") || "").trim();
  const lastSummary = String(props.getProperty("LAST_LOG_ARCHIVE_SUMMARY") || "").trim();
  let triggerEnabled = false;
  let triggerError = "";

  try {
    const triggers = ScriptApp.getProjectTriggers();
    triggerEnabled = triggers.some(t => t.getHandlerFunction() === ARCHIVE_TRIGGER_FN);
  } catch (e) {
    triggerError = e.toString();
  }

  return {
    success: true,
    triggerEnabled: triggerEnabled,
    triggerError: triggerError,
    retentionMonths: retentionMonths,
    archiveSpreadsheetId: archiveId,
    lastRun: lastRun,
    lastSummary: lastSummary
  };
}

function archiveSingleLogSheet_(sourceSS, targetSS, sheetName, defaultHeaders, cutoffMs) {
  const sheet = sourceSS.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) {
    return { archived: 0, kept: 0 };
  }

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), defaultHeaders.length);
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headerRow = values[0];
  const headers = headerRow.map(normalizeHeader_);
  const dateCol = findHeaderIndex_(headers, ["datetime", "date", "createddate", "วันที่"]);
  const resolvedDateCol = dateCol !== -1 ? dateCol : 0;

  const oldRows = [];
  const keepRows = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const hasContent = row.some(c => c !== null && c !== undefined && String(c).trim() !== "");
    if (!hasContent) continue;

    const ts = dateValue_(row[resolvedDateCol]);
    if (ts > 0 && ts < cutoffMs) {
      oldRows.push(row);
    } else {
      keepRows.push(row);
    }
  }

  if (oldRows.length === 0) {
    return { archived: 0, kept: keepRows.length };
  }

  const archiveSheetName = sheetName + "_Archive";
  let archiveSheet = targetSS.getSheetByName(archiveSheetName);
  if (!archiveSheet) {
    archiveSheet = targetSS.insertSheet(archiveSheetName);
    archiveSheet.appendRow(headerRow && headerRow.some(v => String(v || "").trim() !== "") ? headerRow : defaultHeaders);
    formatHeaderRow(archiveSheet);
  } else {
    ensureSheetHeaders_(archiveSheet, defaultHeaders);
  }

  const archiveLastRow = archiveSheet.getLastRow();
  const sanitizedOld = oldRows.map(r => r.map(safeCell_));
  archiveSheet.getRange(archiveLastRow + 1, 1, sanitizedOld.length, lastCol).setValues(sanitizedOld);

  // Rewrite kept rows cleanly onto the main sheet
  if (keepRows.length > 0) {
    const sanitizedKeep = keepRows.map(r => r.map(safeCell_));
    sheet.getRange(2, 1, sanitizedKeep.length, lastCol).setValues(sanitizedKeep);
    if (lastRow > 1 + sanitizedKeep.length) {
      sheet.deleteRows(2 + sanitizedKeep.length, lastRow - (1 + sanitizedKeep.length));
    }
  } else {
    sheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
    if (lastRow > 2) {
      sheet.deleteRows(3, lastRow - 2);
    }
  }

  return { archived: oldRows.length, kept: keepRows.length };
}

function archiveOldLogsInternal_(monthsToKeep, adminId) {
  const months = getConfiguredRetentionMonths_(monthsToKeep);
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);
  const cutoffMs = cutoff.getTime();

  const sourceSS = getDB();
  const targetSS = getArchiveSpreadsheet_(sourceSS);

  const loginRes = archiveSingleLogSheet_(sourceSS, targetSS, "LoginLog", SHEET_HEADERS.LoginLog, cutoffMs);
  const adminRes = archiveSingleLogSheet_(sourceSS, targetSS, "LogAdmin", SHEET_HEADERS.LogAdmin, cutoffMs);

  const summary = `Retention ${months}m: LoginLog archived ${loginRes.archived} (kept ${loginRes.kept}), LogAdmin archived ${adminRes.archived} (kept ${adminRes.kept})`;
  const props = PropertiesService.getScriptProperties();
  props.setProperty("LAST_LOG_ARCHIVE_AT", nowString_());
  props.setProperty("LAST_LOG_ARCHIVE_SUMMARY", summary);

  if (loginRes.archived > 0 || adminRes.archived > 0) {
    recordAdminLog(adminId || "SYSTEM", "Archive Logs", summary);
  }

  return {
    success: true,
    retentionMonths: months,
    loginLog: loginRes,
    logAdmin: adminRes,
    summary: summary,
    message: `ย้าย Log เก่ากว่า ${months} เดือนเรียบร้อย (LoginLog: ${loginRes.archived} แถว, LogAdmin: ${adminRes.archived} แถว)`
  };
}

// Entry point สำหรับ Time-driven Trigger รายเดือน
function runMonthlyLogArchive() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return archiveOldLogsInternal_(null, "SYSTEM (Monthly Trigger)");
  } finally {
    lock.releaseLock();
  }
}

function setupMonthlyLogArchiveTrigger(monthsToKeep) {
  const months = getConfiguredRetentionMonths_(monthsToKeep);
  PropertiesService.getScriptProperties().setProperty("LOG_RETENTION_MONTHS", String(months));

  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(t => {
    if (t.getHandlerFunction() === ARCHIVE_TRIGGER_FN) {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger(ARCHIVE_TRIGGER_FN)
    .timeBased()
    .onMonthDay(1)
    .atHour(2)
    .create();

  return {
    success: true,
    triggerEnabled: true,
    retentionMonths: months,
    message: `เปิดใช้งาน Auto-Archive รายเดือนเรียบร้อย (ทุกวันที่ 1 เวลา 02:00 น., เก็บ Log ล่าสุด ${months} เดือน)`
  };
}

function removeLogArchiveTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  triggers.forEach(t => {
    if (t.getHandlerFunction() === ARCHIVE_TRIGGER_FN) {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  return {
    success: true,
    triggerEnabled: false,
    removed: removed,
    message: "ปิดใช้งาน Auto-Archive รายเดือนเรียบร้อยแล้ว"
  };
}

function handleArchiveLogsNow(payload) {
  const months = getConfiguredRetentionMonths_(payload.months);
  return archiveOldLogsInternal_(months, payload.adminId);
}

function handleToggleArchiveTrigger(payload) {
  const enable = Boolean(payload.enable);
  const months = getConfiguredRetentionMonths_(payload.months);
  try {
    const res = enable ? setupMonthlyLogArchiveTrigger(months) : removeLogArchiveTrigger();
    recordAdminLog(payload.adminId, enable ? "Enable Auto-Archive" : "Disable Auto-Archive", res.message);
    return Object.assign(getArchiveStatusData(), { message: res.message });
  } catch (err) {
    return {
      success: false,
      message: "ไม่สามารถตั้งค่า Trigger ผ่าน Web App ได้ (กรุณารันฟังก์ชัน setupMonthlyLogArchiveTrigger จาก Apps Script Editor หนึ่งครั้งเพื่ออนุญาตสิทธิ์ Trigger): " + err.toString()
    };
  }
}
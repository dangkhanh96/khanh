/**
 * Golden Gate Medical Supplier JSC — Background Service Worker (Manifest V3)
 * Chạy 100% bằng code thuần trên Chrome (0 Token AI, miễn phí mãi mãi).
 */

importScripts("matcher.js");

const SEARCH_URL = "https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index";
const DEFAULT_SHEET_URL = "https://docs.google.com/spreadsheets/d/10OF0ZAdc8Sn_qq8lxtBenq6MXzZgfdsScZ3xiVzbTRk/edit";
const ALARM_NAME = "gg_tender_scan_alarm";
const STARTUP_ALARM_NAME = "gg_tender_startup_alarm";
const CLEANUP_ALARM_NAME = "gg_tender_cleanup_alarm";

const DEFAULT_SETTINGS = {
  webAppUrl: "",
  secretKey: "GOLDENGATE2026",
  sheetUrl: DEFAULT_SHEET_URL,
  autoEnabled: true,
  intervalMinutes: "daily_8_14",
  businessHoursOnly: false,
  lookbackDays: 2,
  includeGroupMatches: true,
  maxDetailsPerScan: 25
};

let isScanning = false;

function formatDateVN(dateObj) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).formatToParts(dateObj);
  const d = parts.find((p) => p.type === "day").value;
  const m = parts.find((p) => p.type === "month").value;
  const y = parts.find((p) => p.type === "year").value;
  return `${d}/${m}/${y}`;
}

function formatDateTimeVN(dateObj) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false
  }).formatToParts(dateObj);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("hour")}:${get("minute")} ${get("day")}/${get("month")}/${get("year")}`;
}

function isVietnamBusinessHours(dateObj = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(dateObj);
  const weekday = parts.find((p) => p.type === "weekday").value;
  const hour = Number(parts.find((p) => p.type === "hour").value);
  const minute = Number(parts.find((p) => p.type === "minute").value);
  if (weekday === "Sat" || weekday === "Sun") return false;
  const totalMin = hour * 60 + minute;
  return totalMin >= 7 * 60 + 15 && totalMin <= 18 * 60 + 30;
}

async function getSettings() {
  const data = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
}

async function appendLog(message, statusOverride, lastScannedAt) {
  const now = formatDateTimeVN(new Date());
  const data = await chrome.storage.local.get(["logs", "scanState"]);
  const logs = Array.isArray(data.logs) ? data.logs : [];
  logs.unshift(`[${now}] ${message}`);
  const trimmed = logs.slice(0, 60);
  const nextState = {
    ...(data.scanState || {}),
    lastMessage: message,
    updatedAt: now
  };
  if (statusOverride) nextState.status = statusOverride;
  if (lastScannedAt) nextState.lastScannedAt = lastScannedAt;
  await chrome.storage.local.set({ logs: trimmed, scanState: nextState });
}

async function updateBadgeCount(matchedList) {
  let list = matchedList;
  if (!Array.isArray(list)) {
    const data = await chrome.storage.local.get(["localMatchedTenders"]);
    list = Array.isArray(data.localMatchedTenders) ? data.localMatchedTenders : [];
  }
  const newCount = list.filter((t) => t && t.isNew).length;
  try {
    if (newCount > 0) {
      await chrome.action.setBadgeBackgroundColor({ color: "#D93025" });
      await chrome.action.setBadgeText({ text: String(newCount > 99 ? "99+" : newCount) });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }
  } catch (_) {}
}

async function notifyMatchedTenderImmediately(tender) {
  const notifId = `gg_match_${tender.code}_${Date.now()}`;
  const iconUrl = chrome.runtime.getURL("icon128.png");
  const levelTag = tender.matchLevel === "Khớp chính xác" ? "KHỚP CHÍNH XÁC" : "KHỚP NHÓM HÀNG";
  const shortItems = String(tender.matchedItems || tender.title || "").slice(0, 140);
  try {
    const prevMapData = await chrome.storage.local.get("notifUrlMap");
    const map = prevMapData.notifUrlMap && typeof prevMapData.notifUrlMap === "object" ? prevMapData.notifUrlMap : {};
    map[notifId] = tender.url || chrome.runtime.getURL("dashboard.html");
    const keys = Object.keys(map);
    if (keys.length > 40) {
      for (const k of keys.slice(0, keys.length - 40)) delete map[k];
    }
    await chrome.storage.local.set({ notifUrlMap: map });

    await chrome.notifications.create(notifId, {
      type: "basic",
      iconUrl,
      title: `🔔 ${levelTag}: ${tender.hospital || tender.code}`,
      message: `[${tender.code}] ${shortItems}`,
      priority: 2,
      requireInteraction: true
    });
  } catch (_) {}
}

function getNextFixedSlotVN(now = new Date()) {
  // Tính giờ Việt Nam (UTC+7 cố định, không đổi giờ mùa hè)
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const y = vn.getUTCFullYear();
  const m = vn.getUTCMonth();
  const d = vn.getUTCDate();
  const curMin = vn.getUTCHours() * 60 + vn.getUTCMinutes();

  let targetY = y, targetM = m, targetD = d, targetHour = 8;
  // Thêm biên 1 phút để tránh lặp lại đúng phút vừa chạy
  if (curMin < 8 * 60 - 1) {
    targetHour = 8;
  } else if (curMin < 14 * 60 - 1) {
    targetHour = 14;
  } else {
    const tomorrow = new Date(Date.UTC(y, m, d + 1));
    targetY = tomorrow.getUTCFullYear();
    targetM = tomorrow.getUTCMonth();
    targetD = tomorrow.getUTCDate();
    targetHour = 8;
  }

  const whenMs = Date.UTC(targetY, targetM, targetD, targetHour - 7, 0, 0);
  const pad = (n) => String(n).padStart(2, "0");
  const label = `${pad(targetHour)}:00 ${pad(targetD)}/${pad(targetM + 1)}/${targetY}`;
  return { whenMs, label };
}

async function syncAlarm(silent = false) {
  const s = await getSettings();
  await chrome.alarms.clear(ALARM_NAME);
  if (s.autoEnabled) {
    if (!s.intervalMinutes || s.intervalMinutes === "daily_8_14") {
      const next = getNextFixedSlotVN(new Date());
      chrome.alarms.create(ALARM_NAME, { when: next.whenMs });
      if (!silent) {
        await appendLog(`Đã bật lịch quét tự động 2 lần/ngày (08:00 & 14:00) — lượt kế tiếp: ${next.label}.`, "idle");
      }
    } else {
      const mins = Math.max(5, Number(s.intervalMinutes) || 15);
      chrome.alarms.create(ALARM_NAME, { periodInMinutes: mins });
      if (!silent) {
        await appendLog(`Đã bật tự động quét ngầm mỗi ${mins} phút${s.businessHoursOnly ? " (07:15–18:30, T2–T6)" : " (khi mở Chrome)"}.`, "idle");
      }
    }
  } else if (!silent) {
    await appendLog("Đã tắt lịch quét tự động.", "idle");
  }
}

const swSleep = (ms) => new Promise((r) => setTimeout(r, ms));

function validateWebAppUrl(rawUrl) {
  const u = String(rawUrl || "").trim();
  if (!u) return "";
  if (u.includes("docs.google.com/spreadsheets")) {
    throw new Error("Bạn đang dán nhầm link Google Sheet! Hãy dán link Web App Apps Script (https://script.google.com/macros/s/.../exec).");
  }
  if (u.endsWith("/dev")) {
    throw new Error("URL kết thúc bằng /dev không dùng được — hãy dùng link kết thúc bằng /exec từ mục Triển khai (Deploy).");
  }
  return u;
}

async function fetchWithRetry(url, options) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await swSleep(1500);
    }
  }
  throw lastErr;
}

function parseAppsScriptJson(text, status) {
  try {
    return JSON.parse(text);
  } catch (_) {
    const trimmed = String(text || "").trim().slice(0, 120).toLowerCase();
    if (trimmed.includes("<html") || trimmed.includes("<!doctype") || trimmed.includes("accounts.google.com")) {
      throw new Error(`Apps Script trả về trang HTML/đăng nhập (HTTP ${status}). Hãy đặt quyền 'Ai có quyền truy cập' là 'Bất kỳ ai (Anyone)' và triển khai phiên bản mới.`);
    }
    throw new Error(`Phản hồi Apps Script không hợp lệ (HTTP ${status}).`);
  }
}

async function fetchSheetConfig(settings) {
  const baseUrl = validateWebAppUrl(settings.webAppUrl);
  const url = `${baseUrl}?action=config&secret=${encodeURIComponent(settings.secretKey)}`;
  const res = await fetchWithRetry(url, { method: "GET", redirect: "follow" });
  const text = await res.text();
  const json = parseAppsScriptJson(text, res.status);
  if (!json.ok) {
    throw new Error(json.error || "Không đọc được cấu hình từ Google Sheets.");
  }
  return json;
}

async function pushResultsToSheet(settings, payload) {
  const baseUrl = validateWebAppUrl(settings.webAppUrl);
  const res = await fetchWithRetry(baseUrl, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      secret: settings.secretKey,
      ...payload
    })
  });
  const text = await res.text();
  const json = parseAppsScriptJson(text, res.status);
  if (!json.ok) {
    throw new Error(json.error || "Ghi Google Sheets thất bại.");
  }
  return json;
}

function waitForTabComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve(ok);
    };
    const listener = (updatedId, info) => {
      if (updatedId === tabId && info.status === "complete") {
        finish(true);
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    const timer = setTimeout(() => finish(false), timeoutMs);
    // Kiểm tra ngay xem tab đã tải xong sẵn chưa (tránh bỏ lỡ event complete)
    chrome.tabs.get(tabId).then((t) => {
      if (t && t.status === "complete" && t.url && !t.url.startsWith("about:")) {
        finish(true);
      }
    }).catch(() => {});
  });
}

async function ensureContentScriptReady(tabId) {
  for (let i = 0; i < 20; i++) {
    try {
      const pong = await chrome.tabs.sendMessage(tabId, { action: "PING" });
      if (pong && pong.ok) return true;
    } catch (_) {
      if (i === 1 || i === 6) {
        try {
          await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
        } catch (__) {}
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Không kết nối được với tab muasamcong.mof.gov.vn.");
}

async function navigateAndPing(tabId, url) {
  const navDone = new Promise((resolve) => {
    let sawLoading = false;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve(true);
    };
    const listener = (updatedId, info) => {
      if (updatedId !== tabId) return;
      if (info.status === "loading") sawLoading = true;
      if (info.status === "complete" && sawLoading) finish();
    };
    chrome.tabs.onUpdated.addListener(listener);
    const timer = setTimeout(finish, 20000);
  });
  await chrome.tabs.update(tabId, { url });
  await navDone;
  await ensureContentScriptReady(tabId);
  return true;
}

function waitForPossibleNavigation(tabId, timeoutMs = 10000) {
  return new Promise((resolve) => {
    let sawLoading = false;
    let done = false;
    const finish = (navigated) => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(loadingCheckTimer);
      clearTimeout(maxTimer);
      resolve(navigated);
    };
    const listener = (updatedId, info) => {
      if (updatedId !== tabId) return;
      if (info.status === "loading") {
        sawLoading = true;
      } else if (info.status === "complete" && sawLoading) {
        finish(true);
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    const loadingCheckTimer = setTimeout(() => {
      if (!sawLoading) finish(false);
    }, 1800);
    const maxTimer = setTimeout(() => finish(sawLoading), timeoutMs);
  });
}

function waitForNewViewerTab(openerTabId, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (tab) => {
      if (done) return;
      done = true;
      chrome.tabs.onCreated.removeListener(onCreated);
      clearTimeout(timer);
      resolve(tab || null);
    };
    const onCreated = (tab) => {
      if (tab && (tab.openerTabId === openerTabId || String(tab.pendingUrl || tab.url || "").includes("contractorfe/viewer"))) {
        finish(tab);
      }
    };
    chrome.tabs.onCreated.addListener(onCreated);
    const timer = setTimeout(() => finish(null), timeoutMs);
  });
}

function parseDateVN(str) {
  const m = String(str || "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]) - 1;
  const year = Number(m[3]);
  return new Date(Date.UTC(year, month, day));
}

function isWithinLookbackDays(publishDateStr, lookbackDays) {
  const parsed = parseDateVN(publishDateStr);
  if (!parsed) return true; // Nếu thẻ chưa ghi ngày, cho qua để kiểm tra ở trang chi tiết
  const nowParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).formatToParts(new Date());
  const d = Number(nowParts.find((p) => p.type === "day").value);
  const m = Number(nowParts.find((p) => p.type === "month").value) - 1;
  const y = Number(nowParts.find((p) => p.type === "year").value);
  const todayUtc = Date.UTC(y, m, d);
  const cutoffUtc = todayUtc - (Number(lookbackDays) || 2) * 24 * 60 * 60 * 1000;
  return parsed.getTime() >= cutoffUtc;
}

function isExpiredCloseDate(closeDateStr) {
  const raw = String(closeDateStr || "").trim();
  // KHLCNT chỉ có ngày phê duyệt (trong quá khứ), không phải hạn đóng thầu
  if (!raw || raw.includes("KHLCNT") || raw.includes("Phê duyệt")) return false;
  // YCBG thường ghi dạng "từ ngày 23/12/2026 đến trước ngày 02/01/2027" → phải lấy ngày CUỐI CÙNG (hạn kết thúc)
  const allDates = [...raw.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g)];
  if (!allDates.length) return false;
  const dm = allDates[allDates.length - 1];
  const day = Number(dm[1]);
  const month = Number(dm[2]) - 1;
  const year = Number(dm[3]);
  const tail = raw.slice(dm.index);
  const tm = tail.match(/(\d{1,2}):(\d{2})/) || (allDates.length === 1 ? raw.match(/(\d{1,2}):(\d{2})/) : null);
  const hour = tm ? Number(tm[1]) : 23;
  const minute = tm ? Number(tm[2]) : 59;
  // Convert Vietnam time (UTC+7) to epoch ms
  const closeUtcMs = Date.UTC(year, month, day, hour - 7, minute);
  return closeUtcMs < Date.now();
}

function buildSearchPasses(products) {
  // Các cụm từ khóa sạch (1 cụm/lượt, không dấu ngoặc kép/phẩy) chạy trực tiếp trên Thanh Tìm Kiếm Nhanh
  const passes = [
    // Nhóm ưu tiên cao (priority: 1) — tìm thẳng chuyên khoa Ngoại thần kinh / Sọ não / Dẫn lưu / ICP / Cột sống
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: ngoại thần kinh", keyword: "ngoại thần kinh", priority: 1 },
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: dịch não tủy", keyword: "dịch não tủy", priority: 1 },
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: vá sọ", keyword: "vá sọ", priority: 1 },
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: lưới titan", keyword: "lưới titan", priority: 1 },
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: áp lực nội sọ", keyword: "áp lực nội sọ", priority: 1 },
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: cột sống", keyword: "cột sống", priority: 1 },
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: hàm mặt", keyword: "hàm mặt", priority: 1 },
    { radioMode: "YCBG", noticeType: "Yêu cầu báo giá", label: "YCBG: ngoại thần kinh", keyword: "ngoại thần kinh", priority: 1 },
    { radioMode: "YCBG", noticeType: "Yêu cầu báo giá", label: "YCBG: cột sống", keyword: "cột sống", priority: 1 },
    { radioMode: "YCBG", noticeType: "Yêu cầu báo giá", label: "YCBG: dịch não tủy", keyword: "dịch não tủy", priority: 1 },
    { radioMode: "YCBG", noticeType: "Yêu cầu báo giá", label: "YCBG: vá sọ", keyword: "vá sọ", priority: 1 },
    { radioMode: "YCBG", noticeType: "Yêu cầu báo giá", label: "YCBG: hàm mặt", keyword: "hàm mặt", priority: 1 },
    // Nhóm quét rộng (priority: 2) — E-TBMT & YCBG soi chi tiết webform/bảng hàng hóa
    { radioMode: "ETBMT", noticeType: "E-TBMT", label: "E-TBMT: vật tư y tế", keyword: "vật tư y tế", priority: 2 },
    { radioMode: "CGTTRG", noticeType: "E-TBMT", label: "CGTTRG: vật tư y tế", keyword: "vật tư y tế", priority: 2 },
    { radioMode: "YCBG", noticeType: "Yêu cầu báo giá", label: "YCBG: vật tư y tế", keyword: "vật tư y tế", priority: 2 }
  ];

  // Nếu người dùng tự thêm sản phẩm mới trong DanhMucSanPham trên Sheet
  const defaultNames = new Set(DEFAULT_GOLDEN_GATE_PRODUCTS.map((p) => normalizeVN(p.name)));
  for (const p of (products || [])) {
    if (defaultNames.has(normalizeVN(p.name))) continue;
    const firstKw = (p.keywords || [])[0];
    if (firstKw) {
      passes.unshift({
        radioMode: "ETBMT",
        noticeType: "E-TBMT",
        label: `E-TBMT: ${firstKw}`,
        keyword: firstKw,
        priority: 1
      });
    }
  }
  return passes;
}

async function closeScanResources(scanWindowId, tabId) {
  if (scanWindowId !== null && scanWindowId !== undefined) {
    try {
      const win = await chrome.windows.get(scanWindowId, { populate: true });
      if (win && Array.isArray(win.tabs)) {
        for (const t of win.tabs) {
          if (t && t.id) {
            try { await chrome.tabs.remove(t.id); } catch (_) {}
          }
        }
      }
    } catch (_) {}
    try { await chrome.windows.remove(scanWindowId); } catch (_) {}
  }
  if (tabId !== null && tabId !== undefined) {
    try { await chrome.tabs.remove(tabId); } catch (_) {}
  }
  try {
    await chrome.storage.local.remove(["activeScanWindowId", "activeScanTabId"]);
  } catch (_) {}
}

async function cleanupOrphanScanWindows() {
  if (isScanning) return false;
  try {
    const data = await chrome.storage.local.get(["activeScanWindowId", "activeScanTabId"]);
    const winId = data.activeScanWindowId ?? null;
    const tId = data.activeScanTabId ?? null;
    if (winId !== null || tId !== null) {
      await closeScanResources(winId, tId);
      return true;
    }
  } catch (_) {}
  return false;
}

async function createScanTab() {
  // 1. Tạo cửa sổ normal tách biệt kích thước desktop (1366x820, không chiếm focus) rồi thu nhỏ ngay
  // Quan trọng: dùng type "normal" (KHÔNG dùng "popup") để khi mở tab Mẫu 01B PDF viewer,
  // tab con đó mở bên trong chính cửa sổ ngầm này chứ TUYỆT ĐỐI không nhảy sang cửa sổ làm việc của người dùng!
  let result = null;
  try {
    const win = await chrome.windows.create({
      url: "about:blank",
      type: "normal",
      width: 1366,
      height: 820,
      focused: false
    });
    if (win && win.id && win.tabs && win.tabs[0]) {
      try {
        await chrome.windows.update(win.id, { state: "minimized" });
      } catch (_) {}
      result = { tabId: win.tabs[0].id, scanWindowId: win.id };
    }
  } catch (_) {}

  // 2. Fallback: Tạo trực tiếp cửa sổ thu nhỏ
  if (!result) {
    const win = await chrome.windows.create({
      url: "about:blank",
      type: "normal",
      state: "minimized"
    });
    if (win && win.id && win.tabs && win.tabs[0]) {
      result = { tabId: win.tabs[0].id, scanWindowId: win.id };
    }
  }

  if (!result) {
    throw new Error("Không thể tạo cửa sổ quét ngầm trên Chrome.");
  }

  // Lưu ngay ID cửa sổ/tab quét vào storage + hẹn giờ dọn phòng trường hợp Service Worker bị Chrome ngắt giữa chừng
  await chrome.storage.local.set({
    activeScanWindowId: result.scanWindowId,
    activeScanTabId: result.tabId
  });
  chrome.alarms.create(CLEANUP_ALARM_NAME, { when: Date.now() + 10 * 60 * 1000 });
  return result;
}

/**
 * Đọc trực tiếp toàn bộ trang PDF Mẫu 01B / Webform qua PDFDocumentProxy (world: MAIN).
 * Hỗ trợ cả window.PDFViewerApplication lẫn Angular ng2-pdf-viewer (<pdf-viewer>.__ngContext__).
 * KHÔNG phụ thuộc render DOM / cuộn trang nên đọc được tới 2.500 trang ngay cả khi cửa sổ đang thu nhỏ.
 */
async function extractPdfViaMainWorld(viewerTabId, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: viewerTabId, allFrames: true },
        world: "MAIN",
        func: async () => {
          let doc = null;
          let method = "";

          // 1. PDF.js chuẩn (window.PDFViewerApplication)
          if (window.PDFViewerApplication && window.PDFViewerApplication.pdfDocument) {
            doc = window.PDFViewerApplication.pdfDocument;
            method = "pdfjs-app";
          }

          // 2. Angular ng2-pdf-viewer (<pdf-viewer>.__ngContext__) trên egp/contractorfe/viewer
          if (!doc) {
            const pdfEl = document.querySelector("pdf-viewer, ng2-pdf-viewer");
            const ctx = pdfEl && pdfEl.__ngContext__;
            if (Array.isArray(ctx)) {
              for (const item of ctx) {
                if (!item || typeof item !== "object") continue;
                if (typeof item.getPage === "function" && typeof item.numPages === "number") {
                  doc = item;
                  method = "ng2-pdf-direct";
                  break;
                }
                for (const key of Object.keys(item)) {
                  const val = item[key];
                  if (val && typeof val === "object" && typeof val.getPage === "function" && typeof val.numPages === "number") {
                    doc = val;
                    method = "ng2-pdf-prop";
                    break;
                  }
                }
                if (doc) break;
              }
            }
          }

          if (!doc || !doc.numPages) {
            return { ready: false };
          }

          const totalPages = doc.numPages || 0;
          const maxPages = Math.min(totalPages, 2500);
          let combined = "";
          const lines = [];
          const extractStart = Date.now();
          const BATCH = 20;

          for (let startP = 1; startP <= maxPages; startP += BATCH) {
            if (Date.now() - extractStart > 40000) break;
            const batchNums = [];
            for (let p = startP; p < startP + BATCH && p <= maxPages; p++) batchNums.push(p);
            const batchTexts = await Promise.all(
              batchNums.map(async (p) => {
                try {
                  const page = await doc.getPage(p);
                  const tc = await page.getTextContent();
                  return (tc.items || [])
                    .map((it) => (it && typeof it.str === "string" ? it.str : ""))
                    .join(" ")
                    .replace(/\s+/g, " ")
                    .trim();
                } catch (_) {
                  return "";
                }
              })
            );
            for (const pageText of batchTexts) {
              if (!pageText) continue;
              if (combined.length < 1500000) {
                combined += "\n" + pageText;
              }
              const ppChunks = pageText.split(/(?=\bPP\d{8,12}\b)/g);
              if (ppChunks.length > 1) {
                for (const ch of ppChunks) {
                  const clean = ch.replace(/\s+/g, " ").trim();
                  if (clean.length > 10 && lines.length < 4000) lines.push(clean.slice(0, 220));
                }
              } else if (pageText.length > 15 && lines.length < 4000) {
                lines.push(pageText.slice(0, 220));
              }
            }
          }
          return {
            ready: true,
            ok: true,
            text: combined,
            lines,
            totalPages,
            method
          };
        }
      });

      for (const frameRes of (results || [])) {
        if (frameRes && frameRes.result && frameRes.result.ready) {
          return frameRes.result;
        }
      }
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 800));
  }
  return { ok: false };
}

async function runFullScan(options = {}) {
  if (isScanning) {
    return { ok: false, error: "Đang có lượt quét chạy, vui lòng đợi xong." };
  }

  // Dọn sạch bất kỳ cửa sổ/tab quét nào còn sót từ lượt trước (nếu Service Worker từng bị ngủ đột ngột)
  await cleanupOrphanScanWindows();

  const settings = await getSettings();

  if (options.fromAlarm && settings.businessHoursOnly && !isVietnamBusinessHours()) {
    return { ok: true, skipped: "Ngoài giờ hành chính" };
  }

  isScanning = true;
  let tabId = null;
  let scanWindowId = null;
  // Giữ Service Worker sống suốt quá trình quét (tránh bị Chrome tự ngắt sau 30s khiến finally không chạy để đóng tab!)
  const keepAliveTimer = setInterval(() => {
    try { chrome.runtime.getPlatformInfo(() => {}); } catch (_) {}
  }, 20000);

  try {
    const lookback = Number(options.lookbackDays || settings.lookbackDays || 2);
    const today = new Date();
    const startObj = new Date(today.getTime() - lookback * 24 * 60 * 60 * 1000);
    const startDate = formatDateVN(startObj);
    const endDate = formatDateVN(today);
    const scannedAt = formatDateTimeVN(today);

    await appendLog(`Bắt đầu quét ngầm (${startDate} – ${endDate})...`, "running");

    // 1. Đọc danh mục sản phẩm & mã đã kiểm tra
    const localData = await chrome.storage.local.get(["localCheckedCodes", "localMatchedTenders"]);
    const checkedSet = new Set(Array.isArray(localData.localCheckedCodes) ? localData.localCheckedCodes : []);
    let products = DEFAULT_GOLDEN_GATE_PRODUCTS;

    if (settings.webAppUrl) {
      try {
        const config = await fetchSheetConfig(settings);
        if (config.products && config.products.length > 0) products = config.products;
        for (const c of (config.checkedCodes || [])) checkedSet.add(c);
        await appendLog(`Đồng bộ Sheet OK: ${products.length} sản phẩm, ${checkedSet.size} mã đã kiểm tra.`);
      } catch (sheetErr) {
        await appendLog(`Không đọc được Sheet (${sheetErr.message}) — dùng sẵn 14 sản phẩm Golden Gate.`);
      }
    } else {
      await appendLog(`Chế độ độc lập: dùng sẵn ${products.length} sản phẩm Golden Gate (${checkedSet.size} mã đã kiểm tra).`);
    }

    // 2. Mở 1 cửa sổ thu nhỏ chạy hoàn toàn dưới nền (tránh lỗi "No current window" và lỗi kết hợp state:minimized + focused:false)
    const scanTarget = await createScanTab();
    tabId = scanTarget.tabId;
    scanWindowId = scanTarget.scanWindowId;
    await navigateAndPing(tabId, SEARCH_URL);

    const passes = buildSearchPasses(products);
    const candidateMap = new Map();

    // Helper chạy hoàn toàn bằng timer của Service Worker (KHÔNG bị Chrome bóp 60s khi cửa sổ thu nhỏ!)
    const submitQuickSearchWithPolling = async (pass) => {
      let lastRes = null;
      const deadline = Date.now() + 9000;
      while (Date.now() < deadline) {
        await ensureContentScriptReady(tabId);
        lastRes = await chrome.tabs.sendMessage(tabId, {
          action: "FILL_AND_SUBMIT_QUICK_SEARCH",
          payload: { radioMode: pass.radioMode, keyword: pass.keyword }
        });
        if (lastRes && lastRes.ok) return lastRes;
        if (!lastRes || !lastRes.retryable) break;
        await swSleep(450);
      }
      return lastRes;
    };

    const waitResultsFromSW = async (prevSig) => {
      await swSleep(1100);
      const deadline = Date.now() + 9500;
      let lastState = null;
      while (Date.now() < deadline) {
        try {
          lastState = await chrome.tabs.sendMessage(tabId, { action: "CHECK_PAGE_STATE" });
          if (lastState && lastState.ok && !lastState.hasSpinners) {
            if (lastState.isEmpty) break;
            if (lastState.cardSignature && (!prevSig || lastState.cardSignature !== prevSig)) {
              break;
            }
          }
        } catch (_) {}
        await swSleep(450);
      }
      // Chuyển sang 50 bản ghi/trang nếu cần và đợi tải xong bằng timer của Service Worker
      if (lastState && !lastState.isEmpty && lastState.cardsCount >= 10 && !lastState.isPageSize50) {
        try {
          const psRes = await chrome.tabs.sendMessage(tabId, { action: "SET_PAGE_SIZE_50" });
          if (psRes && psRes.changed) {
            await swSleep(1300);
            const psDeadline = Date.now() + 7000;
            while (Date.now() < psDeadline) {
              const st = await chrome.tabs.sendMessage(tabId, { action: "CHECK_PAGE_STATE" });
              if (st && !st.hasSpinners) break;
              await swSleep(400);
            }
          }
        } catch (_) {}
      }
    };

    for (let i = 0; i < passes.length; i++) {
      const pass = passes[i];
      await appendLog(`Đang tìm [${i + 1}/${passes.length}] ${pass.label}...`);
      try {
        let submitRes = await submitQuickSearchWithPolling(pass);

        if (!submitRes || !submitRes.ok) {
          // Tự động nạp lại trang chủ tìm kiếm và thử lại 1 lần (tránh lỗi trang Error tạm thời của muasamcong)
          await navigateAndPing(tabId, SEARCH_URL);
          await swSleep(700);
          submitRes = await submitQuickSearchWithPolling(pass);
        }

        if (!submitRes || !submitRes.ok) {
          await appendLog(`Bỏ qua ${pass.label}: ${(submitRes && submitRes.error) || "Không tìm thấy thanh tìm kiếm"}`);
          await navigateAndPing(tabId, SEARCH_URL);
          continue;
        }

        await waitResultsFromSW(submitRes.prevCardSignature || "");
        await ensureContentScriptReady(tabId);

        const searchRes = await chrome.tabs.sendMessage(tabId, {
          action: "EXTRACT_RESULTS_SYNC",
          payload: { noticeType: pass.noticeType }
        });

        let addedThisPass = 0;
        let skippedOld = 0;
        let skippedNonMed = 0;

        if (searchRes && searchRes.ok && Array.isArray(searchRes.items)) {
          for (const item of searchRes.items) {
            if (!item.code || checkedSet.has(item.code) || candidateMap.has(item.code)) {
              continue;
            }
            if (!isWithinLookbackDays(item.publishDate, lookback) || (pass.noticeType !== "KHLCNT" && isExpiredCloseDate(item.closeDate))) {
              skippedOld++;
              continue;
            }
            if (!isLocationFromQuangTriSouthward(item.location, item.hospital)) {
              continue;
            }
            if ((item.hospital || item.title) && !isHealthcareContext(item.hospital, item.title, "")) {
              skippedNonMed++;
              continue;
            }
            candidateMap.set(item.code, {
              ...item,
              type: pass.noticeType,
              priority: pass.priority
            });
            addedThisPass++;
          }
          await appendLog(`${pass.label}: thấy ${searchRes.totalExtracted} thẻ → giữ ${addedThisPass} gói Y TẾ mới (bỏ ${skippedOld} cũ, ${skippedNonMed} ngoài ngành).`);
        }
      } catch (passErr) {
        await appendLog(`Lỗi nhẹ ở ${pass.label}: ${passErr.message || passErr}`);
        try { await navigateAndPing(tabId, SEARCH_URL); } catch (_) {}
      }
    }

    const matchedTenders = [];
    const newTenders = [];
    const checkedTenders = [];
    const prevMatched = Array.isArray(localData.localMatchedTenders) ? localData.localMatchedTenders : [];
    const prevCodes = new Set(prevMatched.map((t) => t.code));
    let liveMatched = [...prevMatched];
    const uniqueNewLocal = [];

    // Ưu tiên soi E-TBMT & YCBG trúng từ khóa chuyên khoa (priority 1) TRƯỚC gói chung (priority 2)
    const detailCandidates = Array.from(candidateMap.values())
      .sort((a, b) => (a.priority || 2) - (b.priority || 2));
    const candidates = detailCandidates.slice(0, settings.maxDetailsPerScan || 30);
    await appendLog(`Tổng cộng ${candidates.length} gói E-TBMT / YCBG mới cần mở soi chi tiết biểu mẫu webform / bảng hàng...`);

    // 3. Mở trang chi tiết + đọc toàn bộ biểu mẫu webform / bảng hàng của từng gói E-TBMT & YCBG mới
    for (let idx = 0; idx < candidates.length; idx++) {
      const c = candidates[idx];
      await appendLog(`Đang soi (${idx + 1}/${candidates.length}): ${c.code} – ${c.hospital || c.title.slice(0, 45)}`);

      let detailText = "";
      let itemRows = [];
      let enriched = { ...c };

      try {
        await navigateAndPing(tabId, c.url);
        const viewerTabPromise = waitForNewViewerTab(tabId, 9000);
        const detail = await chrome.tabs.sendMessage(tabId, { action: "INSPECT_DETAIL" });

        if (detail && detail.ok) {
          detailText = detail.fullText || "";
          itemRows = detail.itemRows || [];
          if (!enriched.location && detail.location) enriched.location = detail.location;
          if (!enriched.hospital && detail.hospital) enriched.hospital = detail.hospital;
          if (!enriched.closeDate && detail.closeDate) enriched.closeDate = detail.closeDate;
          if (!enriched.publishDate && detail.publishDate) enriched.publishDate = detail.publishDate;

          // Nếu là E-TBMT đã mở tab popup "1.5 Biểu mẫu mời thầu" (Mẫu 01B - Phạm vi cung cấp hàng hóa)
          if (detail.triggeredViewerPopup) {
            let viewerTab = await viewerTabPromise;
            if (!viewerTab) {
              const viewerTabs = await chrome.tabs.query({ url: "*://muasamcong.mof.gov.vn/egp/contractorfe/viewer*" });
              if (viewerTabs && viewerTabs.length > 0) viewerTab = viewerTabs[viewerTabs.length - 1];
            }
            if (viewerTab && viewerTab.id) {
              try {
                await waitForTabComplete(viewerTab.id, 15000);
                let pdfRes = await extractPdfViaMainWorld(viewerTab.id, 30000);
                if (!pdfRes || !pdfRes.ok || (!pdfRes.text && (!pdfRes.lines || pdfRes.lines.length === 0))) {
                  await ensureContentScriptReady(viewerTab.id);
                  pdfRes = await chrome.tabs.sendMessage(viewerTab.id, { action: "EXTRACT_PDF_VIEWER" });
                }
                if (pdfRes && pdfRes.ok) {
                  if (pdfRes.text) detailText += "\n" + pdfRes.text;
                  if (Array.isArray(pdfRes.lines) && pdfRes.lines.length > 0) {
                    itemRows = itemRows.concat(pdfRes.lines);
                  }
                  const pageInfo = pdfRes.totalPages ? `, ${pdfRes.totalPages} trang` : "";
                  const srcInfo = pdfRes.method ? ` [${pdfRes.method}]` : "";
                  await appendLog(`Đã đọc Mẫu 01B của ${c.code} (${(pdfRes.lines || []).length} hạng mục${pageInfo}${srcInfo}).`);
                }
              } catch (pdfErr) {
                await appendLog(`Không đọc được Mẫu 01B của ${c.code}: ${pdfErr.message || pdfErr}`);
              } finally {
                try { await chrome.tabs.remove(viewerTab.id); } catch (_) {}
              }
            } else {
              await appendLog(`Lưu ý: Trình duyệt chặn popup Mẫu 01B của ${c.code} (hãy cho phép Cửa sổ bật lên cho muasamcong.mof.gov.vn).`);
            }
          }
        }
      } catch (err) {
        await appendLog(`Không mở được chi tiết ${c.code}: ${err.message}`);
      }

      // Kiểm tra CHẶT lại địa điểm sau khi đọc trang chi tiết (strict=true: bắt buộc thuộc từ Quảng Trị trở vào)
      if (!isLocationFromQuangTriSouthward(enriched.location || detailText.slice(0, 1200), enriched.hospital, true)) {
        checkedTenders.push({
          code: enriched.code,
          type: enriched.type,
          hospital: enriched.hospital,
          title: enriched.title,
          result: "Không khớp",
          reason: `Ngoài khu vực Quảng Trị trở vào (${enriched.location || "không rõ"})`
        });
        continue;
      }

      // Kiểm tra lại ngày đăng & hạn đóng thầu sau khi đọc trang chi tiết (loại bỏ tuyệt đối gói cũ / đã hết hạn; riêng KHLCNT không có hạn đóng thầu)
      if ((enriched.type !== "KHLCNT" && isExpiredCloseDate(enriched.closeDate)) || !isWithinLookbackDays(enriched.publishDate, Math.max(lookback, 7))) {
        checkedTenders.push({
          code: enriched.code,
          type: enriched.type,
          hospital: enriched.hospital,
          title: enriched.title,
          result: "Không khớp",
          reason: `Đã hết hạn đóng thầu hoặc quá cũ (đăng: ${enriched.publishDate || "?"}, đóng: ${enriched.closeDate || "?"})`
        });
        continue;
      }

      const match = matchTenderAgainstCatalog(enriched, detailText, itemRows, products);
      const keep = match.matched && (settings.includeGroupMatches || match.matchLevel === "Khớp chính xác");

      if (keep) {
        const newTender = {
          hospital: enriched.hospital || "(Xem trong chi tiết)",
          code: enriched.code,
          type: enriched.type,
          title: enriched.title,
          matchedItems: match.matchedItems,
          matchLevel: match.matchLevel,
          location: enriched.location || "",
          publishDate: enriched.publishDate || "",
          closeDate: enriched.closeDate || "",
          url: enriched.url,
          updatedAt: scannedAt,
          isNew: true
        };
        matchedTenders.push(newTender);

        // Có sản phẩm khớp mới -> lưu ngay, bật badge đỏ và hiện thông báo ngay lập tức!
        if (!prevCodes.has(newTender.code)) {
          prevCodes.add(newTender.code);
          uniqueNewLocal.push(newTender);
          liveMatched = [newTender, ...liveMatched].slice(0, 500);
          await chrome.storage.local.set({ localMatchedTenders: liveMatched });
          await updateBadgeCount(liveMatched);
          await notifyMatchedTenderImmediately(newTender);
          await appendLog(`🔔 PHÁT HIỆN GÓI KHỚP (${newTender.matchLevel}): ${newTender.code} – ${newTender.hospital}`);
        }
      }

      newTenders.push({
        hospital: enriched.hospital || "(Xem trong chi tiết)",
        code: enriched.code,
        type: enriched.type || "E-TBMT",
        title: enriched.title || "",
        location: enriched.location || "",
        publishDate: enriched.publishDate || "",
        closeDate: enriched.closeDate || "",
        category: enriched.field || (
          enriched.type === "Yêu cầu báo giá"
            ? "Yêu cầu báo giá (YCBG)"
            : (enriched.type === "KHLCNT" ? "KHLCNT (Kế hoạch lựa chọn nhà thầu)" : "Hàng hóa / Đấu thầu qua mạng")
        ),
        url: enriched.url || "",
        updatedAt: scannedAt,
        status: keep ? "Khớp" : "Không khớp"
      });

      checkedTenders.push({
        code: enriched.code,
        type: enriched.type,
        hospital: enriched.hospital,
        title: enriched.title,
        result: keep ? match.matchLevel : "Không khớp",
        reason: match.reason
      });
    }

    // 4. Lưu danh sách mã đã kiểm tra & danh sách gói mới vào Chrome storage
    for (const ct of checkedTenders) {
      if (ct.code) checkedSet.add(ct.code);
    }
    const nextChecked = Array.from(checkedSet).slice(-4000);

    await chrome.storage.local.set({
      localMatchedTenders: liveMatched,
      localCheckedCodes: nextChecked,
      lastNewTenders: newTenders
    });
    await updateBadgeCount(liveMatched);

    // 5. Đồng bộ đầy đủ lên Google Sheets (cả DanhSachThau + M1, ThauKhopCongVang + N1 và DaKiemTra)
    const finishedAt = formatDateTimeVN(new Date());
    let sheetNote = "";
    let sheetSynced = false;
    if (settings.webAppUrl) {
      try {
        const pushRes = await pushResultsToSheet(settings, {
          scannedAt: finishedAt,
          newTenders,
          matchedTenders,
          checkedTenders
        });
        sheetSynced = true;
        sheetNote = ` (Sheet OK: +${pushRes.insertedAll || 0} gói mới vào DanhSachThau, +${pushRes.insertedMatched || 0} gói khớp vào ThauKhopCongVang, M1/N1=${finishedAt})`;
      } catch (sheetErr) {
        sheetNote = ` (lỗi đồng bộ Sheet: ${sheetErr.message})`;
      }
    }

    const summaryMsg = `Hoàn tất! Soi ${candidates.length} gói mới (${newTenders.length} gói hợp lệ) → Thêm ${uniqueNewLocal.length} gói KHỚP Golden Gate${sheetNote}.`;
    await appendLog(summaryMsg, "idle", finishedAt);

    // Cập nhật tooltip ngầm trên icon Chrome (CHỈ bắn thông báo màn hình khi có gói khớp ở bước trên)
    try {
      await chrome.action.setTitle({
        title: `Golden Gate – Quét gần nhất: ${finishedAt} (${liveMatched.length} gói khớp)`
      });
    } catch (_) {}

    return { ok: true, matched: uniqueNewLocal.length, newTendersCount: newTenders.length, checked: candidates.length, scannedAt: finishedAt, sheetSynced };
  } catch (err) {
    const errMsg = `Lỗi quét: ${err.message || err}`;
    await appendLog(errMsg, "error");
    return { ok: false, error: errMsg };
  } finally {
    clearInterval(keepAliveTimer);
    try { await chrome.alarms.clear(CLEANUP_ALARM_NAME); } catch (_) {}
    await closeScanResources(scanWindowId, tabId);
    isScanning = false;
  }
}

async function purgeNonMedicalLocalRows() {
  const data = await chrome.storage.local.get(["localMatchedTenders"]);
  const list = Array.isArray(data.localMatchedTenders) ? data.localMatchedTenders : [];
  if (list.length === 0) return 0;
  const kept = list.filter((t) => isHealthcareContext(t.hospital, t.title, t.matchedItems));
  const removed = list.length - kept.length;
  if (removed > 0) {
    await chrome.storage.local.set({ localMatchedTenders: kept });
    await appendLog(`Đã tự động dọn sạch ${removed} gói ngoài ngành y tế khỏi bảng.`);
  }
  return removed;
}

// Tự động chạy ngay khi người dùng bật máy và mở trình duyệt Chrome
chrome.runtime.onStartup.addListener(async () => {
  await cleanupOrphanScanWindows();
  await syncAlarm(true);
  await updateBadgeCount();
  const s = await getSettings();
  if (s.autoEnabled) {
    await appendLog("Vừa mở trình duyệt — tự động quét ngầm sau 5 giây...", "idle");
    chrome.alarms.create(STARTUP_ALARM_NAME, { when: Date.now() + 6000 });
  }
});

chrome.runtime.onInstalled.addListener(async (details) => {
  await cleanupOrphanScanWindows();
  await syncAlarm();
  await purgeNonMedicalLocalRows();
  await updateBadgeCount();
  if (details && details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") }).catch(() => {});
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CLEANUP_ALARM_NAME) {
    cleanupOrphanScanWindows();
  } else if (alarm.name === STARTUP_ALARM_NAME) {
    // Chạy ngay khi vừa khởi động Chrome (bù lượt nếu máy tắt qua mốc 08:00 / 14:00)
    runFullScan({ fromAlarm: false, fromStartup: true });
  } else if (alarm.name === ALARM_NAME) {
    // Hẹn ngay mốc 08:00 / 14:00 kế tiếp trước khi chạy lượt hiện tại
    const s = await getSettings();
    if (!s.intervalMinutes || s.intervalMinutes === "daily_8_14") {
      await syncAlarm(true);
    }
    runFullScan({ fromAlarm: true });
  }
});

// Bấm vào thông báo -> mở thẳng trang chi tiết gói thầu (hoặc Bảng theo dõi)
chrome.notifications.onClicked.addListener(async (notifId) => {
  try {
    const data = await chrome.storage.local.get("notifUrlMap");
    const map = data.notifUrlMap || {};
    const targetUrl = map[notifId] || chrome.runtime.getURL("dashboard.html");
    await chrome.tabs.create({ url: targetUrl });
    chrome.notifications.clear(notifId);
  } catch (_) {}
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.action) return false;

  if (msg.action === "SAVE_SETTINGS") {
    chrome.storage.local.set({ settings: msg.settings }).then(async () => {
      await syncAlarm();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.action === "CLEAR_BADGE") {
    updateBadgeCount([]).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.action === "TEST_CONNECTION") {
    getSettings()
      .then((s) => fetchSheetConfig({ ...s, ...(msg.override || {}) }))
      .then((cfg) => sendResponse({ ok: true, productCount: cfg.products.length, checkedCount: cfg.checkedCodes.length, serverTime: cfg.serverTime }))
      .catch((err) => sendResponse({ ok: false, error: String(err.message || err) }));
    return true;
  }

  if (msg.action === "RUN_SCAN_NOW") {
    runFullScan({ fromAlarm: false, lookbackDays: msg.lookbackDays })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err.message || err) }));
    return true;
  }

  if (msg.action === "RESET_AND_RESCAN") {
    chrome.storage.local.set({ localMatchedTenders: [], localCheckedCodes: [] })
      .then(() => updateBadgeCount([]))
      .then(() => runFullScan({ fromAlarm: false, lookbackDays: msg.lookbackDays || 7 }))
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err.message || err) }));
    return true;
  }

  if (msg.action === "SYNC_TO_SHEET") {
    (async () => {
      const settings = await getSettings();
      if (!settings.webAppUrl || !String(settings.webAppUrl).trim()) {
        return { ok: false, needUrl: true, error: "Chưa cấu hình link Web App Google Apps Script (/exec)." };
      }
      const data = await chrome.storage.local.get(["localMatchedTenders", "lastNewTenders"]);
      const matchedTenders = Array.isArray(data.localMatchedTenders) ? data.localMatchedTenders : [];
      const lastNew = Array.isArray(data.lastNewTenders) ? data.lastNewTenders : [];
      const seenCodes = new Set(lastNew.map((t) => t.code));
      const newTenders = [...lastNew];
      for (const m of matchedTenders) {
        if (!m.code || seenCodes.has(m.code)) continue;
        seenCodes.add(m.code);
        newTenders.push({
          hospital: m.hospital || "",
          code: m.code,
          type: m.type || "E-TBMT",
          title: m.title || "",
          location: m.location || "",
          publishDate: m.publishDate || "",
          closeDate: m.closeDate || "",
          category: m.type === "KHLCNT" ? "KHLCNT (Kế hoạch lựa chọn nhà thầu)" : (m.type === "Yêu cầu báo giá" ? "Yêu cầu báo giá (YCBG)" : "Hàng hóa / Đấu thầu qua mạng"),
          url: m.url || "",
          updatedAt: m.updatedAt || "",
          status: `KHỚP (${m.matchLevel || "Khớp chính xác"})`
        });
      }
      const checkedTenders = newTenders.map((t) => ({
        code: t.code,
        type: t.type,
        hospital: t.hospital,
        title: t.title,
        result: t.status || "MỚI",
        reason: "Đồng bộ thủ công từ Bảng Theo Dõi"
      }));
      const syncedAt = formatDateTimeVN(new Date());
      await appendLog(`Đang đồng bộ thủ công lên Google Sheets (${matchedTenders.length} gói khớp, ${newTenders.length} gói mới)...`);
      const pushRes = await pushResultsToSheet(settings, {
        scannedAt: syncedAt,
        newTenders,
        matchedTenders,
        checkedTenders
      });
      await appendLog(
        `Đồng bộ Google Sheets thành công! (+${pushRes.insertedAll || 0} gói vào DanhSachThau, +${pushRes.insertedMatched || 0} gói khớp vào ThauKhopCongVang, M1/N1=${syncedAt})`,
        undefined,
        syncedAt
      );
      return {
        ok: true,
        scannedAt: syncedAt,
        insertedAll: pushRes.insertedAll || 0,
        insertedMatched: pushRes.insertedMatched || 0
      };
    })()
      .then((res) => sendResponse(res))
      .catch(async (err) => {
        const errMsg = String(err.message || err);
        await appendLog(`Lỗi đồng bộ Google Sheets: ${errMsg}`);
        sendResponse({ ok: false, error: errMsg });
      });
    return true;
  }

  return false;
});

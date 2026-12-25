const DEFAULT_SHEET_URL = "https://docs.google.com/spreadsheets/d/10OF0ZAdc8Sn_qq8lxtBenq6MXzZgfdsScZ3xiVzbTRk/edit";

const el = (id) => document.getElementById(id);

function readFormSettings() {
  const rawInterval = el("intervalMinutes").value || "daily_8_14";
  return {
    webAppUrl: el("webAppUrl").value.trim(),
    secretKey: el("secretKey").value.trim() || "GOLDENGATE2026",
    sheetUrl: DEFAULT_SHEET_URL,
    autoEnabled: el("autoEnabled").checked,
    intervalMinutes: rawInterval === "daily_8_14" ? "daily_8_14" : (Number(rawInterval) || 15),
    businessHoursOnly: el("businessHoursOnly").checked,
    includeGroupMatches: el("includeGroupMatches").checked,
    lookbackDays: 2,
    maxDetailsPerScan: 25
  };
}

function renderState(scanState, logs) {
  const badge = el("statusBadge");
  const status = (scanState && scanState.status) || "idle";
  badge.className = `badge ${status}`;
  badge.textContent =
    status === "running" ? "Đang quét..." :
    status === "error" ? "Có lỗi" : "Sẵn sàng";

  const busy = status === "running";
  el("scanNowBtn").disabled = busy;
  el("scan7DaysBtn").disabled = busy;

  const logBox = el("logBox");
  if (Array.isArray(logs) && logs.length > 0) {
    logBox.textContent = logs.join("\n");
  } else {
    logBox.textContent = "Chưa có nhật ký. Dán URL Google Apps Script rồi bấm 'Lưu cấu hình' và 'Thử kết nối Sheet'.";
  }
}

async function init() {
  const data = await chrome.storage.local.get(["settings", "logs", "scanState"]);
  const s = data.settings || {};
  el("webAppUrl").value = s.webAppUrl || "";
  el("secretKey").value = s.secretKey || "GOLDENGATE2026";
  el("intervalMinutes").value = s.intervalMinutes ? String(s.intervalMinutes) : "daily_8_14";
  el("autoEnabled").checked = s.autoEnabled !== undefined ? Boolean(s.autoEnabled) : true;
  el("businessHoursOnly").checked = s.businessHoursOnly !== undefined ? Boolean(s.businessHoursOnly) : false;
  el("includeGroupMatches").checked = s.includeGroupMatches !== undefined ? Boolean(s.includeGroupMatches) : true;

  renderState(data.scanState, data.logs);
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.logs || changes.scanState) {
    chrome.storage.local.get(["logs", "scanState"]).then((d) => {
      renderState(d.scanState, d.logs);
    });
  }
});

el("openDashboardBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

el("saveBtn").addEventListener("click", async () => {
  const settings = readFormSettings();
  const res = await chrome.runtime.sendMessage({ action: "SAVE_SETTINGS", settings });
  const hint = el("testResult");
  if (res && res.ok) {
    hint.className = "hint ok";
    hint.textContent = "Đã lưu cấu hình thành công!";
  } else {
    hint.className = "hint err";
    hint.textContent = "Không lưu được cấu hình.";
  }
});

el("testBtn").addEventListener("click", async () => {
  const hint = el("testResult");
  const settings = readFormSettings();
  if (!settings.webAppUrl) {
    hint.className = "hint ok";
    hint.textContent = "Đang chạy chế độ độc lập (không cần Google Apps Script). Bấm 'Mở Bảng Theo Dõi Trực Tiếp' để dùng ngay!";
    return;
  }
  hint.className = "hint";
  hint.textContent = "Đang kiểm tra kết nối Google Sheets...";
  const res = await chrome.runtime.sendMessage({
    action: "TEST_CONNECTION",
    override: settings
  });
  if (res && res.ok) {
    hint.className = "hint ok";
    hint.textContent = `Kết nối OK! Đọc được ${res.productCount} sản phẩm Golden Gate (${res.checkedCount} mã đã kiểm tra).`;
  } else {
    hint.className = "hint err";
    hint.textContent = `Lỗi kết nối: ${(res && res.error) || "Không rõ"}`;
  }
});

async function triggerScan(lookbackDays) {
  const settings = readFormSettings();
  await chrome.runtime.sendMessage({ action: "SAVE_SETTINGS", settings });
  el("testResult").className = "hint";
  el("testResult").textContent = `Đang chạy quét ${lookbackDays} ngày gần nhất... (bạn có thể đóng popup, tiện ích vẫn chạy ngầm)`;
  const res = await chrome.runtime.sendMessage({ action: "RUN_SCAN_NOW", lookbackDays });
  if (res && res.ok) {
    el("testResult").className = "hint ok";
    el("testResult").textContent = `Xong! Soi ${res.checked || 0} gói mới, thêm ${res.matched || 0} gói khớp Golden Gate.`;
  } else if (res && res.error) {
    el("testResult").className = "hint err";
    el("testResult").textContent = res.error;
  }
}

el("scanNowBtn").addEventListener("click", () => triggerScan(7));
el("scan7DaysBtn").addEventListener("click", () => triggerScan(7));

el("openSheetBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: DEFAULT_SHEET_URL });
});

el("clearLogBtn").addEventListener("click", async () => {
  await chrome.storage.local.set({ logs: [] });
});

init();

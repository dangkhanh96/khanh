const el = (id) => document.getElementById(id);

let allMatched = [];

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parsePubTs(str) {
  const s = String(str || "");
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return 0;
  const tm = s.match(/(\d{1,2}):(\d{2})/);
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), tm ? Number(tm[1]) : 0, tm ? Number(tm[2]) : 0);
}

function renderTable() {
  const q = (el("searchInput").value || "").trim().toLowerCase();
  const fType = el("filterType").value;
  const fLevel = el("filterLevel").value;

  const filtered = allMatched.filter((t) => {
    if (fType && t.type !== fType) return false;
    if (fLevel && t.matchLevel !== fLevel) return false;
    if (q) {
      const hay = `${t.hospital} ${t.code} ${t.title} ${t.matchedItems} ${t.location}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => parsePubTs(b.publishDate) - parsePubTs(a.publishDate));

  const tbody = el("tbody");
  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" class="empty">Chưa có gói thầu nào khớp bộ lọc. Bấm <strong>"Quét mới"</strong> ở góc trên để quét ngay!</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((t, idx) => {
    const typeCls = t.type === "E-TBMT" ? "tbmt" : (t.type === "KHLCNT" ? "khlcnt" : "ycbg");
    const lvlCls = t.matchLevel === "Khớp chính xác" ? "exact" : "group";
    const newBadge = t.isNew ? ' <span class="tag new">MỚI</span>' : "";
    return `
      <tr class="${t.isNew ? "is-new" : ""}">
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${esc(t.hospital)}</strong>${newBadge}</td>
        <td><a class="code-link" href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.code)}</a></td>
        <td><span class="tag ${typeCls}">${esc(t.type)}</span></td>
        <td>${esc(t.title)}</td>
        <td class="matched-box">${esc(t.matchedItems)}</td>
        <td><span class="tag ${lvlCls}">${esc(t.matchLevel)}</span></td>
        <td>${esc(t.location)}</td>
        <td style="white-space:nowrap;">${esc(t.publishDate)}</td>
        <td class="deadline">${esc(t.closeDate)}</td>
        <td style="white-space:nowrap;font-size:12px;color:#627d98;">${esc(t.updatedAt || "")}</td>
      </tr>
    `;
  }).join("");
}

async function refreshAll() {
  const data = await chrome.storage.local.get([
    "localMatchedTenders",
    "localCheckedCodes",
    "scanState",
    "logs",
    "settings"
  ]);

  allMatched = Array.isArray(data.localMatchedTenders) ? data.localMatchedTenders : [];
  const checked = Array.isArray(data.localCheckedCodes) ? data.localCheckedCodes : [];
  const s = data.settings || {};
  const state = data.scanState || {};

  el("statTotal").textContent = String(allMatched.length);
  el("statExact").textContent = String(allMatched.filter((t) => t.matchLevel === "Khớp chính xác").length);
  el("statChecked").textContent = String(checked.length);
  el("statAuto").textContent = s.autoEnabled === false
    ? "Đang tắt (bấm icon tiện ích để bật)"
    : (!s.intervalMinutes || s.intervalMinutes === "daily_8_14"
      ? "BẬT (08:00 & 14:00 hàng ngày)"
      : `BẬT (${s.intervalMinutes} phút)`);

  const hb = el("heartbeat");
  if (state.status === "running") {
    hb.className = "pill running";
    hb.textContent = "Đang quét muasamcong.mof.gov.vn...";
    el("btnScanNew").disabled = true;
    el("btnScan7").disabled = true;
  } else {
    hb.className = "pill live";
    hb.textContent = state.lastScannedAt
      ? `Quét gần nhất: ${state.lastScannedAt}`
      : "Sẵn sàng quét";
    el("btnScanNew").disabled = false;
    el("btnScan7").disabled = false;
  }

  const logs = Array.isArray(data.logs) ? data.logs : [];
  el("logPanel").textContent = logs.length
    ? logs.join("\n")
    : "Nhật ký quét sẽ cập nhật trực tiếp tại đây...";

  renderTable();
}

function exportCsv() {
  const headers = [
    "STT", "Bệnh viện / Đơn vị", "Mã E-TBMT / YCBG / KHLCNT", "Loại tin",
    "Thông tin gói thầu", "Vật tư khớp (Golden Gate)", "Mức độ khớp",
    "Địa điểm", "Ngày đăng", "Ngày hết hạn", "Link chi tiết", "Thời điểm cập nhật"
  ];
  const csvEsc = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
  const sorted = [...allMatched].sort((a, b) => parsePubTs(b.publishDate) - parsePubTs(a.publishDate));
  const lines = [headers.map(csvEsc).join(",")];
  sorted.forEach((t, i) => {
    lines.push([
      i + 1, t.hospital, t.code, t.type, t.title, t.matchedItems,
      t.matchLevel, t.location, t.publishDate, t.closeDate, t.url, t.updatedAt
    ].map(csvEsc).join(","));
  });
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `GoldenGate_ThauYTe_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

el("btnScanNew").addEventListener("click", () => {
  // Tự động bỏ qua toàn bộ mã đã kiểm tra và chỉ quét thông tin mới nhất
  chrome.runtime.sendMessage({ action: "RUN_SCAN_NOW", lookbackDays: 7 });
});
el("btnScan7").addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "RUN_SCAN_NOW", lookbackDays: 7 });
});
el("btnSyncSheet").addEventListener("click", async () => {
  const btn = el("btnSyncSheet");
  const origText = "Đồng bộ Google Sheets";
  btn.disabled = true;
  btn.textContent = "Đang đồng bộ...";
  try {
    const store = await chrome.storage.local.get(["settings", "localMatchedTenders", "lastNewTenders"]);
    let settings = store.settings || {};
    let webAppUrl = String(settings.webAppUrl || "").trim();

    if (!webAppUrl) {
      const entered = window.prompt(
        "Chưa có link Google Apps Script (/exec).\nDán link Web App Google Sheets của bạn (https://script.google.com/macros/s/.../exec) vào đây để đồng bộ ngay:",
        ""
      );
      if (!entered || !entered.trim()) {
        btn.textContent = origText;
        btn.disabled = false;
        return;
      }
      webAppUrl = entered.trim();
      settings = { ...settings, webAppUrl };
      await chrome.storage.local.set({ settings });
      try { await chrome.runtime.sendMessage({ action: "SAVE_SETTINGS", settings }); } catch (_) {}
    }

    let res = null;
    try {
      res = await chrome.runtime.sendMessage({ action: "SYNC_TO_SHEET" });
    } catch (_) {
      res = null;
    }

    // Dự phòng nếu Service Worker chưa được bấm Reload (↻) trong chrome://extensions
    if (!res) {
      if (webAppUrl.includes("docs.google.com/spreadsheets")) {
        throw new Error("Bạn đang dán nhầm link Google Sheet! Hãy dán link Web App Apps Script (https://script.google.com/macros/s/.../exec).");
      }
      if (webAppUrl.endsWith("/dev")) {
        throw new Error("Link kết thúc bằng /dev không dùng được — hãy dùng link kết thúc bằng /exec.");
      }
      const matchedTenders = Array.isArray(store.localMatchedTenders) ? store.localMatchedTenders : [];
      const lastNew = Array.isArray(store.lastNewTenders) ? store.lastNewTenders : [];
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
      const pad = (n) => String(n).padStart(2, "0");
      const now = new Date();
      const syncedAt = `${pad(now.getHours())}:${pad(now.getMinutes())} ${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
      const resp = await fetch(webAppUrl, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          secret: settings.secretKey || "GOLDENGATE2026",
          scannedAt: syncedAt,
          newTenders,
          matchedTenders,
          checkedTenders: newTenders.map((t) => ({
            code: t.code, type: t.type, hospital: t.hospital, title: t.title,
            result: t.status || "MỚI", reason: "Đồng bộ trực tiếp từ Bảng Theo Dõi"
          }))
        })
      });
      const text = await resp.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch (_) {
        throw new Error(`Apps Script trả về HTML/lỗi quyền (HTTP ${resp.status}). Hãy đặt quyền 'Ai có quyền truy cập' = 'Bất kỳ ai (Anyone)' và triển khai lại.`);
      }
      if (!parsed || !parsed.ok) {
        throw new Error((parsed && parsed.error) || `Ghi Google Sheets thất bại (HTTP ${resp.status}).`);
      }
      res = { ok: true, insertedAll: parsed.insertedAll || 0, insertedMatched: parsed.insertedMatched || 0 };
    }

    if (res && res.ok) {
      btn.textContent = `Đã đồng bộ ✓ (+${res.insertedMatched || 0} khớp)`;
      setTimeout(() => {
        btn.textContent = origText;
      }, 3500);
    } else {
      alert("Không đồng bộ được Google Sheets:\n" + ((res && res.error) || "Hãy vào chrome://extensions bấm Tải lại (↻) tiện ích rồi thử lại."));
      btn.textContent = origText;
    }
  } catch (err) {
    alert("Không đồng bộ được Google Sheets:\n" + (err.message || err));
    btn.textContent = origText;
  } finally {
    btn.disabled = false;
    refreshAll();
  }
});
el("btnOpenSheet").addEventListener("click", () => {
  chrome.tabs.create({
    url: "https://docs.google.com/spreadsheets/d/10OF0ZAdc8Sn_qq8lxtBenq6MXzZgfdsScZ3xiVzbTRk/edit#gid=1080750669"
  });
});
el("btnExport").addEventListener("click", exportCsv);
el("btnClearSeen").addEventListener("click", async () => {
  const updated = allMatched.map((t) => ({ ...t, isNew: false }));
  await chrome.storage.local.set({ localMatchedTenders: updated });
  chrome.runtime.sendMessage({ action: "CLEAR_BADGE" }).catch(() => {});
});
el("btnResetRescan").addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "RESET_AND_RESCAN", lookbackDays: 7 });
});
el("searchInput").addEventListener("input", renderTable);
el("filterType").addEventListener("change", renderTable);
el("filterLevel").addEventListener("change", renderTable);

chrome.storage.onChanged.addListener(() => {
  refreshAll();
});

refreshAll();

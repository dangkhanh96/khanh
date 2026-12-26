const SECRET_KEY = "GOLDENGATE2026";
const SHEET_ETBMT = "DanhSachThau";
const SHEET_YCBG = "YeuCauBaoGia";
const SHEET_MATCHED = "ThauKhopCongVang";
const SHEET_DELETED = "DanhSachDaXoa";
const SHEET_CHECKED = "DaKiemTra";

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function collectExistingCodes(sheet, colIndex) {
  const set = new Set();
  if (sheet && sheet.getLastRow() >= 2) {
    sheet.getRange(2, colIndex, sheet.getLastRow() - 1, 1).getValues()
      .forEach(r => {
        const v = String(r[0] || "").trim();
        if (v && v.indexOf("📅") !== 0 && v.indexOf("Mã ") !== 0) set.add(v);
      });
  }
  return set;
}

function parsePubTsVN(str) {
  const s = String(str || "");
  const dm = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!dm) return 0;
  const tm = s.match(/(\d{1,2}):(\d{2})/);
  return Date.UTC(Number(dm[3]), Number(dm[2]) - 1, Number(dm[1]), tm ? Number(tm[1]) : 0, tm ? Number(tm[2]) : 0);
}

function extractDateKeyVN(str) {
  const m = String(str || "").match(/(\d{2}\/\d{2}\/\d{4})/);
  return m ? m[1] : "Khác";
}

function getOrCreateTab(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length)
      .setBackground("#0F4C81")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setWrap(true);
    sh.setFrozenRows(1);
  }
  return sh;
}

function applyStatusDropdown_(sh, startRow, numRows, col1Idx, options) {
  if (!sh || numRows <= 0) return;
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(options, true)
    .setAllowInvalid(true)
    .build();
  sh.getRange(startRow, col1Idx, numRows, 1).setDataValidation(rule);
}

function getStatusOptionsForTab_(tabName) {
  if (tabName === SHEET_MATCHED) return ["Khớp", "Không khớp", "Xóa (Chuyển sang DanhSachDaXoa)"];
  if (tabName === SHEET_DELETED) return ["Đã xóa", "Khôi phục sang Khớp"];
  return ["Khớp", "Không khớp", "Xóa (Chuyển sang DanhSachDaXoa)"];
}

function isKhopStatus_(statusStr) {
  const s = String(statusStr || "").trim().toLowerCase();
  return s === "khớp" || (s.indexOf("khớp") !== -1 && s.indexOf("không khớp") === -1);
}

function extractLinkUrl_(richVal, formulaStr) {
  try {
    if (richVal && typeof richVal.getLinkUrl === "function") {
      const u = richVal.getLinkUrl();
      if (u) return u;
    }
  } catch (_) {}
  const m = String(formulaStr || "").match(/https?:\/\/[^"\s;)]+/);
  return m ? m[0] : "";
}

function setRichLink_(sh, rowIdx, col1Idx, url) {
  const cell = sh.getRange(rowIdx, col1Idx);
  if (url) {
    const rtv = SpreadsheetApp.newRichTextValue()
      .setText("Xem chi tiết")
      .setLinkUrl(url)
      .build();
    cell.setRichTextValue(rtv);
  }
  cell.setFontColor("#1155CC").setFontLine("underline").setHorizontalAlignment("center");
}

function applyRowVisualStyle_(sh, rowIdx, numCols, linkCol0Idx, isKhop, optLinkUrl) {
  const linkCol1 = linkCol0Idx + 1;
  const linkUrl = optLinkUrl || extractLinkUrl_(sh.getRange(rowIdx, linkCol1).getRichTextValue(), sh.getRange(rowIdx, linkCol1).getFormula());
  const rowRng = sh.getRange(rowIdx, 1, 1, numCols);
  if (isKhop) {
    rowRng.setBackground("#F0FDF4").setFontColor("#111111").setFontLine("none").setFontWeight("normal").setWrap(true);
  } else {
    rowRng.setBackground("#FFFFFF").setFontColor("#777777").setFontLine("line-through").setFontWeight("normal").setWrap(true);
  }
  // Cột "Xem chi tiết" luôn giữ Rich Text link thật màu xanh gạch chân, bấm mở được ở mọi trạng thái
  setRichLink_(sh, rowIdx, linkCol1, linkUrl);
}

function regroupTabByDate_(sh, numCols, pubCol0Idx, linkCol0Idx, statusCol0Idx, noun, showKhopBadge) {
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  const maxScan = Math.min(sh.getMaxRows(), lastRow + 15);
  const range = sh.getRange(2, 1, lastRow - 1, numCols);
  const disp = range.getDisplayValues();
  const forms = range.getFormulas();
  const richLinks = sh.getRange(2, linkCol0Idx + 1, lastRow - 1, 1).getRichTextValues();

  try { sh.expandAllRowGroups(); } catch (_) {}
  for (let r = 2; r <= maxScan; r++) {
    try {
      let depth = sh.getRowGroupDepth(r);
      let guard = 0;
      while (depth > 0 && guard < 8) {
        const g = sh.getRowGroup(r, depth);
        if (g) g.remove();
        else break;
        depth = sh.getRowGroupDepth(r);
        guard++;
      }
    } catch (_) {}
  }
  sh.showRows(2, maxScan - 1);
  range.breakApart();

  const items = [];
  const seen = new Set();
  for (let i = 0; i < disp.length; i++) {
    const col1 = String(disp[i][0] || "").trim();
    if (col1.indexOf("📅") === 0) continue;
    const code = String(disp[i][2] || "").trim();
    if (!code || code.indexOf("Mã ") === 0 || seen.has(code)) continue;
    seen.add(code);
    const out = disp[i].slice();
    const url = extractLinkUrl_(richLinks[i] && richLinks[i][0], forms[i][linkCol0Idx]);
    out[linkCol0Idx] = url ? "Xem chi tiết" : out[linkCol0Idx];
    items.push({ row: out, url });
  }
  if (items.length === 0) {
    sh.getRange(2, 1, lastRow - 1, numCols).clearContent().clearDataValidations();
    return;
  }

  items.sort((a, b) => parsePubTsVN(b.row[pubCol0Idx]) - parsePubTsVN(a.row[pubCol0Idx]));

  const groupMap = {};
  const groupOrder = [];
  items.forEach(it => {
    const dk = extractDateKeyVN(it.row[pubCol0Idx]);
    if (!groupMap[dk]) {
      groupMap[dk] = [];
      groupOrder.push(dk);
    }
    groupMap[dk].push(it);
  });

  const finalRows = [];
  const meta = [];
  let curRow = 2;
  groupOrder.forEach((dk, idx) => {
    const list = groupMap[dk];
    const khopCnt = list.filter(it => isKhopStatus_(it.row[statusCol0Idx])).length;
    const badge = (showKhopBadge && khopCnt > 0) ? (" — " + khopCnt + " Khớp") : "";
    const hRow = curRow;
    const hdrRow = new Array(numCols).fill("");
    hdrRow[0] = "📅 Ngày " + dk + " (" + list.length + " " + noun + badge + ")";
    finalRows.push(hdrRow);
    curRow++;
    const startR = curRow;
    const khopFlags = [];
    const urls = [];
    list.forEach((it, j) => {
      const copy = it.row.slice();
      copy[0] = String(j + 1);
      finalRows.push(copy);
      khopFlags.push(isKhopStatus_(copy[statusCol0Idx]));
      urls.push(it.url);
      curRow++;
    });
    meta.push({ hRow, startR, count: list.length, isNewest: idx === 0, khopFlags, urls });
  });

  const clearRows = Math.max(maxScan - 1, finalRows.length);
  sh.getRange(2, 1, clearRows, numCols).clearContent().clearDataValidations();
  const outRng = sh.getRange(2, 1, finalRows.length, numCols);
  outRng.setValues(finalRows);

  const statusOpts = getStatusOptionsForTab_(sh.getName());
  sh.setRowGroupControlPosition(SpreadsheetApp.GroupControlTogglePosition.BEFORE);
  meta.forEach(m => {
    const hdr = sh.getRange(m.hRow, 1, 1, numCols);
    hdr.merge().setBackground(m.isNewest ? "#E3F0FC" : "#EDF2FA").setFontColor("#0F4C81").setFontLine("none").setFontWeight("bold").setHorizontalAlignment("left");
    if (m.count > 0) {
      for (let j = 0; j < m.count; j++) {
        applyRowVisualStyle_(sh, m.startR + j, numCols, linkCol0Idx, m.khopFlags[j], m.urls[j]);
      }
      applyStatusDropdown_(sh, m.startR, m.count, statusCol0Idx + 1, statusOpts);
      sh.getRange(m.startR, 1, m.count, 1).shiftRowGroupDepth(1);
      if (!m.isNewest) {
        const grp = sh.getRowGroup(m.startR, 1);
        if (grp) grp.collapse();
      }
    }
  });
}

function classifySheetName(t) {
  const code = String((t && t.code) || "").trim().toUpperCase();
  const typ = String((t && t.type) || "").trim().toLowerCase();
  if (code.indexOf("PL") === 0 || typ.indexOf("khlcnt") !== -1) return null;
  if (code.indexOf("RQ") === 0 || typ.indexOf("báo giá") !== -1 || typ.indexOf("ycbg") !== -1) return SHEET_YCBG;
  return SHEET_ETBMT;
}

function collectCodesWithStatus(sheet) {
  const all = new Set();
  const matched = new Set();
  if (sheet && sheet.getLastRow() >= 2) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getDisplayValues().forEach(r => {
      const c0 = String(r[0] || "").trim();
      if (c0.indexOf("📅") === 0) return;
      const code = String(r[2] || "").trim();
      if (!code || code.indexOf("Mã ") === 0) return;
      all.add(code);
      const st = String(r[11] || "").trim().toLowerCase();
      if (st.indexOf("khớp") !== -1 && st.indexOf("không khớp") === -1) {
        matched.add(code);
      }
    });
  }
  return { all, matched };
}

function doGet(e) {
  const secret = (e && e.parameter && e.parameter.secret) || "";
  if (secret !== SECRET_KEY) return jsonOut({ ok: false, error: "Sai SECRET_KEY" });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const etbmt = collectCodesWithStatus(ss.getSheetByName(SHEET_ETBMT));
  const ycbg = collectCodesWithStatus(ss.getSheetByName(SHEET_YCBG));
  const matchedCodes = collectExistingCodes(ss.getSheetByName(SHEET_MATCHED), 3);

  // Chỉ bỏ qua mã nếu mã đó HIỆN CÒN trên các bảng chính (nếu anh xóa 1 gói khỏi DanhSachThau /
  // YeuCauBaoGia / ThauKhopCongVang thì lượt quét sau sẽ tự quét lại và cập nhật lại gói đó).
  const rejectedCodes = new Set();
  const matchedInHistory = new Set();
  const shChecked = ss.getSheetByName(SHEET_CHECKED);
  if (shChecked && shChecked.getLastRow() >= 2) {
    shChecked.getRange(2, 1, shChecked.getLastRow() - 1, 6).getDisplayValues().forEach(r => {
      const code = String(r[0] || "").trim();
      if (!code || code.indexOf("Mã ") === 0) return;
      const res = String(r[4] || "").toLowerCase();
      const reason = String(r[5] || "").toLowerCase();
      if (res.indexOf("khớp") !== -1 && res.indexOf("không khớp") === -1) {
        matchedInHistory.add(code);
      } else if (
        reason.indexOf("hết hạn") !== -1 ||
        reason.indexOf("quá cũ") !== -1 ||
        reason.indexOf("ngoài") !== -1 ||
        reason.indexOf("không thuộc") !== -1
      ) {
        rejectedCodes.add(code);
      }
    });
  }

  const codeSet = new Set();
  const deletedTabCodes = collectExistingCodes(ss.getSheetByName(SHEET_DELETED), 3);
  etbmt.all.forEach(c => {
    const isMatched = etbmt.matched.has(c) || matchedInHistory.has(c);
    if (!isMatched || matchedCodes.has(c) || deletedTabCodes.has(c)) codeSet.add(c);
  });
  ycbg.all.forEach(c => {
    const isMatched = ycbg.matched.has(c) || matchedInHistory.has(c);
    if (!isMatched || matchedCodes.has(c) || deletedTabCodes.has(c)) codeSet.add(c);
  });
  rejectedCodes.forEach(c => codeSet.add(c));
  deletedTabCodes.forEach(c => codeSet.add(c));

  return jsonOut({
    ok: true,
    products: [],
    checkedCodes: Array.from(codeSet),
    serverTime: Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "HH:mm dd/MM/yyyy")
  });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.secret !== SECRET_KEY) return jsonOut({ ok: false, error: "Sai SECRET_KEY" });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const shEtbmt = getOrCreateTab(ss, SHEET_ETBMT, [
      "STT", "Bệnh viện / Đơn vị mời thầu", "Mã E-TBMT", "Loại tin",
      "Thông tin gói thầu", "Tỉnh / Địa điểm", "Ngày đăng / Mở thầu",
      "Ngày hết hạn (Đóng thầu)", "Hình thức / Phân loại", "Link chi tiết",
      "Thời điểm cập nhật", "Trạng thái"
    ]);
    const shYcbg = getOrCreateTab(ss, SHEET_YCBG, [
      "STT", "Bệnh viện / Đơn vị yêu cầu", "Mã YCBG", "Loại tin",
      "Thông tin yêu cầu báo giá", "Tỉnh / Địa điểm", "Ngày đăng tải",
      "Hạn nhận báo giá", "Phân loại", "Link chi tiết",
      "Thời điểm cập nhật", "Trạng thái"
    ]);
    const shMatched = ss.getSheetByName(SHEET_MATCHED);
    const shChecked = ss.getSheetByName(SHEET_CHECKED);
    const scannedAt = body.scannedAt || Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "HH:mm dd/MM/yyyy");

    const sheetMap = { [SHEET_ETBMT]: shEtbmt, [SHEET_YCBG]: shYcbg };
    const buckets = { [SHEET_ETBMT]: [], [SHEET_YCBG]: [] };
    const sourceNew = Array.isArray(body.newTenders) && body.newTenders.length > 0
      ? body.newTenders
      : (body.matchedTenders || []);

    sourceNew.forEach(t => {
      if (!t || !t.code) return;
      const target = classifySheetName(t);
      if (target && buckets[target]) buckets[target].push(t);
    });

    let insertedAll = 0;
    [SHEET_ETBMT, SHEET_YCBG].forEach(tabName => {
      const sh = sheetMap[tabName];
      const existing = collectExistingCodes(sh, 3);
      const items = buckets[tabName]
        .filter(t => !existing.has(String(t.code).trim()))
        .sort((a, b) => parsePubTsVN(b.publishDate) - parsePubTsVN(a.publishDate));
      if (items.length > 0) {
        sh.insertRowsAfter(1, items.length);
        const rows = items.map(t => [
          "=ROW()-1",
          t.hospital || "",
          t.code || "",
          t.type || (tabName === SHEET_YCBG ? "Yêu cầu báo giá" : "E-TBMT"),
          t.title || "",
          t.location || "",
          t.publishDate || "",
          t.closeDate || "",
          t.category || (tabName === SHEET_YCBG ? "Yêu cầu báo giá (YCBG)" : "Hàng hóa / Đấu thầu qua mạng"),
          t.url ? `=HYPERLINK("${String(t.url).replace(/"/g, '""')}"; "Xem chi tiết")` : "",
          t.updatedAt || scannedAt,
          (String(t.status || "").toLowerCase().indexOf("khớp") !== -1 && String(t.status || "").toLowerCase().indexOf("không khớp") === -1) ? "Khớp" : "Không khớp"
        ]);
        const rng = sh.getRange(2, 1, rows.length, 12);
        rng.setValues(rows);
        rng.setWrap(true);
        const noun = tabName === SHEET_YCBG ? "báo giá" : "gói thầu";
        regroupTabByDate_(sh, 12, 6, 9, 11, noun, true);
        insertedAll += items.length;
      }
      sh.getRange("M1").setValue("Quét gần nhất: " + scannedAt);
    });

    let insertedMatched = 0;
    if (shMatched) {
      const existingMatched = collectExistingCodes(shMatched, 3);
      const newMatches = (body.matchedTenders || [])
        .filter(t => t && t.code && classifySheetName(t) !== null && !existingMatched.has(String(t.code).trim()))
        .sort((a, b) => parsePubTsVN(b.publishDate) - parsePubTsVN(a.publishDate));
      if (newMatches.length > 0) {
        shMatched.insertRowsAfter(1, newMatches.length);
        const rows = newMatches.map(t => [
          "=ROW()-1",
          t.hospital || "",
          t.code || "",
          t.type || "",
          t.title || "",
          t.matchedItems || "",
          t.matchLevel || "",
          t.location || "",
          t.publishDate || "",
          t.closeDate || "",
          t.url ? `=HYPERLINK("${String(t.url).replace(/"/g, '""')}"; "Xem chi tiết")` : "",
          t.updatedAt || scannedAt,
          "Khớp"
        ]);
        const rng = shMatched.getRange(2, 1, rows.length, 13);
        rng.setValues(rows);
        rng.setWrap(true);
        regroupTabByDate_(shMatched, 13, 8, 10, 12, "gói khớp", false);
        insertedMatched = newMatches.length;
      }
      shMatched.getRange("N1").setValue("Cập nhật gần nhất: " + scannedAt);
    }

    let insertedChecked = 0;
    if (shChecked) {
      const existingChecked = collectExistingCodes(shChecked, 1);
      const checkedRows = (body.checkedTenders || [])
        .filter(c => c && c.code && classifySheetName(c) !== null && !existingChecked.has(String(c.code).trim()))
        .map(c => [c.code, c.type || "", c.hospital || "", c.title || "", c.result || "", c.reason || "", scannedAt]);
      if (checkedRows.length > 0) {
        shChecked.insertRowsAfter(1, checkedRows.length);
        const rngChk = shChecked.getRange(2, 1, checkedRows.length, 7);
        rngChk.setValues(checkedRows);
        rngChk.setWrap(true);
        insertedChecked = checkedRows.length;
      }
    }

    return jsonOut({ ok: true, insertedAll, insertedMatched, insertedChecked, scannedAt });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function onEdit(e) {
  try {
    if (!e || !e.range || !e.source) return;
    const rng = e.range;
    if (rng.getNumRows() > 1 || rng.getNumColumns() > 1) return;
    const row = rng.getRow();
    if (row < 2) return;

    const sh = rng.getSheet();
    const shName = sh.getName();
    const col = rng.getColumn();
    const val = String(e.value || rng.getDisplayValue() || "").trim();
    const ss = e.source;
    const nowStr = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "HH:mm dd/MM/yyyy");

    const isSourceTab = (
      (shName === SHEET_MATCHED && col === 13) ||
      ((shName === SHEET_ETBMT || shName === SHEET_YCBG) && col === 12)
    );
    if (isSourceTab) {
      const numCols = (shName === SHEET_MATCHED) ? 13 : 12;
      const linkIdx = (shName === SHEET_MATCHED) ? 10 : 9;
      const c0 = String(sh.getRange(row, 1).getDisplayValue() || "").trim();
      if (c0.indexOf("📅") === 0) return;

      const low = val.toLowerCase();
      // 1A. Chọn "Không khớp" → gạch ngang dài cả dòng tại chỗ (không xóa, giữ lại theo ngày)
      if (low === "không khớp") {
        applyRowVisualStyle_(sh, row, numCols, linkIdx, false);
        return;
      }
      // 1B. Chọn "Khớp" → bỏ gạch ngang, tô nổi bật màu xanh nhạt tại chỗ
      if (low === "khớp") {
        applyRowVisualStyle_(sh, row, numCols, linkIdx, true);
        return;
      }

      // 1C. Chọn "Xóa (Chuyển sang DanhSachDaXoa)" → chuyển sang tab 5 DanhSachDaXoa
      if (val.indexOf("Xóa") === 0 || val === "Chuyển sang Không khớp") {
        const rowRng = sh.getRange(row, 1, 1, numCols);
        const disp = rowRng.getDisplayValues()[0];
        const forms = rowRng.getFormulas()[0];
        const code = String(disp[2] || "").trim();
        if (!code) return;

        const linkUrl = extractLinkUrl_(sh.getRange(row, linkIdx + 1).getRichTextValue(), forms[linkIdx]);
        const linkVal = linkUrl ? "Xem chi tiết" : (disp[linkIdx] || "");
        let targetRow;
        if (shName === SHEET_MATCHED) {
          targetRow = [
            "=ROW()-1", disp[1], code, disp[3], disp[4],
            disp[5] || "Xóa từ ThauKhopCongVang", disp[6] || "",
            disp[7], disp[8], disp[9], linkVal, nowStr, "Đã xóa"
          ];
        } else {
          targetRow = [
            "=ROW()-1", disp[1], code, disp[3] || (shName === SHEET_YCBG ? "Yêu cầu báo giá" : "E-TBMT"), disp[4],
            "Xóa từ " + shName, disp[8] || "",
            disp[5], disp[6], disp[7], linkVal, nowStr, "Đã xóa"
          ];
        }

        const shDel = getOrCreateTab(ss, SHEET_DELETED, [
          "STT", "Bệnh viện / Đơn vị", "Mã E-TBMT / YCBG", "Loại tin",
          "Thông tin gói thầu", "Ghi chú / Lý do", "Mức độ cũ",
          "Tỉnh / Địa điểm", "Ngày đăng", "Ngày hết hạn",
          "Link chi tiết", "Thời điểm xóa", "Trạng thái"
        ]);
        const existingDel = collectExistingCodes(shDel, 3);
        if (!existingDel.has(code)) {
          shDel.insertRowsAfter(1, 1);
          const newRng = shDel.getRange(2, 1, 1, 13);
          newRng.setValues([targetRow]);
          newRng.setBackground("#FFFFFF").setFontColor("#777777").setFontLine("line-through").setFontWeight("normal").setWrap(true);
          setRichLink_(shDel, 2, 11, linkUrl);
          applyStatusDropdown_(shDel, 2, 1, 13, getStatusOptionsForTab_(SHEET_DELETED));
        }

        sh.deleteRow(row);
        if (shName === SHEET_MATCHED) {
          regroupTabByDate_(sh, 13, 8, 10, 12, "gói khớp", false);
        } else {
          const noun = (shName === SHEET_YCBG) ? "báo giá" : "gói thầu";
          regroupTabByDate_(sh, 12, 6, 9, 11, noun, true);
        }
        return;
      }
    }

    // 2. Từ DanhSachDaXoa → chọn "Khôi phục sang Khớp" → chuyển ngược về ThauKhopCongVang
    if (shName === SHEET_DELETED && col === 13 && val === "Khôi phục sang Khớp") {
      const rowRng = sh.getRange(row, 1, 1, 13);
      const disp = rowRng.getDisplayValues()[0];
      const forms = rowRng.getFormulas()[0];
      const code = String(disp[2] || "").trim();
      if (!code) return;
      const linkUrl = extractLinkUrl_(sh.getRange(row, 11).getRichTextValue(), forms[10]);

      const shMatched = ss.getSheetByName(SHEET_MATCHED);
      if (shMatched) {
        const existingM = collectExistingCodes(shMatched, 3);
        if (!existingM.has(code)) {
          const restoreRow = [
            "=ROW()-1", disp[1], code, disp[3], disp[4],
            disp[5], disp[6] || "Khớp thủ công", disp[7], disp[8], disp[9],
            linkUrl ? "Xem chi tiết" : (disp[10] || ""), nowStr, "Khớp"
          ];
          shMatched.insertRowsAfter(1, 1);
          shMatched.getRange(2, 1, 1, 13).setValues([restoreRow]).setWrap(true);
          setRichLink_(shMatched, 2, 11, linkUrl);
          regroupTabByDate_(shMatched, 13, 8, 10, 12, "gói khớp", false);
        }
      }
      sh.deleteRow(row);
    }
  } catch (_) {}
}

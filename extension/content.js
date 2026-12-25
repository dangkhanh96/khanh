/**
 * Golden Gate Medical Supplier JSC — Content Script for muasamcong.mof.gov.vn (v1.0.4)
 * Sử dụng trực tiếp Thanh Tìm Kiếm Nhanh đầu trang (ổn định 100%, không phụ thuộc dropdown/lịch AntD)
 * + đọc trực tiếp Mẫu số 01B (Phạm vi cung cấp hàng hóa) trong PDF.js viewer.
 */

(function () {
  if (window.__ggTenderMonitorLoadedV8) return;
  window.__ggTenderMonitorLoadedV8 = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function norm(str) {
    return String(str || "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function isHiddenByCss(el) {
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.hasAttribute && cur.hasAttribute("hidden")) return true;
      const st = window.getComputedStyle(cur);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (isHiddenByCss(el)) return false;
    // Khi cửa sổ đang thu nhỏ (minimized) dưới nền trên Windows, getBoundingClientRect() thường trả về 0x0
    if (document.hidden || window.innerWidth < 100 || window.innerHeight < 100) {
      return true;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function setNativeInputValue(input, value) {
    if (!input) return;
    input.focus();
    const proto = input.tagName === "TEXTAREA"
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function waitForPageReady(timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const spinners = Array.from(
        document.querySelectorAll(".ant-spin-spinning, .loading-spinner, [class*='loading-overlay']")
      ).filter(isVisible);
      const hasContent = (document.body?.innerText || "").trim().length > 120;
      if (hasContent && spinners.length === 0) {
        await sleep(400);
        return true;
      }
      await sleep(300);
    }
    return false;
  }

  /**
   * Tìm khung Thanh Tìm Kiếm Nhanh màu xanh đậm ở đầu trang
   * ("Tìm kiếm thông tin đấu thầu" + ô "Nhập từ khoá (ví dụ: IB000202 hoặc Mua sắm thiết bị)")
   */
  function findQuickSearchBanner() {
    const allInputs = Array.from(document.querySelectorAll("input[type='text'], input[type='search'], input:not([type])"));
    const matchKwInput = (inp) => {
      const ph = norm(inp.placeholder);
      return ph.includes("ib000202") || ph.includes("nhap tu khoa");
    };
    // Ưu tiên tuyệt đối ô tìm kiếm nhanh chính trên hero banner (input.egp-hero__input / input[name="keyword"])
    // Lưu ý: KHÔNG lọc theo placeholder trên heroInput vì khi chuyển sang YCBG, placeholder của ô này thay đổi!
    const heroInput =
      document.querySelector("input.egp-hero__input") ||
      document.querySelector('input[name="keyword"]');
    const nonHeaderInputs = allInputs.filter((inp) => inp.id !== "search-input");
    const kwInput =
      heroInput ||
      nonHeaderInputs.filter(isVisible).find(matchKwInput) ||
      nonHeaderInputs.find(matchKwInput) ||
      allInputs.filter(isVisible).find(matchKwInput) ||
      allInputs.find(matchKwInput);
    if (!kwInput) return { banner: null, kwInput: null, searchBtn: null, inputCount: allInputs.length };

    // Leo lên container chứa cả ô input lẫn hàng radio "Tìm theo :" / name="searchWith"
    let banner = kwInput.parentElement;
    for (let i = 0; i < 8 && banner; i++) {
      if (banner.querySelector('input[type="radio"][name="searchWith"]')) {
        break;
      }
      const txt = norm(banner.textContent || "");
      if (txt.includes("tim theo") && banner.querySelector('input[type="radio"]')) {
        break;
      }
      banner = banner.parentElement;
    }

    // Tìm nút kính lúp tìm kiếm nằm ngay sát ô kwInput (ưu tiên button.egp-hero__btn)
    let searchBtn =
      (kwInput.parentElement && kwInput.parentElement.querySelector("button.egp-hero__btn, button[title*='Tìm kiếm']")) ||
      (banner && banner.querySelector("button.egp-hero__btn"));
    if (!searchBtn) {
      const searchContainers = [kwInput.parentElement, kwInput.parentElement?.parentElement].filter(Boolean);
      for (const box of searchContainers) {
        const clickables = Array.from(box.querySelectorAll("button, [role='button'], span, div, a")).filter(isVisible);
        searchBtn = clickables.find((el) => {
          if (el === kwInput || el.contains(kwInput)) return false;
          const txt = norm(el.textContent);
          if (txt.includes("nang cao") || txt.includes("huong dan") || txt.includes("du lieu")) return false;
          if (el.tagName === "BUTTON") return true;
          if (el.querySelector("svg, i, img") && txt.length <= 12) return true;
          return false;
        });
        if (searchBtn) break;
      }
    }

    return { banner: banner || document.body, kwInput, searchBtn, inputCount: allInputs.length };
  }

  function selectQuickSearchRadio(banner, radioMode) {
    const heroRadios = Array.from(banner.querySelectorAll('input[type="radio"][name="searchWith"]'));
    const radios = heroRadios.length > 0 ? heroRadios : Array.from(banner.querySelectorAll('input[type="radio"]'));
    for (const r of radios) {
      const labelEl =
        (r.id && document.querySelector(`label[for="${r.id}"]`)) ||
        r.closest("label") ||
        r.parentElement;
      if (!labelEl || !isVisible(labelEl)) continue;
      const txt = norm(labelEl.textContent);

      let isMatch = false;
      if (radioMode === "ETBMT") {
        isMatch = txt.includes("so tbmt") && !txt.includes("rut gon");
      } else if (radioMode === "CGTTRG") {
        isMatch = txt.includes("chao gia truc tuyen rut gon") || txt.includes("rut gon");
      } else if (radioMode === "YCBG") {
        isMatch = txt === "ycbg" || txt.startsWith("ycbg") || txt.includes("yeu cau bao gia");
      } else if (radioMode === "KHLCNT") {
        isMatch = txt === "khlcnt" || txt.includes("khlcnt") || txt.includes("ke hoach lua chon");
      }

      if (isMatch) {
        if (!r.checked) {
          labelEl.click();
          if (!r.checked) r.click();
          r.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return true;
      }
    }
    return false;
  }

  function ensureInvestorCheckboxUnchecked(banner) {
    const cbs = Array.from(banner.querySelectorAll('input[type="checkbox"]'));
    for (const cb of cbs) {
      const labelEl =
        (cb.id && document.querySelector(`label[for="${cb.id}"]`)) ||
        cb.closest("label") ||
        cb.parentElement;
      if (!labelEl) continue;
      const txt = norm(labelEl.textContent);
      if (txt.includes("chu dau tu") && cb.checked) {
        labelEl.click();
        if (cb.checked) cb.click();
      }
    }
  }

  /**
   * Bước 1 (KHÔNG dùng sleep/setTimeout để tránh bị Chrome bóp timer 60s trên cửa sổ thu nhỏ):
   * Chọn radio + điền từ khóa + bấm kính lúp ngay lập tức!
   */
  function fillAndSubmitQuickSearchSync(payload) {
    const { radioMode, keyword } = payload;
    const found = findQuickSearchBanner();
    const { banner, kwInput, searchBtn } = found;
    if (!kwInput) {
      return {
        ok: false,
        retryable: true,
        error: `Không tìm thấy ô tìm kiếm nhanh (w=${window.innerWidth}, hidden=${document.hidden}, inputs=${found.inputCount || 0}, title="${(document.title || "").slice(0, 40)}").`,
        debug: { kwOk: false }
      };
    }

    const prevCardSignature = getCardSignature();

    // Chọn đúng radio: Số TBMT / Tên gói thầu | TBMT chào giá trực tuyến rút gọn | YCBG
    const radioOk = selectQuickSearchRadio(banner, radioMode);
    ensureInvestorCheckboxUnchecked(banner);

    // Điền từ khóa sạch (1 cụm từ chuẩn, không dấu ngoặc kép/phẩy)
    setNativeInputValue(kwInput, keyword);

    // Bấm kính lúp NGAY LẬP TỨC (không bọc setTimeout để không bao giờ bị Chrome bóp timer trên cửa sổ thu nhỏ!)
    try {
      if (searchBtn) {
        searchBtn.click();
      } else {
        kwInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
      }
    } catch (_) {}

    return {
      ok: true,
      submitted: true,
      prevCardSignature,
      debug: { radioOk, kwOk: true, btnOk: Boolean(searchBtn) }
    };
  }

  function getCardSignature() {
    const cards = Array.from(document.querySelectorAll("p.content__body__left__item__infor__code, div.content__body__left__item"));
    if (cards.length === 0) return "";
    const first = (cards[0].textContent || "").trim().slice(0, 50);
    return `${cards.length}|${first}`;
  }

  function checkPageState() {
    const spinners = Array.from(
      document.querySelectorAll(".ant-spin-spinning, .loading-spinner, [class*='loading-overlay']")
    ).filter(isVisible);
    const bodyTxt = norm(document.body?.innerText || "");
    const isEmpty =
      bodyTxt.includes("khong tim thay ket qua") ||
      bodyTxt.includes("tim thay 0 ket qua") ||
      bodyTxt.includes("khong co du lieu");
    const cardsCount = document.querySelectorAll("div.content__body__left__item").length;
    let isPageSize50 = true;
    const selects = Array.from(document.querySelectorAll("select")).filter(isVisible);
    for (const sel of selects) {
      const has50 = Array.from(sel.options || []).some((o) => String(o.value) === "50" || String(o.text).trim() === "50");
      if (has50) {
        isPageSize50 = String(sel.value) === "50";
        break;
      }
    }
    return {
      ok: true,
      hasSpinners: spinners.length > 0,
      hasContent: bodyTxt.length > 120,
      cardSignature: getCardSignature(),
      cardsCount,
      isEmpty,
      isPageSize50
    };
  }

  function setPageSize50Sync() {
    const selects = Array.from(document.querySelectorAll("select")).filter(isVisible);
    for (const sel of selects) {
      const has50 = Array.from(sel.options || []).some((o) => String(o.value) === "50" || String(o.text).trim() === "50");
      if (has50) {
        if (String(sel.value) !== "50") {
          sel.value = "50";
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          return { ok: true, changed: true };
        }
        return { ok: true, changed: false };
      }
    }
    return { ok: true, changed: false };
  }

  function extractResultCards(noticeType) {
    const cards = Array.from(document.querySelectorAll("div.content__body__left__item")).filter(isVisible);
    const seen = new Set();
    const results = [];

    for (const card of cards) {
      const link = card.querySelector('div.content__body__left__item__infor__contract a[href], a[href*="render=detail-v2"]');
      if (!link || !link.href) continue;

      const href = link.href;
      const codeEl = card.querySelector("p.content__body__left__item__infor__code");
      const codeRaw = codeEl ? codeEl.textContent : (card.innerText || "");
      let code = "";
      const mCode = codeRaw.match(/\b((?:IB|RQ|PL)\d{8,12}(?:-\d{2})?)\b/i);
      if (mCode) {
        code = mCode[1].toUpperCase();
      } else {
        try {
          const u = new URL(href);
          const n = u.searchParams.get("notifyNo") || u.searchParams.get("planNo");
          if (n && n !== "undefined") code = n.toUpperCase();
        } catch (_) {}
      }
      if (!code || seen.has(code)) continue;
      seen.add(code);

      const nameEl = card.querySelector("h5.content__body__left__item__infor__contract__name") || link;
      const title = (nameEl.innerText || nameEl.textContent || "").replace(/\s+/g, " ").trim();

      let hospital = "";
      let publishDate = "";
      let locationText = "";
      let fieldText = "";
      let budgetText = "";

      const h6s = Array.from(card.querySelectorAll("div.content__body__left__item__infor__contract__other h6, h6"));
      for (const h6 of h6s) {
        const raw = (h6.innerText || h6.textContent || "").replace(/\s+/g, " ").trim();
        const n = norm(raw);
        const spanVal = (h6.querySelector("span")?.innerText || "").replace(/\s+/g, " ").trim();
        const afterColon = spanVal || (raw.includes(":") ? raw.split(":").slice(1).join(":").trim() : "");
        if (n.startsWith("chu dau tu") || n.startsWith("ben moi thau") || n.startsWith("don vi yeu cau")) {
          if (!hospital) hospital = afterColon;
        } else if (n.startsWith("ngay dang tai") || n.startsWith("thoi diem dang tai")) {
          if (!publishDate) publishDate = afterColon;
        } else if (n.startsWith("dia diem")) {
          if (!locationText) locationText = afterColon.replace(/;\s*$/, "").trim();
        } else if (n.startsWith("linh vuc")) {
          if (!fieldText) fieldText = afterColon;
        } else if (n.startsWith("du toan mua sam") || n.startsWith("tong muc dau tu")) {
          if (!budgetText) budgetText = afterColon;
        }
      }

      if (noticeType === "KHLCNT" && !fieldText) {
        fieldText = budgetText ? `KHLCNT • Dự toán: ${budgetText}` : "KHLCNT (Kế hoạch lựa chọn nhà thầu)";
      }

      let closeDate = "";
      const rightCol = card.querySelector("div.content__body__right__item__infor__contract");
      if (rightCol) {
        const h5s = Array.from(rightCol.querySelectorAll("h5")).map((x) => (x.innerText || "").trim()).filter(Boolean);
        if (noticeType === "KHLCNT") {
          const appr = h5s.find((x) => /\d{2}\/\d{2}\/\d{4}/.test(x)) || h5s[0] || "";
          closeDate = appr ? `KHLCNT (Phê duyệt: ${appr})` : "KHLCNT (Chưa mở thầu)";
        } else if (h5s.length >= 2 && /\d{2}\/\d{2}\/\d{4}/.test(h5s[1])) {
          closeDate = `${h5s[1]} ${h5s[0]}`;
        } else if (h5s.length >= 1) {
          closeDate = h5s[0];
        }
      }

      // Lọc bỏ gói không phải Hàng hóa nếu thẻ E-TBMT có ghi rõ Lĩnh vực (Xây lắp / Tư vấn / Phi tư vấn)
      if (noticeType !== "KHLCNT" && fieldText) {
        const fNorm = norm(fieldText);
        if (fNorm && !fNorm.includes("hang hoa") && !fNorm.includes("hon hop")) {
          continue;
        }
      }

      results.push({
        type: noticeType,
        code,
        title,
        hospital,
        location: locationText,
        publishDate,
        closeDate,
        field: fieldText,
        url: href
      });
    }

    return results;
  }

  async function extractResultsFromPage(payload) {
    const noticeType = (payload && payload.noticeType) || "E-TBMT";
    const prevSig = (payload && payload.prevCardSignature) || "";

    // Chờ kết quả thay đổi so với lần trước (nếu SPA cập nhật tại chỗ) tối đa 8 giây
    const waitStart = Date.now();
    while (Date.now() - waitStart < 8000) {
      await waitForPageReady(6000);
      const curSig = getCardSignature();
      const bodyTxt = norm(document.body?.innerText || "");
      if (bodyTxt.includes("khong tim thay ket qua") || bodyTxt.includes("tim thay 0 ket qua")) {
        break;
      }
      if (curSig && (!prevSig || curSig !== prevSig)) {
        break;
      }
      await sleep(400);
    }

    try {
      await setPageSize50();
    } catch (_) {}

    const items = extractResultCards(noticeType);
    return {
      ok: true,
      items,
      totalExtracted: items.length,
      href: location.href
    };
  }

  function extractTextAfterLabel(text, labels) {
    for (const lb of labels) {
      const re = new RegExp(`${lb}\\s*[:：]?\\s*([^\\n]+)`, "i");
      const m = text.match(re);
      if (m && m[1]) return m[1].trim();
    }
    return "";
  }

  function getMainContentText() {
    const selectors = [
      "[class*='content__body']",
      "#info-general",
      ".portlet-body",
      "main"
    ];
    for (const sel of selectors) {
      const node = document.querySelector(sel);
      if (node && isVisible(node)) {
        const clone = node.cloneNode(true);
        clone.querySelectorAll("header, footer, nav, script, style").forEach((n) => n.remove());
        const txt = (clone.innerText || clone.textContent || "").trim();
        if (txt.length > 100) return txt;
      }
    }
    return (document.body?.innerText || "").trim();
  }

  async function inspectDetailPage() {
    await waitForPageReady(15000);
    await sleep(500);

    const mainText = getMainContentText();
    const itemRows = [];

    const collectTables = () => {
      const rows = Array.from(document.querySelectorAll("table tbody tr, .ant-table-tbody tr")).filter(isVisible);
      for (const tr of rows) {
        const t = (tr.innerText || "").replace(/\s+/g, " ").trim();
        if (t && t.length > 5 && !itemRows.includes(t)) {
          itemRows.push(t);
        }
      }
    };
    collectTables();

    let locationText = extractTextAfterLabel(mainText, [
      "Địa điểm thực hiện",
      "Địa chỉ đơn vị yêu cầu báo giá",
      "Địa điểm"
    ]);
    if (locationText) {
      const locNorm = norm(locationText);
      if (locNorm.includes("thoi gian dang tai") || locNorm.includes("chu dau tu") || locNorm.includes("so luong goi thau")) {
        locationText = "";
      }
    }
    const hospital = extractTextAfterLabel(mainText, [
      "Chủ đầu tư",
      "Đơn vị yêu cầu báo giá",
      "Bên mời thầu"
    ]);
    const closeDate = extractTextAfterLabel(mainText, [
      "Thời điểm đóng thầu",
      "Thời hạn tiếp nhận báo giá",
      "Thời gian nhận báo giá",
      "Thời điểm kết thúc chào giá"
    ]);
    const publishDate = extractTextAfterLabel(mainText, [
      "Thời điểm đăng tải",
      "Ngày đăng tải"
    ]);

    // Nếu là trang chi tiết KHLCNT: tự bấm sang tab "Thông tin gói thầu" để đọc tên các gói thầu con & dự toán
    let extraPlanText = "";
    const planPkgTab = Array.from(document.querySelectorAll("a.tags-tab, a, .ant-tabs-tab, li, button, span")).find(
      (el) => isVisible(el) && norm(el.textContent) === "thong tin goi thau"
    );
    if (planPkgTab) {
      try {
        planPkgTab.scrollIntoView({ block: "center" });
        planPkgTab.click();
        await sleep(900);
        await waitForPageReady(6000);
        collectTables();
        extraPlanText = getMainContentText();
      } catch (_) {}
    }

    // Nếu là E-TBMT: tự bấm "Hồ sơ mời thầu" -> "1.5 Biểu mẫu mời thầu" (mở popup PDF.js Mẫu 01B)
    let triggeredViewerPopup = false;
    const hsmtTab =
      document.querySelector('a[href="#file-tender-invitation"]') ||
      Array.from(document.querySelectorAll("a.tags-tab, a, .ant-tabs-tab")).find(
        (el) => isVisible(el) && norm(el.textContent) === "ho so moi thau"
      );

    if (hsmtTab) {
      hsmtTab.scrollIntoView({ block: "center" });
      hsmtTab.click();
      await sleep(1000);
      await waitForPageReady(8000);

      const allClickables = Array.from(document.querySelectorAll("span.tags-fileAttach, a, button")).filter(isVisible);
      const fallbackNodes = Array.from(document.querySelectorAll("span, td, div")).filter((el) => isVisible(el) && el.children.length === 0);
      const findMatch = (list) =>
        list.find((el) => norm(el.textContent).includes("tai tat ca bieu mau webform")) ||
        list.find((el) => norm(el.textContent).includes("1.5 bieu mau moi thau")) ||
        list.find((el) => {
          const t = norm(el.textContent);
          return t === "bieu mau moi thau" || (t.includes("bieu mau moi thau") && !t.includes("chuong iv") && !t.includes("va du thau"));
        }) ||
        list.find((el) => norm(el.textContent).includes("pham vi cung cap"));
      const bieuMauLink = findMatch(allClickables) || findMatch(fallbackNodes);

      if (bieuMauLink) {
        triggeredViewerPopup = true;
        try {
          bieuMauLink.scrollIntoView({ block: "center" });
          bieuMauLink.click();
          await sleep(400);
        } catch (_) {}
      }
    }

    const combinedDetail = extraPlanText ? `${mainText}\n${extraPlanText}` : mainText;
    return {
      ok: true,
      fullText: combinedDetail.slice(0, 50000),
      itemRows: itemRows.slice(0, 200),
      location: locationText,
      hospital,
      closeDate,
      publishDate,
      triggeredViewerPopup
    };
  }

  async function extractPdfViewerText() {
    const start = Date.now();
    let combined = "";
    const lines = [];

    while (Date.now() - start < 14000) {
      const spans = Array.from(document.querySelectorAll(".textLayer span, .pdfViewer span"));
      if (spans.length > 5) {
        await sleep(800);
        break;
      }
      await sleep(350);
    }

    const pages = Array.from(document.querySelectorAll(".page"));
    if (pages.length > 0) {
      const maxPages = Math.min(pages.length, 200);
      for (let i = 0; i < maxPages; i++) {
        const page = pages[i];
        page.scrollIntoView({ block: "start" });
        // Đợi ngắn cho textLayer của trang hiện tại render xong (tối đa ~350ms/trang)
        for (let t = 0; t < 5; t++) {
          if (page.querySelectorAll(".textLayer span").length > 3) break;
          await sleep(70);
        }
        const spans = Array.from(page.querySelectorAll(".textLayer span"))
          .map((s) => (s.textContent || "").trim())
          .filter(Boolean);
        if (spans.length > 0) {
          const pageText = spans.join(" ");
          combined += "\n" + pageText;
          const chunks = pageText.split(/(?=\bPP\d{8,12}\b)/g);
          for (const ch of chunks) {
            const clean = ch.replace(/\s+/g, " ").trim();
            if (clean.length > 10) lines.push(clean.slice(0, 180));
          }
        }
      }
    }

    if (!combined.trim()) {
      combined = (document.body?.innerText || "").trim();
    }

    return {
      ok: true,
      text: combined.slice(0, 300000),
      lines: lines.slice(0, 600),
      totalPages: pages.length
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.action) return false;

    if (msg.action === "PING") {
      sendResponse({ ok: true, href: location.href });
      return false;
    }

    if (msg.action === "FILL_AND_SUBMIT_QUICK_SEARCH") {
      try {
        sendResponse(fillAndSubmitQuickSearchSync(msg.payload));
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return false;
    }

    if (msg.action === "CHECK_PAGE_STATE") {
      try {
        sendResponse(checkPageState());
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return false;
    }

    if (msg.action === "SET_PAGE_SIZE_50") {
      try {
        sendResponse(setPageSize50Sync());
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return false;
    }

    if (msg.action === "EXTRACT_RESULTS_SYNC" || msg.action === "EXTRACT_RESULTS") {
      try {
        const noticeType = (msg.payload && msg.payload.noticeType) || "E-TBMT";
        const items = extractResultCards(noticeType);
        sendResponse({ ok: true, items, totalExtracted: items.length, href: location.href });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return false;
    }

    if (msg.action === "INSPECT_DETAIL") {
      inspectDetailPage()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.action === "EXTRACT_PDF_VIEWER") {
      extractPdfViewerText()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    return false;
  });
})();

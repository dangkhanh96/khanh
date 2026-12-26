import json
import os
import sys
import tempfile
import time
import urllib.request
from playwright.sync_api import sync_playwright

EXT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "extension"))
APPS_SCRIPT_URL = (os.environ.get("APPS_SCRIPT_URL") or "").strip()
SECRET_KEY = (os.environ.get("SECRET_KEY") or "GOLDENGATE2026").strip()
LOOKBACK_DAYS = int(os.environ.get("LOOKBACK_DAYS") or "7")
MAX_DETAILS = int(os.environ.get("MAX_DETAILS") or "30")


def fetch_checked_codes():
    if not APPS_SCRIPT_URL:
        print("ERROR: Thiếu biến môi trường APPS_SCRIPT_URL (hãy thêm vào GitHub Secrets).", flush=True)
        sys.exit(1)
    url = f"{APPS_SCRIPT_URL}?action=config&secret={SECRET_KEY}"
    req = urllib.request.Request(url, headers={"User-Agent": "GoldenGate-CloudScanner/1.7.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    data = json.loads(raw)
    if not data.get("ok"):
        raise RuntimeError(f"Apps Script trả về lỗi: {data.get('error')}")
    codes = data.get("checkedCodes") or []
    print(f"Đã tải {len(codes)} mã đã kiểm tra từ Google Sheets (serverTime={data.get('serverTime')}).", flush=True)
    return codes


def main():
    checked_codes = fetch_checked_codes()
    user_data_dir = tempfile.mkdtemp(prefix="gg_gh_actions_")
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            user_data_dir,
            headless=False,
            ignore_default_args=["--disable-extensions"],
            args=[
                f"--disable-extensions-except={EXT_DIR}",
                f"--load-extension={EXT_DIR}",
                "--no-sandbox",
                "--disable-dev-shm-usage",
            ],
            viewport={"width": 1366, "height": 860},
        )
        try:
            sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=20000)
            ext_id = sw.url.split("/")[2]
            print(f"Extension loaded: {ext_id}", flush=True)

            dash = ctx.pages[0]
            dash.goto(f"chrome-extension://{ext_id}/dashboard.html", wait_until="domcontentloaded")
            time.sleep(1.5)

            sw.evaluate(
                """async ({ codes, webAppUrl, secretKey, lookbackDays, maxDetails }) => {
                    await chrome.storage.local.set({
                        localCheckedCodes: codes,
                        localMatchedTenders: [],
                        lastNewTenders: [],
                        logs: [],
                        settings: {
                            autoEnabled: false,
                            intervalMinutes: "daily_8_14",
                            lookbackDays,
                            maxDetailsPerScan: maxDetails,
                            includeGroupMatches: true,
                            webAppUrl,
                            secretKey
                        }
                    });
                }""",
                {
                    "codes": checked_codes,
                    "webAppUrl": APPS_SCRIPT_URL,
                    "secretKey": SECRET_KEY,
                    "lookbackDays": LOOKBACK_DAYS,
                    "maxDetails": MAX_DETAILS,
                },
            )

            print(f"Bắt đầu quét tự động (lookback={LOOKBACK_DAYS} ngày, maxDetails={MAX_DETAILS})...", flush=True)
            dash.click("#btnScanNew")

            start_t = time.time()
            last_log_count = 0
            while time.time() - start_t < 1200:
                time.sleep(3)
                snap = sw.evaluate(
                    """async () => {
                        const d = await chrome.storage.local.get(["scanState", "logs"]);
                        return { status: d.scanState?.status || "unknown", logs: d.logs || [] };
                    }"""
                )
                logs = snap["logs"]
                if len(logs) > last_log_count:
                    for entry in reversed(logs[: len(logs) - last_log_count]):
                        print(" ", entry, flush=True)
                    last_log_count = len(logs)
                if snap["status"] in ("idle", "error") and last_log_count > 3:
                    if snap["status"] == "error":
                        print("CẢNH BÁO: Lượt quét kết thúc với trạng thái error.", flush=True)
                    break

            time.sleep(2)
            summary = sw.evaluate(
                """async () => {
                    const d = await chrome.storage.local.get(["scanState", "localMatchedTenders", "lastNewTenders"]);
                    return {
                        lastMessage: d.scanState?.lastMessage || "",
                        matchedCount: (d.localMatchedTenders || []).length,
                        newCount: (d.lastNewTenders || []).length,
                        matchedTenders: d.localMatchedTenders || [],
                        newTenders: d.lastNewTenders || []
                    };
                }"""
            )
            update_portal_json(summary.get("newTenders") or [], summary.get("matchedTenders") or [])
            print("HOÀN TẤT:", json.dumps({
                "lastMessage": summary.get("lastMessage", ""),
                "matchedCount": summary.get("matchedCount", 0),
                "newCount": summary.get("newCount", 0),
            }, ensure_ascii=False), flush=True)
        finally:
            ctx.close()


def update_portal_json(new_tenders, matched_tenders):
    import re
    from datetime import datetime, timezone, timedelta

    data_path = os.path.join(os.path.dirname(__file__), "docs", "data.json")
    if not os.path.exists(data_path):
        return
    try:
        with open(data_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as exc:
        print(f"Không đọc được docs/data.json: {exc}", flush=True)
        return

    pfx = data.get("pfx") or ""
    vn_now = (datetime.now(timezone.utc) + timedelta(hours=7)).strftime("%H:%M %d/%m/%Y")
    data["updated"] = vn_now

    provinces = [
        "TP.HCM", "Thành phố Hồ Chí Minh", "Hồ Chí Minh",
        "Cần Thơ", "Đà Nẵng", "Huế", "Quảng Trị", "Quảng Ngãi",
        "Gia Lai", "Khánh Hòa", "Đắk Lắk", "Lâm Đồng",
        "Đồng Nai", "Tây Ninh", "Đồng Tháp", "Vĩnh Long", "An Giang", "Cà Mau",
        "Long An", "Bình Dương", "Bình Thuận", "Bà Rịa", "Kiên Giang", "Tiền Giang", "Bến Tre", "Hậu Giang", "Sóc Trăng", "Trà Vinh", "Bạc Liêu", "Kon Tum", "Đắk Nông", "Phú Yên", "Bình Định", "Quảng Nam", "Ninh Thuận"
    ]

    def get_prov(loc):
        s = str(loc or "")
        for p in provinces:
            if p.lower() in s.lower():
                return "TP.HCM" if p in ("Thành phố Hồ Chí Minh", "Hồ Chí Minh") else p
        parts = [x.strip() for x in re.split(r"[-,]", s) if x.strip()]
        return parts[-1] if parts else "Khác"

    def get_dk(dstr):
        m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", str(dstr or ""))
        return f"{int(m.group(1)):02d}/{int(m.group(2)):02d}/{m.group(3)}" if m else ""

    def to_ts(dstr):
        m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", str(dstr or ""))
        if not m:
            return 0
        t = re.search(r"(\d{1,2}):(\d{2})", str(dstr or ""))
        hh, mm = (int(t.group(1)), int(t.group(2))) if t else (0, 0)
        return (((int(m.group(3)) * 100 + int(m.group(2))) * 100 + int(m.group(1))) * 100 + hh) * 100 + mm

    def to_compact(t, include_match=False):
        u = str(t.get("url") or "")
        if pfx and u.startswith(pfx):
            u = "~" + u[len(pfx):]
        st = str(t.get("status") or "").lower()
        is_khop = 1 if ("khớp" in st and "không khớp" not in st) else 0
        obj = {
            "h": str(t.get("hospital") or "").strip(),
            "c": str(t.get("code") or "").strip(),
            "t": str(t.get("type") or "").strip(),
            "n": str(t.get("title") or "").strip(),
            "p": get_prov(t.get("location")),
            "d": str(t.get("publishDate") or "").strip(),
            "dk": get_dk(t.get("publishDate")),
            "e": str(t.get("closeDate") or "").strip(),
            "u": u,
            "s": 1 if include_match else is_khop,
        }
        if include_match:
            obj["m"] = str(t.get("matchedItems") or "")[:320]
            obj["l"] = str(t.get("matchLevel") or "")
        return obj

    def merge_list(existing_list, incoming, include_match=False):
        by_code = {x["c"]: x for x in existing_list if x.get("c")}
        for t in incoming:
            code = str(t.get("code") or "").strip()
            if not code or code.upper().startswith("PL"):
                continue
            by_code[code] = to_compact(t, include_match)
        merged = list(by_code.values())
        merged.sort(key=lambda x: to_ts(x.get("d")), reverse=True)
        return merged[:300]

    etbmt_in = [t for t in new_tenders if not str(t.get("code") or "").upper().startswith(("RQ", "PL")) and "báo giá" not in str(t.get("type") or "").lower()]
    ycbg_in = [t for t in new_tenders if str(t.get("code") or "").upper().startswith("RQ") or "báo giá" in str(t.get("type") or "").lower()]

    data["etbmt"] = merge_list(data.get("etbmt") or [], etbmt_in, False)
    data["ycbg"] = merge_list(data.get("ycbg") or [], ycbg_in, False)
    data["matched"] = merge_list(data.get("matched") or [], matched_tenders, True)

    with open(data_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Đã cập nhật docs/data.json ({len(data['matched'])} khớp, {len(data['etbmt'])} E-TBMT, {len(data['ycbg'])} YCBG, updated={vn_now}).", flush=True)


if __name__ == "__main__":
    main()

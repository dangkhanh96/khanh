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
                        newCount: (d.lastNewTenders || []).length
                    };
                }"""
            )
            print("HOÀN TẤT:", json.dumps(summary, ensure_ascii=False), flush=True)
        finally:
            ctx.close()


if __name__ == "__main__":
    main()

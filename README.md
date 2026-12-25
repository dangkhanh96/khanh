# Golden Gate – Quét Thầu Y Tế Tự Động 24/7 (0 Đồng • 0 Token AI)

Hệ thống tự động quét **E-TBMT** và **Yêu cầu báo giá (YCBG)** trên `muasamcong.mof.gov.vn` (từ Quảng Trị trở vào Nam), đọc sâu toàn bộ biểu mẫu webform (tới 2.500 trang) để đối chiếu 14 dòng sản phẩm **Golden Gate Neuro/Spine** và đồng bộ thẳng lên Google Sheets.

## Lịch chạy tự động (tắt máy tính vẫn chạy)
- **08:00 sáng** hàng ngày (giờ Việt Nam)
- **14:00 chiều** hàng ngày (giờ Việt Nam)
- **Chạy thủ công bất cứ lúc nào:** Vào tab **Actions** → chọn **Golden Gate – Quét Thầu Y Tế Tự Động** → bấm **Run workflow**.

## Cài đặt 1 lần duy nhất (GitHub Secrets)
Vào **Settings → Secrets and variables → Actions → New repository secret**, thêm:
1. `APPS_SCRIPT_URL`: đường link Web App Google Apps Script (`/exec`) của bạn.
2. `SECRET_KEY`: `GOLDENGATE2026` *(tùy chọn, mặc định là `GOLDENGATE2026`)*.

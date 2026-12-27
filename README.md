# Phòng Học Nhỏ (Focus Room) — by 3107

Không gian học tập và tập trung phong cách **Cozy Analog Study** (bàn học ấm áp, tinh tế), hỗ trợ cả trình duyệt lẫn **phần mềm cài đặt Windows (`.exe`)**.

> Thương hiệu & Bản quyền: **© 2026 3107**

---

## Dùng ngay bản Web

Mở trực tiếp trên trình duyệt (máy tính & điện thoại, không cần cài đặt):

- **Link Web chính thức (Vercel):** **[https://phong-hoc-nho-3107.vercel.app](https://phong-hoc-nho-3107.vercel.app)**
- **Link dự phòng (GitHub Pages):** [https://hnit3107.github.io/focus-room/](https://hnit3107.github.io/focus-room/)
- **Đồng bộ 100% với bản Windows `.exe`:** Cùng mã nguồn, cùng giao diện, cùng tài khoản **Supabase** (đăng nhập trên web hay trên app `.exe` đều tự đồng bộ chung mọi giấy note, lịch học, chuỗi ngày, preset và nhạc YouTube).

---

## Tải bản dùng thử cho Windows (v1.2.3)

Tải trực tiếp tại trang **[GitHub Releases — Bản mới nhất](https://github.com/hnit3107/focus-room/releases/latest)**:

- **Bản chạy ngay không cần cài (Portable):** `PhongHocNho-3107-ChayNgay-Portable-v1.2.3.zip`
- **Bản cài đặt đầy đủ Windows (Setup):** `PhongHocNho-3107-CaiDat-Windows-v1.2.3.zip`

> **Lưu ý Windows SmartScreen:** Vì đây là ứng dụng indie chưa mua chứng chỉ ký số thương mại, lần mở đầu Windows có thể hiện cảnh báo màu xanh. Bạn chỉ cần bấm **More info** (Thông tin thêm) → **Run anyway** (Vẫn chạy).

---

## Tính năng nổi bật

- **2 chế độ ánh sáng ấm cúng:** *Đèn bàn tối* (mặc định) và *Giấy ban ngày*.
- **Đồng hồ Pomodoro & Chế độ Zen:** Tập trung / Nghỉ ngắn / Nghỉ dài, tùy chỉnh thời lượng & số phiên, đếm theo timestamp thực, chuông báo offline Web Audio (3 kiểu), phím tắt nhanh (`Space`, `R`, `M`, `F`, `Esc`).
- **Chuông báo hết giờ reo liên tục:** Khi hết giờ, chuông lặp liên tục tới khi bạn chủ động bấm **Tắt chuông** (trên app, đồng hồ nổi, khay hệ thống hoặc phím `Esc`) để nhắc nhở tối đa.
- **Chạy nền & Đồng hồ nổi (Always-on-top):** Thu nhỏ app vẫn giữ trên thanh tác vụ Windows (Taskbar) để mở lại nhanh, đồng thời hiện đồng hồ đếm ngược nổi kèm **đồng hồ cát SVG động** chảy cát theo thời gian thực (và hỗ trợ Document PiP trên Chrome/Edge).
- **6 âm thanh nền 100% offline:** *Tiếng mưa*, *Quán cà phê*, *Gõ phím cơ*, *Lò sưởi củi*, *Đêm hè*, *Quạt bàn êm* (tổng hợp trực tiếp bằng Web Audio API, không phụ thuộc link MP3 ngoài), kèm lưu preset riêng & hẹn giờ tắt.
- **Tìm & phát nhạc thông minh (không hiện video):** Gõ tên bài hát/ca sĩ hoặc dán link YouTube đều tự phát ngay với thẻ phát chỉ có âm thanh gọn nhẹ (ảnh bìa `48×48`, Phát/Tạm dừng, Lưu, Dừng & thanh âm lượng độc lập với âm thanh nền). Tự chuyển bài khác nếu bị chủ kênh chặn nhúng.
- **Giấy note (Sticky Notes) & Sổ nháp:** 4 tông màu pastel, nghiêng tự nhiên, kéo-thả sắp xếp, ghim vào đồng hồ Pomodoro và tự hoàn thành khi xong đủ phiên.
- **Nhật ký tập trung:** Biểu đồ 7/30 ngày, lịch ngày, heatmap 12 tuần, mục tiêu mỗi ngày và sao lưu JSON.
- **Đồng bộ đám mây theo từng bản ghi (`updated_at`):** Không đăng nhập vẫn lưu đầy đủ trên máy. Khi đăng nhập, từng ghi chú, phiên học và cài đặt được đồng bộ & gộp độc lập qua Supabase (hỗ trợ học offline và tự đẩy khi có mạng lại), kèm **đổi tên hiển thị** đồng bộ & **quên / đổi mật khẩu**.
- **Chế độ Demo tách biệt:** Dữ liệu mẫu chỉ dùng xem thử biểu đồ, có nhãn rõ ràng, không cộng vào chuỗi ngày thật và không đẩy lên cloud.
- **Phòng học chung & Chat Realtime (Supabase):** Tạo/vào phòng bằng mã hoặc link `?room=CODE`, hiển thị thời gian tập trung cá nhân của từng thành viên, đồng bộ 3 lớp chống mất trạng thái và trò chuyện trực tiếp trong phiên.
- **Electron scheme cố định (`app://phonghocnho/`):** Dữ liệu cục bộ không phụ thuộc cổng mạng động khi mở lại ứng dụng Windows.
- **Tối ưu RAM/GPU:** Con trỏ giọt mực thu gọn hộp lọc `180×180px` và tự dừng animation khi đứng yên, canvas mưa `DPR=1`, khởi tạo lười kênh âm thanh và giải phóng tiến trình đồng hồ nổi (`miniWindow`) khi không hiển thị.
- **Con trỏ giọt mực (Blob Cursor):** Mặc định bật (ẩn con trỏ chuột hệ thống trên desktop và chỉ hiện 3 giọt mực đồng bộ màu giao diện; có thể tắt/bật bất cứ lúc nào trong **Cài đặt → Con trỏ giọt mực**).

---

## Công nghệ sử dụng

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, Lucide Icons
- **Âm thanh:** Web Audio API (100% offline synthesis)
- **Cloud Sync & Auth:** Supabase
- **Desktop App:** Electron, electron-builder (`nsis` & `portable`)

---

## Chạy & đóng gói từ mã nguồn

```bash
# 1. Cài đặt thư viện
npm install

# 2. (Tùy chọn) Tạo file .env.local từ .env.example nếu muốn bật đồng bộ Supabase
# VITE_SUPABASE_URL=https://your-project-ref.supabase.co
# VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here

# 3. Chạy bản web phát triển
npm run dev

# 4. Build bản web production
npm run build

# 5. Đóng gói phần mềm Windows (.exe)
npm run desktop:build
```

---

## Liên hệ & Bản quyền

- **Tác giả / Thương hiệu:** 3107
- **Email:** [tigergaming751@gmail.com](mailto:tigergaming751@gmail.com)
- **GitHub:** [github.com/hnit3107](https://github.com/hnit3107)
- **Giấy phép:** [MIT License](./LICENSE) — Copyright © 2026 3107

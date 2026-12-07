# MySpace – Kho lưu trữ cá nhân

Website HTML/CSS/JavaScript thuần, dùng Supabase Auth (Google), PostgreSQL và Supabase Storage. Có thể deploy lên GitHub Pages.

## 1. Cấu hình Supabase

1. Tạo project tại https://supabase.com/.
2. Mở **SQL Editor**, dán toàn bộ nội dung `supabase.sql` và chạy.
3. Vào **Project Settings → API** (hoặc API Keys), lấy Project URL và publishable/anon key.
4. Mở `config.js`, điền hai giá trị:

```js
window.SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
window.SUPABASE_ANON_KEY = "YOUR_PUBLISHABLE_OR_ANON_KEY";
```

Chỉ đưa publishable/anon key vào website. Không bao giờ đưa `service_role` key vào mã nguồn frontend hoặc GitHub.

## 2. Bật đăng nhập Google

1. Trong Google Cloud Console, tạo/chọn project.
2. Cấu hình OAuth consent screen và tạo OAuth Client ID loại **Web application**.
3. Trong Supabase: **Authentication → Providers → Google**, bật Google và nhập Client ID + Client Secret.
4. Sao chép **Callback URL** mà Supabase hiển thị trong phần Google provider; thêm URL này vào Authorized redirect URIs trong Google Cloud.
5. Trong Supabase: **Authentication → URL Configuration**:
   - Site URL: URL website đang chạy.
   - Redirect URLs: thêm URL localhost khi phát triển và URL GitHub Pages khi deploy, ví dụ `https://TEN-GITHUB.github.io/TEN-REPO/`.

## 3. Chạy thử trên máy

Không nên mở trực tiếp `index.html` bằng `file://`. Dùng VS Code Live Server hoặc chạy một web server tĩnh, ví dụ:

```bash
python -m http.server 5500
```

Mở `http://localhost:5500`. Thêm URL này vào Supabase Redirect URLs.

## 4. Đưa lên GitHub Pages

1. Tạo repository GitHub.
2. Upload `index.html`, `style.css`, `app.js`, `config.js`.
3. Vào **Settings → Pages**, chọn deploy từ branch `main` và thư mục `/root`.
4. Thêm đúng URL GitHub Pages vào Supabase Authentication → URL Configuration.
5. Kiểm tra đăng nhập Google và tải thử một tệp.

## 5. Cấu trúc dữ liệu

- `records`: metadata, tiêu đề, text, đường dẫn file, loại file, dung lượng và user_id.
- Storage bucket `user-files`: lưu file gốc trong thư mục theo user UUID.
- Bucket để private; ứng dụng tạo signed URL có thời hạn 1 giờ để xem/tải tệp.

## 6. Một số lưu ý

- Ứng dụng không resize, chuyển đổi hay nén ảnh trước khi upload; file được gửi nguyên bản lên Storage.
- Giới hạn dung lượng upload phụ thuộc cấu hình bucket và gói Supabase. Có thể điều chỉnh trong Storage → Settings.
- Với file rất lớn hoặc mạng không ổn định, nên bổ sung resumable upload (TUS) và tiến trình upload.
- Khi xóa bản ghi, ứng dụng xóa file Storage trước rồi xóa metadata. Nếu thao tác bị gián đoạn, hãy kiểm tra Storage để dọn file mồ côi.
- RLS là lớp bảo vệ dữ liệu quan trọng. Không tắt RLS và không dùng service_role key ở frontend.
- Đây là bản nền tảng chưa có sửa bản ghi, phân trang, chia sẻ công khai hay quản lý thư mục.

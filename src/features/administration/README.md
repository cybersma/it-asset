# Quản trị (`administration`)

Các màn hình quản trị hệ thống:

- Settings và tài khoản quản trị.
- Công ty, Chi nhánh, Phòng ban.
- Import/export Excel.
- Cấu hình backup và lịch sử backup.
- License/SaaS và Đối tác.

Khi thêm cấu hình mới, cần kiểm tra cả quyền `manage_settings` và khả năng đọc dữ liệu của role tương ứng.

## Khởi tạo và cấu hình

Tài khoản quản trị ban đầu và dữ liệu tổ chức được tạo từ production seed. Các
setting còn lại được backend tạo trong `system_settings` khi app khởi động.

Settings là nơi cập nhật:

- Công ty, site, phòng ban và tài khoản quản trị.
- `session_timeout_minutes` và `password_min_length`.
- Backup, cảnh báo và lịch sử xử lý.
- Restore backup bằng file PostgreSQL custom-format `.dump` trong danh sách backup
  hoặc tải file từ máy tính lên. Restore sẽ ghi đè dữ liệu hiện tại; thao tác chỉ
  dành cho `super_admin`, được xác nhận trên giao diện và ghi vào lịch sử backup.
- AI provider/model/API key.
- n8n enabled, webhook URL và notification URL.

Import Excel nên thực hiện sau khi đã tạo danh mục tổ chức, có backup trước và
kiểm tra từng nhóm dữ liệu sau khi import.

Phiên bản hiển thị trong Cài đặt lấy từ Git tag mà Jenkins đang deploy (ví dụ
`v1.0.0`). Khi deploy commit không có tag release, ứng dụng dùng phiên bản trong
`package.json`. Vì vậy, hãy tạo release/tag theo định dạng `vX.Y.Z` và deploy
đúng commit được gắn tag để phiên bản trong ứng dụng trùng với GitHub Release.

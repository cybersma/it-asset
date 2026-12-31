# Nhân viên (`users`)

Quản lý nhân viên đang làm việc và nhân viên đã lưu trữ. `UsersView` liên kết nhân viên với Laptop, PC, màn hình và license đang được cấp.

Phòng ban của nhân viên phải lấy từ danh mục Phòng ban đang hoạt động trong Settings. Backend cũng kiểm tra lại `companyId` và phòng ban khi lưu.

## Quy trình nhân viên

- Tạo nhân viên mới từ danh mục công ty/phòng ban đang hoạt động.
- Offboarding chuyển trạng thái sang `INACTIVE`, ghi lý do và có thể thu hồi tài
  sản/license.
- Nhân viên nghỉ thai sản dùng trạng thái `ON_LEAVE`; vẫn hiển thị trong danh
  sách nhân viên, tên được tô đỏ và có thể chuyển lại `ACTIVE` khi quay lại.
- Khôi phục nhân viên chỉ đổi trạng thái; không tự động cấp lại tài sản cũ.
- Tài sản đang gắn với nhân viên được hiển thị từ assignment history, không suy
  luận chỉ bằng tên hiển thị.
- Hồ sơ đã archive được xử lý tại Kho lưu trữ.

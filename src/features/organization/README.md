# Tổ chức (`organization`)

Quản lý dữ liệu nền theo thứ tự:

1. Công ty
2. Chi nhánh thuộc Công ty
3. Phòng ban thuộc Công ty và có thể gắn Chi nhánh

Các bảng nghiệp vụ chỉ nên lưu ID (`companyId`, `siteId`, `departmentId`). Tên hiển thị được tra từ danh mục tổ chức bằng `src/lib/organization.ts`.

## Quy tắc sử dụng

- Tạo công ty trước, sau đó tạo site thuộc công ty.
- Tạo phòng ban sau khi đã có công ty; có thể gắn phòng ban vào site.
- Các form nghiệp vụ lưu ID, không lưu tên hard-code.
- Khi xóa site, backend gỡ liên kết site khỏi nhân viên, tài sản, bộ phận và dữ
  liệu liên quan trước khi xóa danh mục.
- Company là danh mục gốc: có thể chuyển sang `INACTIVE` để ngừng sử dụng nhưng
  giữ nguyên dữ liệu. Chỉ cho phép xóa hẳn khi không còn site, bộ phận, nhân viên,
  tài sản hoặc bản ghi liên quan tham chiếu đến công ty.
- Production seed tạo công ty, site và phòng ban nền; dữ liệu nhân viên và tài sản
  được nhập sau khi triển khai.

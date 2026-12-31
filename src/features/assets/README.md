# Tài sản (`assets`)

Chứa modal và component phục vụ vòng đời tài sản CNTT:

- Laptop, PC và màn hình.
- Thiết bị mạng và ngoại vi.
- License/SaaS, đối tác và credential.
- Bàn giao, thu hồi, in biên bản và chi tiết tài sản.

`AssetModals.tsx` chứa `ResourceModal` cho các resource dùng chung. Các danh mục Công ty, Chi nhánh và Phòng ban được chọn từ dữ liệu Settings; không nên tạo thêm danh sách công ty hard-code trong modal.

## Quy tắc nghiệp vụ

- Tài sản phải gắn đúng công ty/site/phòng ban theo danh mục tổ chức.
- Không cấp tài sản cho nhân viên `INACTIVE`.
- Bàn giao và thu hồi phải đi qua API để ghi assignment history, lifecycle và
  audit trong cùng transaction.
- Xóa từ danh sách là archive; xóa vĩnh viễn chỉ thực hiện tại Kho lưu trữ với
  quyền phù hợp.
- Trạng thái `DISPOSED` không được tự động chuyển thành `IN_STOCK` khi restore
  archive.

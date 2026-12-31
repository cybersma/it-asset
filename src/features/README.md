# Feature UI

Thư mục này tổ chức frontend theo nghiệp vụ thay vì gom toàn bộ component vào một thư mục.

- `assets/`: modal và thao tác cho Laptop, PC, màn hình, network, license, vendor, credential.
- `administration/`: Settings, Excel hub, backup và các view dịch vụ như License/Vendor.
- `users/`: nhân viên, nhân viên đã lưu trữ và tài sản gắn với nhân viên.
- `organization/`: Công ty, Chi nhánh và Phòng ban trong Settings.
- `tickets/`: ticket, task và các modal liên quan.

`src/components/` vẫn chứa các entrypoint/re-export và một số view dùng chung để không phá import cũ. Khi sửa module, ưu tiên file trong `features/` trước.

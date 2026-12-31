# Frontend (`src/`)

Frontend React/Vite của ứng dụng. `main.tsx` mount React, còn `App.tsx` là nơi điều phối phiên đăng nhập, role, dữ liệu và tab hiện tại.

## Các phần chính

- `App.tsx`: load dữ liệu, gọi API, mở modal, lưu/xóa và điều hướng tab.
- `components/`: view nghiệp vụ và component dùng chung. Một số file ở đây re-export component đã chuyển vào `features/` để giữ import cũ.
- `features/`: code UI được nhóm theo nghiệp vụ; xem [features/README.md](features/README.md).
- `lib/api.ts`: API client, session token và các hàm gọi backend.
- `lib/permissions.ts`: ma trận quyền theo role.
- `lib/organization.ts`: đổi `companyId`/`siteId` thành tên hiển thị.
- `types.ts`: models dùng chung giữa các view.
- `constants.ts`: hằng số và dữ liệu tương thích legacy.
- `index.css`: Tailwind/theme/style nền.

## Các luồng giao diện

- **Tổng quan**: thống kê tài sản, dịch vụ sắp hết hạn, bảo trì và cảnh báo hệ
  thống.
- **Nhân viên**: hồ sơ, offboarding, tài sản/license đang cấp và lưu trữ.
- **Sơ đồ chỗ ngồi**: bố trí ghế theo công ty/tầng (map mới mặc định là khoảng trống),
  chỉnh ô ghế và khoảng trống, gộp ghế lớn, đánh dấu vùng và thêm nhãn thiết bị,
  kéo thả/đổi chỗ nhân viên; danh sách nhân viên chưa xếp được mở khi cần và có thể
  xóa sơ đồ tầng; nhân viên thuộc công ty khác vẫn có thể được xếp.
- **Laptop/PC/Màn hình**: CRUD, bộ lọc, bàn giao, thu hồi, archive và lifecycle.
- **Thiết bị/Dịch vụ/Đối tác**: network, license/SaaS và vendor.
- **Két Mật khẩu**: credential mã hóa, hạn sử dụng và quyền dịch vụ.
- **Ticket**: ticket, task, SLA và Agent ticket.
- **Kho lưu trữ**: xem, khôi phục hoặc xóa vĩnh viễn theo quyền.
- **AI Agent**: MCP tools và các thao tác được role cho phép.
- **Cài đặt**: tổ chức, tài khoản, bảo mật, backup, cảnh báo, AI và webhook.

Sau khi đăng nhập lần đầu bằng tài khoản seed, `App.tsx` hiển thị màn hình đổi mật
khẩu bắt buộc trước các view nghiệp vụ. Session token và thông tin tài khoản được
quản lý bởi `AuthProvider`.

## Quy tắc Dashboard và cảnh báo

- Dashboard chỉ hiển thị license sắp hết hạn và thiết bị `MAINTENANCE` (hiển thị “Đang sửa chữa”).
- Không đưa hạn bảo hành, thiết bị thất lạc hoặc đã thanh lý vào danh sách cảnh báo.
- Chuông là thông báo hệ thống: backup lỗi và n8n lỗi/thiếu cấu hình.
- Cảnh báo tài sản phải có ngữ cảnh loại thiết bị, ví dụ “Máy bàn PC-FIN-001”.
- Chi tiết phân loại audit, notification và tần suất scheduler xem tại [README.md](../README.md#quy-tắc-cảnh-báo-và-audit).

## Khi thêm module

1. Thêm model vào `types.ts` nếu module có dữ liệu mới.
2. Thêm API client trong `lib/api.ts`.
3. Đặt view và modal vào feature phù hợp.
4. Nối load/save/navigation trong `App.tsx`.
5. Thêm permission ở cả `permissions.ts` và backend khi nghiệp vụ cần giới hạn
   theo role. Seat map không có permission riêng; API yêu cầu đăng nhập như các
   API nội bộ khác.
6. Với mọi nội dung giao diện, dùng `useLanguage()` và `t('namespace.key')`;
   thêm khóa tương ứng vào cả hai dictionary `vi` và `en` trong
   `providers/LanguageProvider.tsx`.
7. Dùng placeholder cho dữ liệu động, không dịch nội dung do người dùng nhập,
   tên riêng hoặc dữ liệu lịch sử đã lưu.
8. Chạy `npm run check:i18n`, sau đó kiểm tra giao diện ở cả hai ngôn ngữ và
   chạy `docker compose build app`.

`npm run check:i18n` xác nhận dictionary có đủ khóa ở cả hai locale và kiểm tra
các lời gọi `t()` dùng khóa tĩnh. Công cụ không phát hiện chuỗi giao diện
hardcode hoặc khóa được tạo động, nên vẫn cần rà soát thủ công các nhãn,
placeholder, trạng thái, thông báo, tooltip và nội dung modal.

API errors nên dùng `errorCode` ổn định cho lỗi nghiệp vụ; giao diện hiển thị
bản dịch theo locale và không dựa vào câu chữ backend. Giữ thông tin gốc trong
`details` để chẩn đoán, không dùng làm thông báo chính. Cảnh báo hệ thống dùng
`alertType` ổn định để dịch tiêu đề; chỉ mở chi tiết kỹ thuật khi người dùng
yêu cầu.

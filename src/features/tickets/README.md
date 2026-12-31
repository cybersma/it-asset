# Ticket (`tickets`)

Chứa các thành phần giao diện cho ticket và task. Luồng chính được điều phối từ `App.tsx`, dữ liệu và thao tác backend nằm ở `server/ticket-db.ts` và các route trong `server.ts`.

Ticket có thể được tạo trực tiếp hoặc qua Agent ticket; quyền quản lý ticket được kiểm tra theo role.
Agent có các mẫu onboarding, nghỉ việc và mailing list. Mẫu mailing cho phép chọn một hoặc nhiều mailing list cùng một hoặc nhiều email thành viên (nội bộ hoặc email ngoài), tạo hai task AUTO cho mỗi mailing list: gọi workflow Mailman `POST http://192.168.170.211:5678/webhook/mailman` với JSON dạng mảng (`[{ mailing: string[], email: string, operation, domain }]`); nhiều email trong `email` được phân tách bằng ký tự xuống dòng. Workflow chuyển nội dung này thành từng địa chỉ riêng cho thao tác Mass Subscription của Mailman (mỗi email một dòng, bỏ dòng trống). Mailman có thể trả HTML báo lỗi như `Error subscribing` / `Bad/Invalid email address`; workflow không được coi HTML đó là thành công, mà phải trả `success: false`. Chỉ khi Mailman xác nhận thao tác thành công, workflow mới trả JSON `success: true` với `operation`, `mailing`, `mailing_formatted`, `email` và `message`; ứng dụng kiểm tra thao tác, nhóm và danh sách email có khớp yêu cầu trước khi cập nhật membership nội bộ. Màn hình Mailing list cũng hỗ trợ tìm/chọn nhân viên theo tên hoặc email và dán nhiều email, mỗi địa chỉ một dòng; backend gửi toàn bộ danh sách trong một lần gọi webhook và chỉ cập nhật DB sau khi xác nhận hợp lệ. Nếu webhook lỗi, task workflow báo Failed như các mẫu Ticket khác; task cập nhật bảng được giữ Pending cho tới khi workflow thành công. Tích hợp n8n cần được bật trong Cài đặt. Nếu Agent phân tích lỗi, vẫn có thể tạo Ticket mailing từ các trường đã nhập thủ công.

Ticket onboarding có task AUTO riêng cập nhật membership mailing list nội bộ. Task này chỉ chạy sau khi workflow tạo email xác nhận mailing list và hồ sơ nhân viên đã được cập nhật; lỗi đồng bộ DB được giữ riêng ở task này để có thể chạy lại mà không tạo lại mailbox.

Yêu cầu xóa mailing list từ màn hình Mailing list tạo Ticket `DRAFT` với task AUTO được lên lịch một giờ sau khi tạo Ticket. Scheduler tự chạy task đến lịch sau khi Ticket được duyệt (`IN_PROGRESS`); nút `Run automation` là thao tác chủ động và chạy task ngay, kể cả trước lịch. Có thể đổi lịch trong trường `Scheduled automation` khi chỉnh Ticket. Cả hai cách đều dùng cùng workflow: webhook mailing-list `REMOVE` phải xác nhận thành công trước khi mailing và membership bị xóa khỏi database. Ticket chưa duyệt sẽ không chạy tự động hoặc qua nút Run; API xóa trực tiếp mailing list bị chặn.

Ticket nghỉ việc yêu cầu ngày làm việc cuối cùng. Scheduler chờ đúng lịch; nút `Run automation` cho phép chạy sớm theo yêu cầu chủ động của IT. Khi đổi lịch ticket, các task xóa tài khoản và cập nhật trạng thái nhân viên còn chờ cũng được cập nhật theo lịch mới.

## Luồng xử lý

1. Tạo ticket và xác định người tạo, danh mục, mức ưu tiên và hạn SLA.
2. Gán người xử lý, tài sản hoặc nhân viên liên quan.
3. Chỉ chạy task AUTO sau khi ticket được duyệt (`IN_PROGRESS`); ticket onboarding chỉ hiển thị và nhận thiết bị thuộc công ty đã chọn.
4. Tạo task và cập nhật trạng thái/tiến độ.
5. Theo dõi quá hạn qua dashboard và scheduler.
6. Gửi sự kiện sang n8n nếu webhook được bật.
7. Đóng hoặc archive ticket khi hoàn tất.

Backend ticket nằm ở `server/ticket-db.ts`; không gọi trực tiếp database từ
component.

Các tiêu đề và mô tả sinh theo mẫu Agent được bản địa hóa ở tầng hiển thị khi
task có action nhận diện được và nội dung còn khớp chính xác mẫu gốc. Nội dung
tự do hoặc đã chỉnh sửa được giữ nguyên; việc đổi ngôn ngữ không ghi lại Ticket.

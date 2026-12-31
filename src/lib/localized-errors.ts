type Translate = (key: string, fallback?: string) => string;

const knownErrorKeys: Record<string, string> = {
  'Tài sản đang sử dụng bắt buộc phải có người sử dụng': 'asset.validation.inUseUserRequired',
  'Ticket nghỉ việc thiếu ngày làm việc cuối cùng; chưa thể chạy tác vụ xóa tài khoản': 'ticket.error.missingLastWorkingDate',
  'Webhook không xác nhận thao tác mailing list thành công (success: true)': 'n8n.error.mailingOperationUnconfirmed',
  'Webhook trả operation không khớp (mong đợi ADD)': 'n8n.error.mailingOperationMismatchAdd',
  'Webhook trả operation không khớp (mong đợi REMOVE)': 'n8n.error.mailingOperationMismatchRemove',
  'Webhook trả tên mailing list không khớp với yêu cầu': 'n8n.error.mailingNameMismatch',
  'Webhook không xác nhận lấy danh sách mailing thành công': 'n8n.error.mailingNamesUnconfirmed',
  'Webhook không trả danh sách tên mailing hợp lệ': 'n8n.error.invalidMailingNames',
  'Webhook không xác nhận lấy thành viên thành công': 'n8n.error.mailingMembersUnconfirmed',
  'Webhook trả về mailing list không khớp nhóm đang chọn': 'n8n.error.mailingMembersListMismatch',
  'Webhook không trả danh sách email thành viên': 'n8n.error.mailingMembersMissing',
  'Webhook trả về một hoặc nhiều địa chỉ email không hợp lệ': 'n8n.error.invalidMemberEmails',
  'Webhook trả mailing list không khớp với yêu cầu': 'n8n.error.mailingListMismatch',
  'Webhook trả danh sách email không khớp với yêu cầu': 'n8n.error.memberEmailsMismatch'
};

export function translateKnownError(message: string, t: Translate): string | undefined {
  const key = knownErrorKeys[message];
  return key ? t(key, message) : undefined;
}

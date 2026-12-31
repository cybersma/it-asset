import { AdminRole, AdminAccount } from '../types';
import { ROLE_LABELS } from './permissions';

/**
 * Suy ra tên người dùng hiện tại để gắn vào trường "Người tạo" (audit).
 *
 * Ưu tiên tài khoản đang đăng nhập (loggedInAccount). Nếu chưa có (chưa login),
 * fallback về vai trò đang chọn + danh sách tài khoản quản trị.
 */
export function getCurrentUserName(
  role: AdminRole | undefined,
  accounts: AdminAccount[] = [],
  loggedInAccount?: AdminAccount | null
): string {
  if (loggedInAccount) {
    return `${loggedInAccount.fullName || loggedInAccount.username} (${loggedInAccount.username})`;
  }
  if (!role) return 'SysAdmin';
  const matched = accounts.find(a => a.role === role);
  if (matched) return `${matched.fullName || matched.username} (${matched.username})`;
  return ROLE_LABELS[role] || 'SysAdmin';
}

import { AdminRole } from '../types';

/**
 * Ma trận phân quyền theo 3 cấp độ tài khoản quản trị:
 * - user        : chỉ XEM (view) tổng quan, thiết bị CNTT, nhân viên, mailing list và đối tác
 * - admin       : XEM + SỬA (edit) các bảng thiết bị, bản quyền & dịch vụ
 * - super_admin : toàn quyền (quản lý tài khoản, cài đặt hệ thống, xóa/lưu trữ...)
 */
export type Permission =
  | 'view_assets'      // Xem thiết bị (laptop, pc, monitor, network)
  | 'view_network'     // Xem thiết bị mạng (chỉ IT/admin)
  | 'edit_assets'      // Thêm/sửa thiết bị
  | 'delete_assets'    // Lưu trữ/xóa thiết bị
  | 'view_services'    // Xem bản quyền & dịch vụ (license, credential)
  | 'view_vendors'     // Xem đối tác
  | 'edit_services'    // Thêm/sửa bản quyền & dịch vụ
  | 'delete_services'  // Lưu trữ/xóa bản quyền & dịch vụ
  | 'view_users'       // Xem nhân viên
  | 'edit_users'       // Thêm/sửa nhân viên
  | 'view_mailing'     // Xem mailing list
  | 'manage_mailing'   // Quản lý mailing list
  | 'manage_tickets'   // Quản lý ticket
  | 'manage_settings'  // Quản lý cài đặt hệ thống
  | 'manage_accounts'; // Quản lý tài khoản quản trị

const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  user: [
    'view_assets',
    'view_users',
    'view_mailing',
    'view_vendors'
  ],
  admin: [
    'view_assets',
    'view_network',
    'edit_assets',
    'view_services',
    'view_vendors',
    'edit_services',
    'view_users',
    'edit_users',
    'view_mailing',
    'manage_mailing',
    'manage_tickets'
  ],
  super_admin: [
    'view_assets',
    'view_network',
    'edit_assets',
    'delete_assets',
    'view_services',
    'view_vendors',
    'edit_services',
    'delete_services',
    'view_users',
    'edit_users',
    'view_mailing',
    'manage_mailing',
    'manage_tickets',
    'manage_settings',
    'manage_accounts'
  ]
};

export const ROLE_LABELS: Record<AdminRole, string> = {
  user: 'Người dùng (User)',
  admin: 'Quản trị viên (Admin)',
  super_admin: 'Quản trị cấp cao (Super Admin)'
};

export const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  user: 'Chỉ có quyền xem Tổng quan, thiết bị CNTT, nhân viên, mailing list và đối tác.',
  admin: 'Xem và chỉnh sửa các bảng thiết bị, bản quyền & dịch vụ; quản lý mailing list.',
  super_admin: 'Toàn quyền hệ thống: quản lý mailing list, tài khoản, cài đặt, xóa/lưu trữ.'
};

export function hasPermission(role: AdminRole | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRolePermissions(role: AdminRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

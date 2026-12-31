import type { AdminRole } from '../../src/types.js';

export type PortablePermission =
  | 'view_assets'
  | 'view_network'
  | 'edit_assets'
  | 'delete_assets'
  | 'view_services'
  | 'view_vendors'
  | 'edit_services'
  | 'delete_services'
  | 'view_users'
  | 'edit_users'
  | 'view_mailing'
  | 'manage_mailing'
  | 'manage_tickets'
  | 'view_archive'
  | 'manage_settings'
  | 'manage_accounts';

const permissionsByRole: Record<AdminRole, readonly PortablePermission[]> = {
  user: ['view_assets', 'view_users', 'view_mailing', 'view_vendors'],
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
    'manage_tickets',
    'view_archive'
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
    'manage_accounts',
    'view_archive'
  ]
};

export function hasPortablePermission(role: string, permission: PortablePermission): boolean {
  return Object.hasOwn(permissionsByRole, role)
    && permissionsByRole[role as AdminRole].includes(permission);
}

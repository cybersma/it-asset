import assert from 'node:assert/strict';
import test from 'node:test';
import { hasPortablePermission } from './authorization.ts';

test('portable role permissions match the existing app role policy', () => {
  assert.equal(hasPortablePermission('user', 'view_assets'), true);
  assert.equal(hasPortablePermission('user', 'edit_assets'), false);
  assert.equal(hasPortablePermission('admin', 'manage_tickets'), true);
  assert.equal(hasPortablePermission('admin', 'manage_settings'), false);
  assert.equal(hasPortablePermission('super_admin', 'manage_settings'), true);
  assert.equal(hasPortablePermission('super_admin', 'manage_accounts'), true);
  assert.equal(hasPortablePermission('unknown', 'view_users'), false);
});

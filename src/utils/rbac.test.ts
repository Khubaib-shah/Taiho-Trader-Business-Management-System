import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessBranch,
  filterByAllowedBranches,
  hasAnyPermission,
  hasPermission,
  normalizeRoles,
} from './rbac.ts';

test('normalizeRoles supports multi-role assignment and demo admin mapping', () => {
  assert.deepEqual(normalizeRoles({ roles: ['sales_manager', 'accountant'] }), [
    'sales_manager',
    'accountant',
  ]);
  assert.deepEqual(normalizeRoles({ role: 'demo' }), ['admin']);
});

test('multi-role user inherits union of permissions', () => {
  const dualUser = { roles: ['sales_manager', 'accountant'], allowedBranchIds: [1, 2] };
  assert.equal(hasPermission(dualUser, 'quotations.manage'), true);
  assert.equal(hasPermission(dualUser, 'invoices.manage'), true);
  assert.equal(hasPermission(dualUser, 'users.manage'), false);
  assert.equal(hasAnyPermission(dualUser, ['settings.manage', 'expenses.manage']), true);
});

test('technician is blocked from financial management and settings', () => {
  const tech = { roles: ['technician'], allowedBranchIds: [2] };
  assert.equal(hasPermission(tech, 'services.manage'), true);
  assert.equal(hasPermission(tech, 'deliveries.manage'), true);
  assert.equal(hasPermission(tech, 'invoices.manage'), false);
  assert.equal(hasPermission(tech, 'settings.manage'), false);
});

test('branch scoping enforces allowedBranchIds for non-admins while admins see all', () => {
  const lhrSales = { roles: ['sales_manager'], allowedBranchIds: [2] };
  const admin = { roles: ['admin'], allowedBranchIds: [] };
  const rows = [
    { id: 1, branchId: 1 },
    { id: 2, branchId: 2 },
    { id: 3, branchId: 3 },
  ];

  assert.equal(canAccessBranch(lhrSales, 2), true);
  assert.equal(canAccessBranch(lhrSales, 1), false);
  assert.equal(canAccessBranch(admin, 1), true);

  assert.deepEqual(
    filterByAllowedBranches(rows, lhrSales).map((r) => r.id),
    [2]
  );
  assert.deepEqual(
    filterByAllowedBranches(rows, admin, 3).map((r) => r.id),
    [3]
  );
});

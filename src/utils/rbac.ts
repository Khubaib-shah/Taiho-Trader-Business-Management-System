import type { PermissionKey, RoleKey } from '../types/index.js';

export const ROLE_LABELS: Record<RoleKey, string> = {
  admin: 'Owner / Admin',
  sales_manager: 'Sales Manager',
  accountant: 'Accountant',
  inventory_manager: 'Inventory Manager',
  technician: 'Technician',
};

export const ALL_PERMISSIONS: PermissionKey[] = [
  'dashboard.view',
  'crm.view',
  'crm.manage',
  'products.view',
  'products.manage',
  'quotations.view',
  'quotations.manage',
  'sales_orders.view',
  'sales_orders.manage',
  'invoices.view',
  'invoices.manage',
  'payments.view',
  'payments.manage',
  'suppliers.view',
  'suppliers.manage',
  'purchases.view',
  'purchases.manage',
  'inventory.view',
  'inventory.manage',
  'deliveries.view',
  'deliveries.manage',
  'services.view',
  'services.manage',
  'expenses.view',
  'expenses.manage',
  'reports.view',
  'branches.manage',
  'users.manage',
  'settings.manage',
];

export const ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  admin: ALL_PERMISSIONS,
  sales_manager: [
    'dashboard.view',
    'crm.view',
    'crm.manage',
    'products.view',
    'products.manage',
    'quotations.view',
    'quotations.manage',
    'sales_orders.view',
    'sales_orders.manage',
    'deliveries.view',
    'reports.view',
  ],
  accountant: [
    'dashboard.view',
    'crm.view',
    'quotations.view',
    'sales_orders.view',
    'invoices.view',
    'invoices.manage',
    'payments.view',
    'payments.manage',
    'suppliers.view',
    'purchases.view',
    'expenses.view',
    'expenses.manage',
    'reports.view',
  ],
  inventory_manager: [
    'dashboard.view',
    'products.view',
    'products.manage',
    'suppliers.view',
    'suppliers.manage',
    'purchases.view',
    'purchases.manage',
    'inventory.view',
    'inventory.manage',
    'deliveries.view',
    'deliveries.manage',
    'reports.view',
  ],
  technician: [
    'dashboard.view',
    'crm.view',
    'products.view',
    'deliveries.view',
    'deliveries.manage',
    'services.view',
    'services.manage',
  ],
};

export interface RbacSubject {
  role?: string | null;
  roles?: string[] | null;
  allowedBranchIds?: number[] | null;
}

export function normalizeRoles(subject?: RbacSubject | null): RoleKey[] {
  if (!subject) return [];
  const validKeys = new Set<string>(Object.keys(ROLE_PERMISSIONS));
  const collected: RoleKey[] = [];
  if (Array.isArray(subject.roles)) {
    for (const r of subject.roles) {
      if (r === 'demo') {
        collected.push('admin');
      } else if (validKeys.has(r)) {
        collected.push(r as RoleKey);
      }
    }
  }
  if (collected.length === 0 && subject.role) {
    if (subject.role === 'demo' || subject.role === 'owner') {
      collected.push('admin');
    } else if (validKeys.has(subject.role)) {
      collected.push(subject.role as RoleKey);
    }
  }
  return Array.from(new Set(collected));
}

export function getEffectivePermissions(subject?: RbacSubject | null): Set<PermissionKey> {
  const roles = normalizeRoles(subject);
  const perms = new Set<PermissionKey>();
  for (const role of roles) {
    for (const p of ROLE_PERMISSIONS[role] || []) {
      perms.add(p);
    }
  }
  return perms;
}

export function hasPermission(
  subject: RbacSubject | null | undefined,
  permission: PermissionKey
): boolean {
  return getEffectivePermissions(subject).has(permission);
}

export function hasAnyPermission(
  subject: RbacSubject | null | undefined,
  permissions: PermissionKey[]
): boolean {
  const effective = getEffectivePermissions(subject);
  return permissions.some((p) => effective.has(p));
}

export function isAdminSubject(subject?: RbacSubject | null): boolean {
  return normalizeRoles(subject).includes('admin');
}

export function canAccessBranch(
  subject: RbacSubject | null | undefined,
  branchId: number | null | undefined
): boolean {
  if (!subject) return false;
  if (isAdminSubject(subject)) return true;
  if (!branchId) return true;
  const allowed = subject.allowedBranchIds || [];
  if (allowed.length === 0) return true;
  return allowed.includes(Number(branchId));
}

export function filterByAllowedBranches<T extends { branchId?: number | null }>(
  records: T[],
  subject: RbacSubject | null | undefined,
  selectedBranchId?: number | null
): T[] {
  return records.filter((rec) => {
    const recBranch = rec.branchId ?? null;
    if (recBranch !== null && !canAccessBranch(subject, recBranch)) {
      return false;
    }
    if (selectedBranchId && selectedBranchId > 0 && recBranch !== selectedBranchId) {
      return false;
    }
    return true;
  });
}

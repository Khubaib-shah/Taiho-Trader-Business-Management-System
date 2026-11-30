import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  History,
  Package,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { api } from '../services/api.ts';
import { AppSettings, AuthUser, Branch, RoleKey } from '../types/index.ts';
import { Modal } from '../components/common/Modal.tsx';
import { SegmentedTabs, SegmentedTabItem } from '../components/common/DesignSystem.tsx';
import { hasPermission, ROLE_LABELS } from '../utils/rbac.ts';
import { formatDate } from '../utils/formatters.ts';

interface SettingsPageProps {
  currentUser: AuthUser;
}

type SettingsTab = 'company' | 'documents' | 'inventory' | 'branches' | 'users' | 'audit';

const ALL_ROLE_KEYS: RoleKey[] = [
  'admin',
  'sales_manager',
  'accountant',
  'inventory_manager',
  'technician',
];

export const SettingsPage: React.FC<SettingsPageProps> = ({ currentUser }) => {
  const {
    data,
    workspace,
    updateSettings,
    refreshAfterMutation,
    resetDemoWorkspace,
    addToast,
  } = useAppStore();

  const canManageSettings = hasPermission(currentUser, 'settings.manage');
  const canManageBranches = hasPermission(currentUser, 'branches.manage');
  const canManageUsers = hasPermission(currentUser, 'users.manage');

  const [activeTab, setActiveTab] = useState<SettingsTab>(
    canManageSettings ? 'company' : canManageBranches ? 'branches' : 'users'
  );
  const [form, setForm] = useState<AppSettings>({ ...data.settings });
  const [saving, setSaving] = useState(false);

  // Branch edit modal
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [branchForm, setBranchForm] = useState({
    name: '',
    code: '',
    city: '',
    address: '',
    phone: '',
    email: '',
    isActive: true,
  });

  // User modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    roles: ['sales_manager'] as RoleKey[],
    allowedBranchIds: [] as number[],
    isActive: true,
  });

  useEffect(() => {
    setForm({ ...data.settings });
  }, [data.settings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings(form);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleInventory(enabled: boolean) {
    const next = { ...form, inventoryEnabled: enabled };
    setForm(next);
    try {
      await updateSettings({ inventoryEnabled: enabled });
    } catch {
      setForm({ ...data.settings });
    }
  }

  function openEditBranch(b: Branch) {
    setEditingBranch(b);
    setBranchForm({
      name: b.name,
      code: b.code,
      city: b.city,
      address: b.address,
      phone: b.phone,
      email: b.email,
      isActive: b.isActive,
    });
  }

  async function handleSaveBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBranch) return;
    setSaving(true);
    try {
      await api.admin.updateBranch(editingBranch.id, branchForm);
      await refreshAfterMutation(`Branch "${branchForm.name}" updated`);
      setEditingBranch(null);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to update branch');
    } finally {
      setSaving(false);
    }
  }

  function openCreateUserModal() {
    setEditingUser(null);
    setUserForm({
      name: '',
      email: '',
      password: '',
      roles: ['sales_manager'],
      allowedBranchIds: [],
      isActive: true,
    });
    setUserModalOpen(true);
  }

  function openEditUserModal(u: AuthUser) {
    setEditingUser(u);
    setUserForm({
      name: u.name || '',
      email: u.email,
      password: '',
      roles: u.roles.length > 0 ? [...u.roles] : ['sales_manager'],
      allowedBranchIds: [...u.allowedBranchIds],
      isActive: u.isActive !== false,
    });
    setUserModalOpen(true);
  }

  function toggleRole(role: RoleKey) {
    setUserForm((prev) => {
      const exists = prev.roles.includes(role);
      const next = exists ? prev.roles.filter((r) => r !== role) : [...prev.roles, role];
      return { ...prev, roles: next.length > 0 ? next : [role] };
    });
  }

  function toggleBranchScope(branchId: number) {
    setUserForm((prev) => {
      const exists = prev.allowedBranchIds.includes(branchId);
      return {
        ...prev,
        allowedBranchIds: exists
          ? prev.allowedBranchIds.filter((id) => id !== branchId)
          : [...prev.allowedBranchIds, branchId],
      };
    });
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    if (!userForm.name.trim()) return;
    setSaving(true);
    try {
      if (editingUser) {
        await api.admin.updateUser(editingUser.id, {
          name: userForm.name.trim(),
          roles: userForm.roles,
          allowedBranchIds: userForm.allowedBranchIds,
          isActive: userForm.isActive,
        });
        await refreshAfterMutation(`Updated user ${userForm.name}`);
      } else {
        await api.admin.createUser({
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          password: userForm.password || undefined,
          roles: userForm.roles,
          allowedBranchIds: userForm.allowedBranchIds,
        });
        await refreshAfterMutation(`Added user ${userForm.name}`);
      }
      setUserModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to save user');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#14161A] dark:text-[#F2F4F5]">
            System Settings &amp; Administration
          </h1>
          <p className="text-sm text-[#636B76] dark:text-[#8A929C]">
            Company profile, document numbering, optional inventory mode, 3-branch configuration, and multi-role access control
          </p>
        </div>
        {workspace === 'demo' && (
          <button
            type="button"
            onClick={() => resetDemoWorkspace()}
            className="min-h-[40px] px-4 py-2 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#17807D]" />
            <span>Reset Demo Data</span>
          </button>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="bg-white dark:bg-[#181B1F] rounded-[24px] p-5 border border-[#E3E6E8]/70 dark:border-[#2A2F35] shadow-sm space-y-6">
        <SegmentedTabs<SettingsTab>
          layoutId="settingsSubTabs"
          ariaLabel="Settings sections"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            ...(canManageSettings
              ? ([
                  {
                    key: 'company',
                    label: 'Company & Tax',
                    icon: <Settings className="w-3.5 h-3.5" />,
                  },
                  {
                    key: 'documents',
                    label: 'Documents & Prefixes',
                    icon: <FileText className="w-3.5 h-3.5" />,
                  },
                  {
                    key: 'inventory',
                    label: 'Inventory Toggle',
                    icon: <Package className="w-3.5 h-3.5" />,
                  },
                ] as SegmentedTabItem<SettingsTab>[])
              : []),
            ...(canManageBranches
              ? ([
                  {
                    key: 'branches',
                    label: 'Branches',
                    count: data.branches.length,
                    icon: <Building2 className="w-3.5 h-3.5" />,
                  },
                ] as SegmentedTabItem<SettingsTab>[])
              : []),
            ...(canManageUsers
              ? ([
                  {
                    key: 'users',
                    label: 'Team & Roles',
                    count: data.users.length,
                    icon: <Users className="w-3.5 h-3.5" />,
                  },
                ] as SegmentedTabItem<SettingsTab>[])
              : []),
            {
              key: 'audit',
              label: 'Audit Log',
              count: data.auditLogs.length,
              icon: <History className="w-3.5 h-3.5" />,
            },
          ]}
        />

        {/* Company & Tax Settings */}
        {activeTab === 'company' && (
          <form onSubmit={handleSaveSettings} className="space-y-4 max-w-3xl">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Company Name</label>
                <input
                  type="text"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Company Email</label>
                <input
                  type="email"
                  value={form.companyEmail}
                  onChange={(e) => setForm({ ...form, companyEmail: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Phone</label>
                <input
                  type="text"
                  value={form.companyPhone}
                  onChange={(e) => setForm({ ...form, companyPhone: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Website</label>
                <input
                  type="text"
                  value={form.companyWebsite}
                  onChange={(e) => setForm({ ...form, companyWebsite: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">NTN</label>
                <input
                  type="text"
                  value={form.companyNtn}
                  onChange={(e) => setForm({ ...form, companyNtn: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">STRN</label>
                <input
                  type="text"
                  value={form.companyStrn}
                  onChange={(e) => setForm({ ...form, companyStrn: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-[#636B76] mb-1">Head Office Address</label>
                <input
                  type="text"
                  value={form.companyAddress}
                  onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Default Tax Name</label>
                <input
                  type="text"
                  value={form.defaultTaxName}
                  onChange={(e) => setForm({ ...form, defaultTaxName: e.target.value })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Default Tax Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.defaultTaxRate}
                  onChange={(e) => setForm({ ...form, defaultTaxRate: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.taxEnabledByDefault}
                onChange={(e) => setForm({ ...form, taxEnabledByDefault: e.target.checked })}
              />
              <span>Apply default tax rate automatically on new quotations &amp; invoices</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Company & Tax Settings'}</span>
            </button>
          </form>
        )}

        {/* Documents & Prefixes */}
        {activeTab === 'documents' && (
          <form onSubmit={handleSaveSettings} className="space-y-4 max-w-3xl">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { key: 'quotationPrefix', label: 'Quotation Prefix' },
                { key: 'salesOrderPrefix', label: 'Sales Order Prefix' },
                { key: 'invoicePrefix', label: 'Invoice Prefix' },
                { key: 'paymentReceiptPrefix', label: 'Receipt Prefix' },
                { key: 'purchaseOrderPrefix', label: 'PO Prefix' },
                { key: 'deliveryChallanPrefix', label: 'Challan Prefix' },
                { key: 'serviceRequestPrefix', label: 'Service Prefix' },
                { key: 'currencySymbol', label: 'Currency Symbol' },
              ].map((f) => (
                <div key={f.key}>
                  <label className="block text-xs font-bold text-[#636B76] mb-1">{f.label}</label>
                  <input
                    type="text"
                    value={String(form[f.key as keyof AppSettings] || '')}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm font-mono"
                  />
                </div>
              ))}
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                Default Terms &amp; Conditions (Printed on Quotations &amp; Invoices)
              </label>
              <textarea
                rows={4}
                value={form.defaultTermsAndConditions}
                onChange={(e) => setForm({ ...form, defaultTermsAndConditions: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                Official Document Footer &amp; Bank Details
              </label>
              <input
                type="text"
                value={form.documentFooter}
                onChange={(e) => setForm({ ...form, documentFooter: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                Company Document Header Info
              </label>
              <input
                type="text"
                value={form.companyDocumentInfo}
                onChange={(e) => setForm({ ...form, companyDocumentInfo: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Save Document Configuration</span>
            </button>
          </form>
        )}

        {/* Optional Inventory Toggle */}
        {activeTab === 'inventory' && (
          <div className="max-w-2xl space-y-5">
            <div className="rounded-[20px] border border-[#E3E6E8] dark:border-[#2A2F35] p-5 bg-[#F8F9FA] dark:bg-[#1F2328] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Package className="w-5 h-5 text-[#17807D]" />
                  <h3 className="text-base font-extrabold text-[#14161A] dark:text-[#F2F4F5]">
                    Inventory &amp; Warehouse Tracking Module
                  </h3>
                </div>
                <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-1">
                  When OFF, Taiho Trader runs in Direct Trading Mode (Quotation → Sales Order → Purchase Order → Delivery) without blocking sales on warehouse stock. When ON, goods receipts add stock, deliveries deduct stock, and inter-branch transfers are tracked.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.inventoryEnabled}
                onClick={() => handleToggleInventory(!form.inventoryEnabled)}
                className={`shrink-0 px-5 py-2.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                  form.inventoryEnabled
                    ? 'bg-[#17807D] text-white'
                    : 'bg-[#E3E6E8] dark:bg-[#2A2F35] text-[#14161A] dark:text-[#F2F4F5]'
                }`}
              >
                {form.inventoryEnabled ? 'Inventory: ON' : 'Inventory: OFF'}
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowNegativeStock}
                  onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })}
                />
                <span>Allow dispatch when warehouse stock is zero (backorder-friendly trading)</span>
              </label>
              <div className="max-w-xs">
                <label className="block text-xs font-bold text-[#636B76] mb-1">
                  Default Low-Stock Alert Threshold
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.defaultLowStockThreshold}
                  onChange={(e) =>
                    setForm({ ...form, defaultLowStockThreshold: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
              >
                Save Inventory Policy
              </button>
            </form>
          </div>
        )}

        {/* Branches */}
        {activeTab === 'branches' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.branches.map((b) => (
              <div
                key={b.id}
                className="rounded-[20px] border border-[#E3E6E8] dark:border-[#2A2F35] p-5 bg-[#F8F9FA] dark:bg-[#1F2328] flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#17807D] text-white font-mono text-[11px] font-bold">
                      {b.code}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        b.isActive ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'
                      }`}
                    >
                      {b.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold mt-2">{b.name}</h3>
                  <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-1">{b.address}</p>
                  <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-1">
                    {b.phone} · {b.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEditBranch(b)}
                  className="w-full py-2 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
                >
                  Edit Branch Details
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Team & Multi-Role RBAC */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#636B76]">
                Assign one or multiple roles per team member and scope access to specific branches (or leave blank for all 3 branches).
              </p>
              <button
                type="button"
                onClick={openCreateUserModal}
                className="px-4 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Team Member
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.users.map((u) => (
                <div
                  key={u.id}
                  className="rounded-[20px] border border-[#E3E6E8] dark:border-[#2A2F35] p-4 bg-[#F8F9FA] dark:bg-[#1F2328] flex items-start justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-sm">{u.name || u.email}</span>
                      {u.isActive === false && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[10px] font-bold">
                          Disabled
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#636B76]">{u.email}</div>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.map((r) => (
                        <span
                          key={r}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#17807D]/15 text-[#17807D] dark:text-[#92E2B3] text-[10px] font-bold"
                        >
                          <Shield className="w-2.5 h-2.5" />
                          {ROLE_LABELS[r]}
                        </span>
                      ))}
                    </div>
                    <div className="text-[11px] text-[#636B76]">
                      Branches:{' '}
                      {u.allowedBranchIds.length === 0
                        ? 'All Branches (Faisalabad, Lahore, Karachi)'
                        : u.allowedBranchIds
                            .map((id) => data.branches.find((b) => b.id === id)?.city || `#${id}`)
                            .join(', ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditUserModal(u)}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Audit Log */}
        {activeTab === 'audit' && (
          <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {data.auditLogs.length === 0 ? (
              <p className="text-xs text-[#636B76] p-6 text-center">No audit activity recorded yet.</p>
            ) : (
              data.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#1F2328] border border-[#E3E6E8]/70 dark:border-[#2A2F35] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-extrabold text-[#14161A] dark:text-[#F2F4F5]">
                      {log.userName}
                    </span>{' '}
                    <span className="px-2 py-0.5 rounded-full bg-[#E5EFFF] text-[#1D4ED8] text-[10px] font-bold mx-1">
                      {log.action}
                    </span>
                    <span className="text-[#4A515B] dark:text-[#C4CAD0]">{log.summary}</span>
                  </div>
                  <span className="text-[11px] text-[#636B76] font-mono">
                    {formatDate(log.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Edit Branch Modal */}
      <Modal
        isOpen={Boolean(editingBranch)}
        onClose={() => setEditingBranch(null)}
        title={`Edit Branch — ${editingBranch?.name || ''}`}
        maxWidth="md"
      >
        <form onSubmit={handleSaveBranch} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Branch Name</label>
              <input
                type="text"
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Code</label>
              <input
                type="text"
                value={branchForm.code}
                onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm font-mono"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Address</label>
            <input
              type="text"
              value={branchForm.address}
              onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Phone</label>
              <input
                type="text"
                value={branchForm.phone}
                onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Email</label>
              <input
                type="email"
                value={branchForm.email}
                onChange={(e) => setBranchForm({ ...branchForm, email: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={branchForm.isActive}
              onChange={(e) => setBranchForm({ ...branchForm, isActive: e.target.checked })}
            />
            <span>Branch active</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingBranch(null)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              Save Branch
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit User Modal */}
      <Modal
        isOpen={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit User — ${editingUser.name}` : 'Add Team Member'}
        subtitle="Multi-role RBAC: select one or more roles and optional branch restrictions"
        maxWidth="md"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Full Name *</label>
              <input
                type="text"
                value={userForm.name}
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Email *</label>
              <input
                type="email"
                value={userForm.email}
                disabled={Boolean(editingUser)}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm disabled:opacity-60"
                required
              />
            </div>
          </div>
          {!editingUser && (
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                Initial Password (min 8 chars for live DB)
              </label>
              <input
                type="password"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="Leave blank in Demo Mode"
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1.5">Assigned Roles</label>
            <div className="flex flex-wrap gap-2">
              {ALL_ROLE_KEYS.map((role) => {
                const active = userForm.roles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleRole(role)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-[#17807D] text-white'
                        : 'bg-[#F3F5F6] dark:bg-[#1F2328] text-[#636B76]'
                    }`}
                  >
                    {active && <CheckCircle2 className="w-3 h-3" />}
                    <span>{ROLE_LABELS[role]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1.5">
              Branch Access (Leave all unchecked for full access to all branches)
            </label>
            <div className="flex flex-wrap gap-2">
              {data.branches.map((b) => {
                const active = userForm.allowedBranchIds.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toggleBranchScope(b.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                      active
                        ? 'bg-[#D4F56B] text-[#14161A]'
                        : 'bg-[#F3F5F6] dark:bg-[#1F2328] text-[#636B76]'
                    }`}
                  >
                    {b.city} ({b.code})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

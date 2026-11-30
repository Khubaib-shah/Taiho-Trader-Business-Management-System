import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  FileSpreadsheet,
  Cog,
  Truck,
  Wrench,
  BarChart3,
  Settings,
  Sun,
  Moon,
  HelpCircle,
  Plus,
  Menu,
  X,
  ChevronDown,
  AlertCircle,
  RefreshCw,
  LogOut,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTheme } from '../../context/ThemeContext.tsx';
import { getLocalPakistanDate } from '../../utils/taihoMath.ts';
import { APPLE_BUBBLE_SPRING } from '../../utils/appleBubbleMotion.ts';
import { AppleBubbleButton } from '../common/AppleBubbleButton.tsx';
import { PWAInstallButton } from '../common/PWAInstallButton.tsx';
import { AuthUser, Branch, PermissionKey, RoleKey } from '../../types/index.ts';
import { hasAnyPermission, hasPermission, ROLE_LABELS } from '../../utils/rbac.ts';

export type NavItemKey =
  | 'dashboard'
  | 'crm'
  | 'sales'
  | 'products'
  | 'procurement'
  | 'operations'
  | 'finance'
  | 'settings';

interface FloatingIslandShellProps {
  currentTab: NavItemKey;
  onSelectTab: (tab: NavItemKey) => void;
  companyName?: string;
  companyLogoUrl?: string;
  branches: Branch[];
  selectedBranchId: number;
  onSelectBranch: (branchId: number) => void;
  pendingCount?: number;
  activeServicesCount?: number;
  globalError?: string | null;
  onDismissError?: () => void;
  onRetrySync?: () => void;
  onQuickAction: (action: 'new-quotation' | 'new-service' | 'new-expense') => void;
  currentUser?: AuthUser | null;
  onSwitchDemoRole?: (roles: RoleKey[], branchIds?: number[]) => void;
  onLogout?: () => void;
  children: React.ReactNode;
}

const PAGE_TITLES: Record<NavItemKey, string> = {
  dashboard: 'Overview',
  crm: 'CRM & Customers',
  sales: 'Sales & Billing',
  products: 'Machinery Catalog',
  procurement: 'Suppliers & POs',
  operations: 'Operations & Service',
  finance: 'Finance & Reports',
  settings: 'Settings',
};

const NAV_PERMISSIONS: Record<NavItemKey, PermissionKey[]> = {
  dashboard: ['dashboard.view'],
  crm: ['crm.view'],
  sales: ['quotations.view', 'sales_orders.view', 'invoices.view', 'payments.view'],
  products: ['products.view'],
  procurement: ['purchases.view', 'suppliers.view'],
  operations: ['inventory.view', 'deliveries.view', 'services.view'],
  finance: ['expenses.view', 'reports.view'],
  settings: ['settings.manage', 'users.manage', 'branches.manage'],
};

const ALL_ROLES: RoleKey[] = [
  'admin',
  'sales_manager',
  'accountant',
  'inventory_manager',
  'technician',
];

function formatOrdinalHeaderDate(pktDateStr: string = getLocalPakistanDate()): string {
  const [yearStr, monthStr, dayStr] = pktDateStr.split('-');
  const day = parseInt(dayStr, 10);
  const year = parseInt(yearStr, 10);
  const suffix =
    day % 10 === 1 && day !== 11
      ? 'st'
      : day % 10 === 2 && day !== 12
      ? 'nd'
      : day % 10 === 3 && day !== 13
      ? 'rd'
      : 'th';
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[parseInt(monthStr, 10) - 1] || '';
  return `${day}${suffix} ${month} ${year}`;
}

export const FloatingIslandShell: React.FC<FloatingIslandShellProps> = ({
  currentTab,
  onSelectTab,
  companyName = 'Taiho Trader',
  companyLogoUrl = '',
  branches,
  selectedBranchId,
  onSelectBranch,
  pendingCount = 0,
  activeServicesCount = 0,
  globalError = null,
  onDismissError,
  onRetrySync,
  onQuickAction,
  currentUser,
  onSwitchDemoRole,
  onLogout,
  children,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [railExpanded, setRailExpanded] = useState(false);

  const userInitials = useMemo(() => {
    const raw = (currentUser?.name || companyName || 'TT').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  }, [currentUser?.name, companyName]);

  const handleRailBlur = (e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setRailExpanded(false);
    }
  };

  const isDemoMode = currentUser?.workspace === 'demo';
  const canCreateQuotation = hasPermission(currentUser, 'quotations.manage');
  const canManageService = hasPermission(currentUser, 'services.manage');

  const accessibleBranches = useMemo(() => {
    const active = branches.filter((b) => b.isActive);
    if (!currentUser || !currentUser.allowedBranchIds || currentUser.allowedBranchIds.length === 0) {
      return active;
    }
    if (currentUser.roles.includes('admin')) return active;
    return active.filter((b) => currentUser.allowedBranchIds.includes(b.id));
  }, [branches, currentUser]);

  const canViewAllBranches =
    !currentUser?.allowedBranchIds?.length || currentUser.roles.includes('admin');

  const selectedBranchName =
    selectedBranchId === 0
      ? 'All Branches'
      : accessibleBranches.find((b) => b.id === selectedBranchId)?.name ||
        branches.find((b) => b.id === selectedBranchId)?.name ||
        'Branch';

  const allModules: Array<{
    key: NavItemKey;
    shortLabel: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = useMemo(() => {
    const raw = [
      { key: 'dashboard' as NavItemKey, shortLabel: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard },
      { key: 'crm' as NavItemKey, shortLabel: 'CRM', label: 'CRM & Customers', icon: Users },
      {
        key: 'sales' as NavItemKey,
        shortLabel: 'SALES',
        label: 'Quotations & Billing',
        icon: FileSpreadsheet,
        badge: pendingCount > 0 ? pendingCount : undefined,
      },
      { key: 'products' as NavItemKey, shortLabel: 'MACHINERY', label: 'Machinery Catalog', icon: Cog },
      { key: 'procurement' as NavItemKey, shortLabel: 'PURCHASES', label: 'Suppliers & POs', icon: Truck },
      {
        key: 'operations' as NavItemKey,
        shortLabel: 'OPERATIONS',
        label: 'Delivery & Service',
        icon: Wrench,
        badge: activeServicesCount > 0 ? activeServicesCount : undefined,
      },
      { key: 'finance' as NavItemKey, shortLabel: 'REPORTS', label: 'Finance & Reports', icon: BarChart3 },
      { key: 'settings' as NavItemKey, shortLabel: 'SETTINGS', label: 'Settings & Users', icon: Settings },
    ];
    return raw.filter((item) => hasAnyPermission(currentUser, NAV_PERMISSIONS[item.key]));
  }, [currentUser, pendingCount, activeServicesCount]);

  const topNavModules = allModules.filter((m) => m.key !== 'settings');
  const canAccessSettings = allModules.some((m) => m.key === 'settings');
  const todayFormatted = formatOrdinalHeaderDate();

  const renderBrandMark = (sizeClass = 'w-full h-full rounded-[11px]') => {
    const logoSrc =
      companyLogoUrl && /^(https?:\/\/|\/|data:image\/)/i.test(companyLogoUrl)
        ? companyLogoUrl
        : '/assets/aistudio/taiho-logo-120x120_f074dc3c.jpg';
    return (
      <div
        className={`relative z-10 ${sizeClass} bg-white flex items-center justify-center p-0.5 overflow-hidden`}
      >
        <img
          src={logoSrc}
          alt={companyName}
          className="w-full h-full object-contain"
        />
      </div>
    );
  };

  const quickActionHandler = () => {
    if (canCreateQuotation) onQuickAction('new-quotation');
    else if (canManageService) onQuickAction('new-service');
    else onQuickAction('new-expense');
  };

  const quickActionLabel = canCreateQuotation
    ? 'NEW QUOTATION'
    : canManageService
    ? 'SERVICE TICKET'
    : 'NEW EXPENSE';

  return (
    <div className="min-h-screen bg-[#F2F4F4] dark:bg-[#0F1113] text-[#14161A] dark:text-[#F2F4F5] relative transition-colors duration-200 selection:bg-[#D4F56B] selection:text-[#14161A]">
      {/* TOP FADE GRADIENT CANOPY MASK (Desktop xl+) */}
      <div className="hidden xl:block pointer-events-none fixed top-0 inset-x-0 h-[92px] bg-gradient-to-b from-[#F2F4F4] via-[#F2F4F4]/92 to-transparent dark:from-[#0F1113] dark:via-[#0F1113]/92 dark:to-transparent z-30" />

      {/* DESKTOP TOP FLOATING ISLAND ROW */}
      <div className="hidden xl:flex fixed top-5 inset-x-0 px-5 z-40 items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-3 min-w-0 pointer-events-auto">
          {/* LOGO TILE */}
          <AppleBubbleButton
            type="button"
            onClick={() => onSelectTab('dashboard')}
            aria-label="Go to Overview"
            hoverScale={1.04}
            tapScale={0.92}
            className="w-[52px] h-[52px] shrink-0 rounded-[18px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] flex items-center justify-center p-1.5 cursor-pointer"
          >
            {renderBrandMark('w-9 h-9 rounded-[11px]')}
          </AppleBubbleButton>

          {/* PRIMARY FLOATING NAV PILL */}
          <nav
            aria-label="Primary Navigation"
            className="h-12 shrink-0 rounded-full px-1.5 bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] flex items-center gap-0.5"
          >
            {topNavModules.map((tab) => {
              const isActive = currentTab === tab.key;
              return (
                <AppleBubbleButton
                  key={tab.key}
                  type="button"
                  onClick={() => onSelectTab(tab.key)}
                  hoverScale={1.02}
                  tapScale={0.92}
                  rippleClassName="bg-black/[0.06] dark:bg-white/[0.10]"
                  className={`relative px-3 2xl:px-3.5 h-9 rounded-full text-xs font-bold tracking-[0.03em] transition-colors duration-150 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-[#14161A] dark:text-[#F2F4F5]'
                      : 'text-[#4A515B] dark:text-[#A3AAB3] hover:text-[#14161A] dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktopNavPill"
                      transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                      className="absolute inset-0 rounded-full bg-[#EDEEEF] dark:bg-[#272C33] z-0"
                    />
                  )}
                  <span className="relative z-10">{tab.shortLabel}</span>
                  {tab.badge !== undefined && (
                    <span className="relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#D4F56B] text-[#14161A] font-mono tabular-nums leading-none">
                      {tab.badge}
                    </span>
                  )}
                </AppleBubbleButton>
              );
            })}
          </nav>
        </div>

        {/* DESKTOP TOP-RIGHT UTILITY CLUSTER */}
        <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
          {/* BRANCH SWITCHER */}
          <div className="relative">
            <AppleBubbleButton
              type="button"
              onClick={() => {
                setBranchDropdownOpen((o) => !o);
                setProfileDropdownOpen(false);
              }}
              hoverScale={1.02}
              tapScale={0.93}
              className="h-10 px-3.5 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] flex items-center gap-1.5 text-xs font-bold text-[#14161A] dark:text-[#F2F4F5] whitespace-nowrap cursor-pointer"
            >
              <Building2 className="relative z-10 w-3.5 h-3.5 text-[#17807D] dark:text-[#D4F56B]" />
              <span className="relative z-10 max-w-[110px] truncate">{selectedBranchName}</span>
              <ChevronDown className="relative z-10 w-3 h-3 text-[#636B76]" />
            </AppleBubbleButton>

            <AnimatePresence>
              {branchDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-12 w-56 p-1.5 rounded-[18px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_14px_38px_rgba(20,22,26,0.18)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.55)] z-50"
                >
                  {canViewAllBranches && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectBranch(0);
                        setBranchDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs rounded-[11px] font-semibold transition cursor-pointer ${
                        selectedBranchId === 0
                          ? 'bg-[#D4F56B] text-[#14161A] font-bold'
                          : 'hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328]'
                      }`}
                    >
                      All Branches (Consolidated)
                    </button>
                  )}
                  {accessibleBranches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        onSelectBranch(b.id);
                        setBranchDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs rounded-[11px] font-semibold transition cursor-pointer flex items-center justify-between ${
                        selectedBranchId === b.id
                          ? 'bg-[#D4F56B] text-[#14161A] font-bold'
                          : 'hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328]'
                      }`}
                    >
                      <span>{b.name}</span>
                      <span className="text-[10px] font-mono tabular-nums opacity-75">{b.code}</span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {isDemoMode && (
            <div
              data-testid="demo-mode-badge"
              className="hidden 2xl:flex h-10 px-3 rounded-full border border-[#17807D]/30 dark:border-[#D4F56B]/30 bg-[#17807D]/10 dark:bg-[#D4F56B]/15 items-center gap-1.5 text-[11px] font-extrabold tracking-[0.08em] uppercase text-[#17807D] dark:text-[#D4F56B] whitespace-nowrap"
            >
              <span>DEMO</span>
            </div>
          )}

          <PWAInstallButton variant="pill" />

          <AppleBubbleButton
            type="button"
            onClick={quickActionHandler}
            hoverScale={1.02}
            tapScale={0.92}
            rippleClassName="bg-white/35"
            className="h-10 px-4 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] font-extrabold text-xs tracking-wider uppercase flex items-center gap-1.5 transition-colors duration-150 shadow-[0_1px_2px_rgba(20,22,26,0.06)] dark:shadow-none whitespace-nowrap cursor-pointer"
          >
            <Plus className="relative z-10 w-4 h-4 stroke-[2.5]" />
            <span className="relative z-10">{quickActionLabel}</span>
          </AppleBubbleButton>

          <div className="relative">
            <AppleBubbleButton
              type="button"
              onClick={() => {
                setProfileDropdownOpen((o) => !o);
                setBranchDropdownOpen(false);
              }}
              hoverScale={1.02}
              tapScale={0.92}
              className="h-10 pl-1.5 pr-3 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] flex items-center gap-2 hover:border-[#D7DBDF] dark:hover:border-[#373E47] focus:outline-none transition-colors whitespace-nowrap cursor-pointer"
            >
              <div className="relative z-10 w-7 h-7 rounded-full bg-[#17807D] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                {userInitials}
              </div>
              <span className="relative z-10 text-xs font-bold text-[#14161A] dark:text-[#F2F4F5] max-w-[100px] truncate">
                {currentUser?.name?.split(' ')[0] || 'Taiho'}
              </span>
              <ChevronDown className="relative z-10 w-3 h-3 text-[#636B76]" />
            </AppleBubbleButton>

            <AnimatePresence>
              {profileDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-12 w-64 p-2 rounded-[18px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_14px_38px_rgba(20,22,26,0.18)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.55)] z-50"
                >
                  <div className="p-2 border-b border-[#E3E6E8] dark:border-[#2A2F35]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-[#14161A] dark:text-[#F2F4F5] truncate">
                        {currentUser?.name || companyName}
                      </div>
                      {isDemoMode && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[#17807D]/15 text-[#17807D] dark:bg-[#D4F56B]/20 dark:text-[#D4F56B]">
                          Demo
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#636B76] dark:text-[#8A929C] truncate">
                      {currentUser?.email || 'Taiho Trader BMS'}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(currentUser?.roles || []).map((r) => (
                        <span
                          key={r}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F3F5F6] dark:bg-[#272C33] text-[#4A515B] dark:text-[#C5CCD4]"
                        >
                          {ROLE_LABELS[r]}
                        </span>
                      ))}
                    </div>
                  </div>

                  {isDemoMode && onSwitchDemoRole && (
                    <div className="py-1.5 border-b border-[#E3E6E8] dark:border-[#2A2F35]">
                      <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#636B76] dark:text-[#8A929C] flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        Switch Demo Role
                      </div>
                      <div className="space-y-0.5">
                        {ALL_ROLES.map((roleKey) => {
                          const activeRole =
                            currentUser?.roles.length === 1 && currentUser.roles[0] === roleKey;
                          return (
                            <button
                              key={roleKey}
                              type="button"
                              onClick={() => {
                                onSwitchDemoRole([roleKey], []);
                                setProfileDropdownOpen(false);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 text-xs rounded-[11px] font-medium transition cursor-pointer flex items-center justify-between ${
                                activeRole
                                  ? 'bg-[#D4F56B] text-[#14161A] font-bold'
                                  : 'hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328]'
                              }`}
                            >
                              <span>{ROLE_LABELS[roleKey]}</span>
                              {activeRole && <span className="text-[10px]">Active</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="py-1 space-y-0.5">
                    {canAccessSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTab('settings');
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-2 text-xs rounded-[11px] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328] font-medium transition cursor-pointer"
                      >
                        Company &amp; System Settings
                      </button>
                    )}
                    <PWAInstallButton
                      variant="menu-item"
                      onActionComplete={() => setProfileDropdownOpen(false)}
                    />
                  </div>
                  {onLogout && (
                    <div className="pt-1 mt-1 border-t border-[#E3E6E8] dark:border-[#2A2F35]">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileDropdownOpen(false);
                          onLogout();
                        }}
                        className="w-full flex items-center gap-2 text-left px-2.5 py-2 text-xs rounded-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold transition cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* DESKTOP FLOATING HOVER-TO-EXPAND LEFT SIDEBAR RAIL (52px -> 216px, ZERO REFLOW) */}
      <motion.aside
        aria-label="Workspace Sidebar"
        onMouseEnter={() => setRailExpanded(true)}
        onMouseLeave={() => setRailExpanded(false)}
        onFocusCapture={() => setRailExpanded(true)}
        onBlurCapture={handleRailBlur}
        animate={{ width: railExpanded ? 216 : 52 }}
        transition={APPLE_BUBBLE_SPRING}
        className={`hidden xl:flex fixed top-24 left-5 flex-col items-stretch p-1.5 gap-1.5 bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] rounded-[20px] overflow-hidden max-h-[calc(100vh-176px)] transition-shadow duration-200 ${
          railExpanded
            ? 'z-50 shadow-[0_14px_38px_rgba(20,22,26,0.14)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.52)]'
            : 'z-30 shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)]'
        }`}
      >
        <div className="flex flex-col gap-1.5 overflow-y-auto no-scrollbar">
          {topNavModules.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectTab(item.key)}
                title={railExpanded ? undefined : item.label}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full h-10 rounded-[14px] flex items-center overflow-hidden transition-colors duration-150 cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#D4F56B] text-[#14161A] font-extrabold'
                    : 'text-[#4A515B] dark:text-[#A3AAB3] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328] hover:text-[#14161A] dark:hover:text-white font-semibold'
                }`}
              >
                <span className="w-10 h-10 shrink-0 flex items-center justify-center relative">
                  <Icon className="w-4 h-4" />
                  {!railExpanded && item.badge !== undefined && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#17807D] dark:bg-[#D4F56B]" />
                  )}
                </span>
                <AnimatePresence initial={false}>
                  {railExpanded && (
                    <motion.span
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -6 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="flex-1 min-w-0 pr-2.5 flex items-center justify-between gap-2 text-xs whitespace-nowrap"
                    >
                      <span className="truncate">{item.label}</span>
                      {item.badge !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold leading-none shrink-0 ${
                            isActive
                              ? 'bg-[#14161A]/15 text-[#14161A]'
                              : 'bg-[#EDEEEF] dark:bg-[#272C33] text-[#14161A] dark:text-[#F2F4F5]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            );
          })}

          <div className="mx-2 h-px bg-[#E3E6E8] dark:bg-[#2A2F35] my-0.5 shrink-0" />

          {canAccessSettings && (
            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              title={railExpanded ? undefined : 'Settings & Users'}
              aria-label="Settings & Users"
              aria-current={currentTab === 'settings' ? 'page' : undefined}
              className={`w-full h-10 rounded-[14px] flex items-center overflow-hidden transition-colors cursor-pointer shrink-0 ${
                currentTab === 'settings'
                  ? 'bg-[#D4F56B] text-[#14161A] font-extrabold'
                  : 'text-[#4A515B] dark:text-[#A3AAB3] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328] hover:text-[#14161A] dark:hover:text-white font-semibold'
              }`}
            >
              <span className="w-10 h-10 shrink-0 flex items-center justify-center">
                <Settings className="w-4 h-4" />
              </span>
              <AnimatePresence initial={false}>
                {railExpanded && (
                  <motion.span
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="pr-2.5 text-xs whitespace-nowrap truncate"
                  >
                    Settings &amp; Users
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          )}

          <button
            type="button"
            onClick={() => setHelpModalOpen(true)}
            title={railExpanded ? undefined : 'Workflow Guide'}
            aria-label="Workflow Guide"
            className="w-full h-10 rounded-[14px] flex items-center overflow-hidden text-[#4A515B] dark:text-[#A3AAB3] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328] hover:text-[#14161A] dark:hover:text-white font-semibold transition-colors cursor-pointer shrink-0"
          >
            <span className="w-10 h-10 shrink-0 flex items-center justify-center">
              <HelpCircle className="w-4 h-4" />
            </span>
            <AnimatePresence initial={false}>
              {railExpanded && (
                <motion.span
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -6 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="pr-2.5 text-xs whitespace-nowrap truncate"
                >
                  Workflow Guide
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      </motion.aside>

      {/* DESKTOP SYNCED FLOATING BOTTOM-LEFT THEME TOGGLE (52px -> 216px) */}
      <motion.div
        onMouseEnter={() => setRailExpanded(true)}
        onMouseLeave={() => setRailExpanded(false)}
        onFocusCapture={() => setRailExpanded(true)}
        onBlurCapture={handleRailBlur}
        animate={{ width: railExpanded ? 216 : 52 }}
        transition={APPLE_BUBBLE_SPRING}
        className={`hidden xl:block fixed bottom-5 left-5 h-[52px] p-1.5 rounded-[20px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] overflow-hidden transition-shadow duration-200 ${
          railExpanded
            ? 'z-50 shadow-[0_14px_38px_rgba(20,22,26,0.14)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.52)]'
            : 'z-30 shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)]'
        }`}
      >
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="w-full h-10 rounded-[14px] flex items-center overflow-hidden text-[#14161A] dark:text-[#F2F4F5] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328] transition-colors cursor-pointer"
        >
          <span className="w-10 h-10 shrink-0 flex items-center justify-center">
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#F6E7A1]" />
            ) : (
              <Moon className="w-4 h-4 text-[#14161A]" />
            )}
          </span>
          <AnimatePresence initial={false}>
            {railExpanded && (
              <motion.span
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="pr-2.5 text-xs font-bold whitespace-nowrap truncate"
              >
                {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </motion.div>

      {/* MOBILE & TABLET FLOATING HEADER (< xl) */}
      <header className="xl:hidden px-4 sm:px-6 pt-3 pb-1 space-y-3">
        <div className="flex items-center justify-between">
          <AppleBubbleButton
            type="button"
            onClick={() => onSelectTab('dashboard')}
            aria-label="Taiho Trader Home"
            hoverScale={1.04}
            tapScale={0.88}
            className="w-11 h-11 rounded-[16px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] flex items-center justify-center p-1 cursor-pointer"
          >
            {renderBrandMark('w-full h-full rounded-[11px]')}
          </AppleBubbleButton>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter Branch"
              value={selectedBranchId}
              onChange={(e) => onSelectBranch(Number(e.target.value))}
              className="h-10 px-3 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5]"
            >
              {canViewAllBranches && <option value={0}>All Branches</option>}
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <AppleBubbleButton
              type="button"
              onClick={quickActionHandler}
              aria-label={quickActionLabel}
              hoverScale={1.05}
              tapScale={0.88}
              className="w-10 h-10 rounded-full bg-[#D4F56B] text-[#14161A] flex items-center justify-center cursor-pointer"
            >
              <Plus className="relative z-10 w-5 h-5 stroke-[2.2]" />
            </AppleBubbleButton>
            <AppleBubbleButton
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open Navigation Menu"
              hoverScale={1.05}
              tapScale={0.88}
              className="w-10 h-10 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] flex items-center justify-center text-[#14161A] dark:text-white cursor-pointer"
            >
              <Menu className="relative z-10 w-5 h-5" />
            </AppleBubbleButton>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="text-[22px] sm:text-[26px] leading-tight font-extrabold tracking-[-0.02em] text-[#14161A] dark:text-[#F2F4F5] truncate">
                {PAGE_TITLES[currentTab]}
              </div>
              {isDemoMode && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#17807D]/15 text-[#17807D] dark:bg-[#D4F56B]/20 dark:text-[#D4F56B] shrink-0">
                  Demo
                </span>
              )}
            </div>
            <div className="text-xs font-medium text-[#636B76] dark:text-[#8A929C] mt-0.5">
              {todayFormatted} · {selectedBranchName}
            </div>
          </div>

          <AppleBubbleButton
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            hoverScale={1.05}
            tapScale={0.88}
            className="w-10 h-10 rounded-[14px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] flex items-center justify-center text-[#14161A] dark:text-[#F6E7A1] cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="relative z-10 w-4 h-4" /> : <Moon className="relative z-10 w-4 h-4" />}
          </AppleBubbleButton>
        </div>
      </header>

      {/* MOBILE BOTTOM FLOATING PILL NAV (< xl) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="xl:hidden fixed bottom-3.5 inset-x-0 mx-auto w-[min(92%,380px)] h-16 bg-white/95 dark:bg-[#181B1F]/95 backdrop-blur-md rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_8px_28px_rgba(20,22,26,0.1)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.42)] px-3 flex items-center justify-between z-40"
      >
        {[
          { key: 'dashboard' as NavItemKey, icon: LayoutDashboard, label: 'Overview' },
          { key: 'sales' as NavItemKey, icon: FileSpreadsheet, label: 'Sales', badge: pendingCount },
        ].map((item) => {
          const Icon = item.icon;
          const allowed = allModules.some((m) => m.key === item.key);
          if (!allowed) return <div key={item.key} className="w-12 h-12" />;
          return (
            <AppleBubbleButton
              key={item.key}
              type="button"
              onClick={() => onSelectTab(item.key)}
              aria-label={item.label}
              hoverScale={1.04}
              tapScale={0.86}
              className="w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            >
              {currentTab === item.key && (
                <motion.span
                  layoutId="mobileNavActive"
                  transition={APPLE_BUBBLE_SPRING}
                  className="absolute inset-0 rounded-full bg-[#EDEEEF] dark:bg-[#272C33]"
                />
              )}
              <Icon
                className={`relative z-10 w-5 h-5 ${
                  currentTab === item.key
                    ? 'text-[#14161A] dark:text-[#F2F4F5] stroke-[2.2]'
                    : 'text-[#636B76] dark:text-[#8A929C]'
                }`}
              />
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1.5 right-1.5 z-20 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4F56B] text-[#14161A] text-[10px] font-black flex items-center justify-center leading-none">
                  {item.badge}
                </span>
              ) : null}
            </AppleBubbleButton>
          );
        })}

        <AppleBubbleButton
          type="button"
          onClick={quickActionHandler}
          aria-label={quickActionLabel}
          hoverScale={1.06}
          tapScale={0.86}
          rippleClassName="bg-black/[0.08]"
          className="w-12 h-12 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] flex items-center justify-center shadow-[0_1px_3px_rgba(20,22,26,0.08)] cursor-pointer"
        >
          <Plus className="relative z-10 w-6 h-6 stroke-[2.3]" />
        </AppleBubbleButton>

        {[
          { key: 'operations' as NavItemKey, icon: Wrench, label: 'Operations' },
          { key: 'finance' as NavItemKey, icon: BarChart3, label: 'Reports' },
        ].map((item) => {
          const Icon = item.icon;
          const allowed = allModules.some((m) => m.key === item.key);
          if (!allowed) return <div key={item.key} className="w-12 h-12" />;
          return (
            <AppleBubbleButton
              key={item.key}
              type="button"
              onClick={() => onSelectTab(item.key)}
              aria-label={item.label}
              hoverScale={1.04}
              tapScale={0.86}
              className="w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer"
            >
              {currentTab === item.key && (
                <motion.span
                  layoutId="mobileNavActive"
                  transition={APPLE_BUBBLE_SPRING}
                  className="absolute inset-0 rounded-full bg-[#EDEEEF] dark:bg-[#272C33]"
                />
              )}
              <Icon
                className={`relative z-10 w-5 h-5 ${
                  currentTab === item.key
                    ? 'text-[#14161A] dark:text-[#F2F4F5] stroke-[2.2]'
                    : 'text-[#636B76] dark:text-[#8A929C]'
                }`}
              />
            </AppleBubbleButton>
          );
        })}
      </nav>

      {/* MOBILE SLIDE-OVER DRAWER */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative w-[85%] max-w-[330px] bg-white dark:bg-[#181B1F] h-full shadow-2xl z-50 flex flex-col p-5 border-r border-[#E3E6E8] dark:border-[#2A2F35]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#E3E6E8] dark:border-[#2A2F35]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9">{renderBrandMark('w-9 h-9 rounded-[12px]')}</div>
                  <div>
                    <div className="font-bold text-sm tracking-tight text-[#14161A] dark:text-[#F2F4F5]">
                      {companyName}
                    </div>
                    <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
                      {selectedBranchName}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close Menu"
                  className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-1">
                <div className="text-[10px] font-bold text-[#636B76] dark:text-[#8A929C] uppercase tracking-wider px-2 py-1">
                  Business Modules
                </div>
                {allModules.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.key);
                        setMobileDrawerOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[14px] text-xs font-bold tracking-wide transition cursor-pointer ${
                        isActive
                          ? 'bg-[#D4F56B] text-[#14161A]'
                          : 'text-[#4A515B] dark:text-[#A3AAB3] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span className="px-2 py-0.5 rounded-full bg-[#17807D] text-white text-[10px] font-bold">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}

                {isDemoMode && onSwitchDemoRole && (
                  <div className="pt-3 mt-3 border-t border-[#E3E6E8] dark:border-[#2A2F35]">
                    <div className="text-[10px] font-bold text-[#636B76] dark:text-[#8A929C] uppercase tracking-wider px-2 py-1">
                      Demo Role Switcher
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 mt-1">
                      {ALL_ROLES.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            onSwitchDemoRole([r], []);
                            setMobileDrawerOpen(false);
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer ${
                            currentUser?.roles.includes(r) && currentUser.roles.length === 1
                              ? 'bg-[#D4F56B] border-[#14161A]/15 text-[#14161A]'
                              : 'border-[#E3E6E8] dark:border-[#2A2F35] text-[#4A515B] dark:text-[#A3AAB3]'
                          }`}
                        >
                          {ROLE_LABELS[r]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[#E3E6E8] dark:border-[#2A2F35] space-y-1.5">
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[14px] text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </span>
                    <span className="text-[11px] font-medium text-[#636B76] truncate max-w-[140px]">
                      {currentUser?.email}
                    </span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MAIN FULL-WIDTH CONTENT CANOPY */}
      <main className="w-full max-w-[1600px] mx-auto min-h-screen pt-3 sm:pt-5 xl:pt-[90px] pb-28 xl:pb-12 px-4 sm:px-6 xl:pl-[92px] xl:pr-6">
        {globalError && (
          <div className="mb-4 rounded-[16px] border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{globalError}</span>
            </div>
            <div className="flex items-center gap-2">
              {onRetrySync && (
                <button
                  type="button"
                  onClick={onRetrySync}
                  className="px-3 py-1.5 rounded-full bg-rose-600 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  className="px-2.5 py-1.5 rounded-full hover:bg-rose-200/50 dark:hover:bg-rose-900/50 font-semibold text-[11px] cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        <motion.div
          key={currentTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="w-full"
        >
          {children}
        </motion.div>
      </main>

      {/* WORKFLOW GUIDE MODAL */}
      <AnimatePresence>
        {helpModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16 }}
              className="w-full max-w-md bg-white dark:bg-[#181B1F] rounded-[22px] border border-[#E3E6E8] dark:border-[#2A2F35] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E3E6E8] dark:border-[#2A2F35]">
                <h3 className="font-bold text-sm text-[#14161A] dark:text-white uppercase tracking-wider">
                  Taiho Trader Workflow Guide
                </h3>
                <button
                  type="button"
                  onClick={() => setHelpModalOpen(false)}
                  className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="py-4 space-y-3 text-xs text-[#4A515B] dark:text-[#A3AAB3] leading-relaxed">
                <p>
                  <strong className="text-[#14161A] dark:text-white">1. CRM to Quotation:</strong>{' '}
                  Capture leads in CRM, convert to customers without duplicates, and build versioned quotations (v1, v2, v3) with downloadable PDFs.
                </p>
                <p>
                  <strong className="text-[#14161A] dark:text-white">2. Orders, Invoices & Payments:</strong>{' '}
                  Convert accepted quotations into Sales Orders in one click, issue locked Invoices with credit/debit adjustments, and record partial or full payments.
                </p>
                <p>
                  <strong className="text-[#14161A] dark:text-white">3. Branches, Delivery & Service:</strong>{' '}
                  Filter Faisalabad, Lahore, and Karachi from the top branch switcher. Toggle Inventory tracking anytime in Settings without disrupting orders.
                </p>
              </div>
              <div className="pt-3 border-t border-[#E3E6E8] dark:border-[#2A2F35] flex justify-end">
                <button
                  type="button"
                  onClick={() => setHelpModalOpen(false)}
                  className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] font-bold text-xs uppercase cursor-pointer"
                >
                  Got It
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

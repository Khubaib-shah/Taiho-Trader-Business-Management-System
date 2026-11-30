import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { FloatingIslandShell, NavItemKey } from './components/shell/FloatingIslandShell.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { ToastContainer } from './components/common/Toast.tsx';
import { OfflineIndicator } from './components/common/OfflineIndicator.tsx';
import { DocumentPreviewModal } from './components/common/DocumentPreviewModal.tsx';
import { useAppStore } from './store/useAppStore.ts';
import { api, setUnauthorizedHandler } from './services/api.ts';
import { AuthUser, RoleKey } from './types/index.ts';
import { PrintableDocument } from './utils/documentPdf.ts';
import { hasAnyPermission, ROLE_LABELS } from './utils/rbac.ts';
import { DEMO_SESSION_KEY, demoLocalStore } from './utils/demoLocalStore.ts';

import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { CrmPage } from './pages/CrmPage.tsx';
import { SalesPage } from './pages/SalesPage.tsx';
import { ProductsPage } from './pages/ProductsPage.tsx';
import { ProcurementPage } from './pages/ProcurementPage.tsx';
import { OperationsPage } from './pages/OperationsPage.tsx';
import { FinancePage } from './pages/FinancePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

function AppContent() {
  const {
    data,
    selectedBranchId,
    setSelectedBranchId,
    globalError,
    clearGlobalError,
    toasts,
    dismissToast,
    addToast,
    bootstrap,
    setWorkspace,
    resetStore,
  } = useAppStore();

  const [authStatus, setAuthStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>(
    'checking'
  );
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [currentTab, setCurrentTab] = useState<NavItemKey>('dashboard');
  const [previewDoc, setPreviewDoc] = useState<PrintableDocument | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [quickQuoteSignal, setQuickQuoteSignal] = useState(0);
  const [quickServiceSignal, setQuickServiceSignal] = useState(0);
  const [quickExpenseSignal, setQuickExpenseSignal] = useState(0);

  const handleForcedLogout = useCallback(
    (reason?: 'expired' | 'unauthorized') => {
      demoLocalStore.clearSession();
      setCurrentUser(null);
      setAuthStatus('unauthenticated');
      setWorkspace('real');
      resetStore();
      setCurrentTab('dashboard');
      if (reason === 'expired') {
        setSessionNotice(
          'Your 1-hour session expired and temporary local data was cleared. Sign in again to load fresh data.'
        );
      }
    },
    [resetStore, setWorkspace]
  );

  useEffect(() => {
    setUnauthorizedHandler(handleForcedLogout);
    return () => setUnauthorizedHandler(null);
  }, [handleForcedLogout]);

  useEffect(() => {
    let active = true;
    api.auth
      .me()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.user) {
          setSessionNotice(null);
          setCurrentUser(res.user);
          setWorkspace(res.user.workspace === 'demo' ? 'demo' : 'real');
          setAuthStatus('authenticated');
        } else {
          if (res.expired) {
            setSessionNotice(
              'Your 1-hour session expired and temporary local data was cleared. Sign in again to load fresh data.'
            );
          }
          setCurrentUser(null);
          setAuthStatus('unauthenticated');
        }
      })
      .catch(() => {
        if (!active) return;
        setCurrentUser(null);
        setAuthStatus('unauthenticated');
      });
    return () => {
      active = false;
    };
  }, [setWorkspace]);

  // Automatic 1-hour localStorage session expiry watcher (timer + visibility/focus + cross-tab sync)
  useEffect(() => {
    if (authStatus !== 'authenticated' || currentUser?.workspace !== 'demo') return;

    const checkExpiry = () => {
      if (!demoLocalStore.isSessionActive()) {
        handleForcedLogout('expired');
      }
    };

    const remainingMs = demoLocalStore.getSessionRemainingMs();
    if (remainingMs <= 0) {
      handleForcedLogout('expired');
      return;
    }

    const exactTimer = window.setTimeout(checkExpiry, remainingMs + 50);
    const heartbeat = window.setInterval(checkExpiry, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') checkExpiry();
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === DEMO_SESSION_KEY || e.key === null) {
        checkExpiry();
      }
    };

    window.addEventListener('focus', checkExpiry);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.clearTimeout(exactTimer);
      window.clearInterval(heartbeat);
      window.removeEventListener('focus', checkExpiry);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
    };
  }, [authStatus, currentUser, handleForcedLogout]);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      bootstrap({ force: true });
    }
  }, [authStatus, bootstrap]);

  // Enforce branch scope if user is restricted to specific branches
  useEffect(() => {
    if (!currentUser) return;
    if (
      !currentUser.roles.includes('admin') &&
      currentUser.allowedBranchIds.length > 0 &&
      (selectedBranchId === 0 || !currentUser.allowedBranchIds.includes(selectedBranchId))
    ) {
      setSelectedBranchId(currentUser.allowedBranchIds[0]);
    }
  }, [currentUser, selectedBranchId, setSelectedBranchId]);

  const handleLoginSuccess = (user: AuthUser) => {
    setSessionNotice(null);
    setWorkspace(user.workspace === 'demo' ? 'demo' : 'real');
    resetStore();
    setCurrentUser(user);
    setCurrentTab('dashboard');
    setAuthStatus('authenticated');
  };

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore
    }
    setSessionNotice(null);
    setCurrentUser(null);
    setAuthStatus('unauthenticated');
    setWorkspace('real');
    resetStore();
    setCurrentTab('dashboard');
  };

  const handleSwitchDemoRole = async (roles: RoleKey[]) => {
    const primaryRole = roles[0];
    const matchingDemoUser =
      data.users.find((u) => u.roles.includes(primaryRole)) || data.users[0];
    if (!matchingDemoUser) return;
    try {
      const updatedUser = await api.auth.switchDemoRole(matchingDemoUser.id);
      setCurrentUser(updatedUser);
      setCurrentTab('dashboard');
      addToast('info', `Switched Demo View to ${ROLE_LABELS[primaryRole]} (${updatedUser.name})`);
      await bootstrap({ force: true });
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to switch demo role');
    }
  };

  const handleQuickAction = (action: 'new-quotation' | 'new-service' | 'new-expense') => {
    if (action === 'new-quotation') {
      setCurrentTab('sales');
      setQuickQuoteSignal((n) => n + 1);
    } else if (action === 'new-service') {
      setCurrentTab('operations');
      setQuickServiceSignal((n) => n + 1);
    } else {
      setCurrentTab('finance');
      setQuickExpenseSignal((n) => n + 1);
    }
  };

  const pendingOrdersCount = useMemo(
    () =>
      data.salesOrders.filter(
        (o) =>
          o.status !== 'COMPLETED' &&
          o.status !== 'CANCELLED' &&
          (!selectedBranchId || o.branchId === selectedBranchId)
      ).length,
    [data.salesOrders, selectedBranchId]
  );

  const activeServicesCount = useMemo(
    () =>
      data.serviceRequests.filter(
        (s) =>
          s.status !== 'COMPLETED' &&
          s.status !== 'CANCELLED' &&
          (!selectedBranchId || s.branchId === selectedBranchId)
      ).length,
    [data.serviceRequests, selectedBranchId]
  );

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#F2F4F4] dark:bg-[#0F1113] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-14 h-14 rounded-[16px] bg-white border border-[#E3E6E8] dark:border-[#2A2F35] p-1.5 flex items-center justify-center shadow-sm overflow-hidden">
            <img
              src="/assets/aistudio/taiho-logo-120x120_f074dc3c.jpg"
              alt="Taiho Trader"
              className="w-full h-full object-contain"
            />
          </div>
          <p className="text-xs font-semibold text-[#636B76] dark:text-[#8A929C]">
            Loading Taiho Trader BMS...
          </p>
        </div>
      </div>
    );
  }

  if (authStatus !== 'authenticated' || !currentUser) {
    return (
      <>
        <LoginPage onLoginSuccess={handleLoginSuccess} sessionNotice={sessionNotice} />
        <OfflineIndicator />
      </>
    );
  }

  const renderPage = () => {
    switch (currentTab) {
      case 'dashboard':
        return (
          <DashboardPage
            currentUser={currentUser}
            onNavigate={setCurrentTab}
            onQuickAction={handleQuickAction}
          />
        );
      case 'crm':
        if (!hasAnyPermission(currentUser, ['crm.view'])) return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        return <CrmPage currentUser={currentUser} />;
      case 'sales':
        if (!hasAnyPermission(currentUser, ['quotations.view', 'sales_orders.view', 'invoices.view', 'payments.view'])) {
          return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        }
        return (
          <SalesPage
            currentUser={currentUser}
            onOpenDocument={setPreviewDoc}
            quickCreateSignal={quickQuoteSignal}
          />
        );
      case 'products':
        if (!hasAnyPermission(currentUser, ['products.view'])) return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        return <ProductsPage currentUser={currentUser} />;
      case 'procurement':
        if (!hasAnyPermission(currentUser, ['purchases.view', 'suppliers.view'])) return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        return <ProcurementPage currentUser={currentUser} onOpenDocument={setPreviewDoc} />;
      case 'operations':
        if (!hasAnyPermission(currentUser, ['inventory.view', 'deliveries.view', 'services.view'])) {
          return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        }
        return (
          <OperationsPage
            currentUser={currentUser}
            onOpenDocument={setPreviewDoc}
            onNavigate={setCurrentTab}
            quickServiceSignal={quickServiceSignal}
          />
        );
      case 'finance':
        if (!hasAnyPermission(currentUser, ['expenses.view', 'reports.view'])) return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        return <FinancePage currentUser={currentUser} quickExpenseSignal={quickExpenseSignal} />;
      case 'settings':
        if (!hasAnyPermission(currentUser, ['settings.manage', 'users.manage', 'branches.manage'])) {
          return <DashboardPage currentUser={currentUser} onNavigate={setCurrentTab} onQuickAction={handleQuickAction} />;
        }
        return <SettingsPage currentUser={currentUser} />;
      default:
        return (
          <DashboardPage
            currentUser={currentUser}
            onNavigate={setCurrentTab}
            onQuickAction={handleQuickAction}
          />
        );
    }
  };

  return (
    <FloatingIslandShell
      currentTab={currentTab}
      onSelectTab={setCurrentTab}
      companyName={data.settings.companyName}
      companyLogoUrl={data.settings.companyLogoUrl}
      branches={data.branches}
      selectedBranchId={selectedBranchId}
      onSelectBranch={setSelectedBranchId}
      pendingCount={pendingOrdersCount}
      activeServicesCount={activeServicesCount}
      globalError={globalError}
      onDismissError={clearGlobalError}
      onRetrySync={() => bootstrap({ force: true })}
      onQuickAction={handleQuickAction}
      currentUser={currentUser}
      onSwitchDemoRole={handleSwitchDemoRole}
      onLogout={handleLogout}
    >
      <ErrorBoundary>{renderPage()}</ErrorBoundary>
      <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator />
    </FloatingIslandShell>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

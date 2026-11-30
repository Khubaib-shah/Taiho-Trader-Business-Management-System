import { create } from 'zustand';
import {
  AppSettings,
  BootstrapData,
  WorkspaceMode,
} from '../types/index.ts';
import { api } from '../services/api.ts';
import { DEFAULT_SETTINGS } from '../utils/taihoSeedData.ts';
import { ToastMessage } from '../components/common/Toast.tsx';

const EMPTY_DATA: BootstrapData = {
  branches: [],
  users: [],
  customers: [],
  leads: [],
  categories: [],
  brands: [],
  products: [],
  quotations: [],
  salesOrders: [],
  invoices: [],
  payments: [],
  suppliers: [],
  purchaseOrders: [],
  goodsReceipts: [],
  supplierPayments: [],
  inventory: [],
  inventoryMovements: [],
  deliveries: [],
  serviceRequests: [],
  warranties: [],
  expenses: [],
  auditLogs: [],
  settings: { ...DEFAULT_SETTINGS },
};

const COL_PREFS_KEY = 'taiho_table_column_prefs_v1';

function loadColumnPrefs(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(COL_PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

interface AppStoreState {
  workspace: WorkspaceMode;
  data: BootstrapData;
  selectedBranchId: number; // 0 = All Branches
  loading: boolean;
  initialized: boolean;
  dataVersion: number;
  globalError: string | null;
  toasts: ToastMessage[];
  columnPrefs: Record<string, string[]>;

  setWorkspace: (ws: WorkspaceMode) => void;
  setSelectedBranchId: (branchId: number) => void;
  addToast: (type: 'success' | 'error' | 'info', message: string) => void;
  dismissToast: (id: string) => void;
  clearGlobalError: () => void;
  setColumnPrefs: (tableId: string, cols: string[]) => void;
  invalidateDataCache: () => void;
  resetStore: () => void;
  bootstrap: (opts?: { force?: boolean }) => Promise<void>;
  refreshAfterMutation: (successMessage?: string) => Promise<void>;
  updateSettings: (payload: Partial<AppSettings>) => Promise<void>;
  resetDemoWorkspace: () => Promise<void>;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  workspace: 'real',
  data: { ...EMPTY_DATA },
  selectedBranchId: 0,
  loading: false,
  initialized: false,
  dataVersion: 0,
  globalError: null,
  toasts: [],
  columnPrefs: loadColumnPrefs(),

  setWorkspace: (workspace) => set({ workspace }),

  setSelectedBranchId: (selectedBranchId) => set({ selectedBranchId }),

  addToast: (type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts, { id, type, text: message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3600);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  clearGlobalError: () => set({ globalError: null }),

  setColumnPrefs: (tableId, cols) => {
    const next = { ...get().columnPrefs, [tableId]: cols };
    try {
      localStorage.setItem(COL_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ columnPrefs: next });
  },

  invalidateDataCache: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),

  resetStore: () =>
    set({
      data: { ...EMPTY_DATA },
      selectedBranchId: 0,
      loading: false,
      initialized: false,
      globalError: null,
    }),

  bootstrap: async (opts) => {
    if (get().loading && !opts?.force) return;
    set({ loading: true, globalError: null });
    try {
      const data = await api.bootstrap();
      set((s) => ({
        data,
        loading: false,
        initialized: true,
        dataVersion: s.dataVersion + 1,
      }));
    } catch (err: any) {
      set({
        loading: false,
        globalError: err?.message || 'Unable to synchronize data with server.',
      });
    }
  },

  refreshAfterMutation: async (successMessage) => {
    const data = await api.bootstrap();
    set((s) => ({
      data,
      initialized: true,
      dataVersion: s.dataVersion + 1,
    }));
    if (successMessage) {
      get().addToast('success', successMessage);
    }
  },

  updateSettings: async (payload) => {
    try {
      await api.admin.updateSettings(payload);
      await get().refreshAfterMutation('Settings saved successfully');
    } catch (err: any) {
      get().addToast('error', err?.message || 'Failed to save settings');
      throw err;
    }
  },

  resetDemoWorkspace: async () => {
    try {
      const data = await api.resetDemo();
      set((s) => ({
        data,
        selectedBranchId: 0,
        dataVersion: s.dataVersion + 1,
      }));
      get().addToast('success', 'Demo sandbox reset to fresh Taiho Trader dataset');
    } catch (err: any) {
      get().addToast('error', err?.message || 'Failed to reset demo data');
    }
  },
}));

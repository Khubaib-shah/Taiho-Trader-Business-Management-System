import {
  AppSettings,
  AuthUser,
  BootstrapData,
  Branch,
  Customer,
  Delivery,
  DocumentLineItem,
  Expense,
  GoodsReceipt,
  Invoice,
  Lead,
  Payment,
  Product,
  ProductBrand,
  ProductCategory,
  PurchaseOrder,
  Quotation,
  QuotationStatus,
  RoleKey,
  SalesOrder,
  SalesOrderStatus,
  ServiceRequest,
  ServiceStatus,
  ServiceVisit,
  Supplier,
  SupplierPayment,
  Warranty,
} from '../types/index.ts';
import { demoLocalStore } from '../utils/demoLocalStore.ts';
import { matchStaticDemoCredentials } from '../utils/taihoSeedData.ts';

// Store session bearer token in JS memory only (never in localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
let activeWorkspaceMode: 'real' | 'demo' = 'real';
let unauthorizedHandler: ((reason?: 'expired' | 'unauthorized') => void) | null = null;

export function setUnauthorizedHandler(
  handler: ((reason?: 'expired' | 'unauthorized') => void) | null
): void {
  unauthorizedHandler = handler;
}

export function setMemoryAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

function handleExpiredLocalSession(): never {
  activeWorkspaceMode = 'real';
  demoLocalStore.clearSession();
  unauthorizedHandler?.('expired');
  throw new Error('Your 1-hour session has expired. Please sign in again.');
}

async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  // Guard: if a local demo session just expired before a request, force clean logout instead of hitting backend
  if (activeWorkspaceMode === 'demo' && !url.startsWith('/api/auth/')) {
    handleExpiredLocalSession();
  }
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'TaihoTraderBMS');
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers,
  });
  if (
    res.status === 401 &&
    !url.startsWith('/api/auth/')
  ) {
    memoryAuthToken = null;
    unauthorizedHandler?.('unauthorized');
  }
  return res;
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = String(body.error);
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json();
}

function runLocal<T>(fn: () => T): Promise<T> {
  return Promise.resolve().then(fn);
}

const isDemo = () => demoLocalStore.isSessionActive();

export const api = {
  auth: {
    setupStatus: async (): Promise<{ dbConfigured: boolean; needsAdminSetup: boolean }> => {
      try {
        const res = await apiFetch('/api/auth/setup-status');
        return await parseJson(res);
      } catch {
        return { dbConfigured: false, needsAdminSetup: false };
      }
    },
    claimAdmin: async (payload: { name: string; email: string; password: string }) => {
      activeWorkspaceMode = 'real';
      demoLocalStore.clearSession();
      const res = await apiFetch('/api/auth/claim-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJson<{ user: AuthUser; token: string }>(res);
      setMemoryAuthToken(data.token || null);
      return data;
    },
    me: (): Promise<{ authenticated: boolean; user: AuthUser | null; expired?: boolean }> => {
      const localCheck = demoLocalStore.getSessionUser();
      if (localCheck.authenticated && localCheck.user) {
        activeWorkspaceMode = 'demo';
        return Promise.resolve(localCheck);
      }
      activeWorkspaceMode = 'real';
      if (localCheck.expired) {
        return Promise.resolve(localCheck);
      }
      return apiFetch('/api/auth/me')
        .then((r) => parseJson<{ authenticated: boolean; user: AuthUser | null; expired?: boolean }>(r))
        .catch(() => ({ authenticated: false, user: null, expired: false }));
    },
    login: async (credentials: { email: string; password: string }) => {
      if (matchStaticDemoCredentials(credentials.email, credentials.password)) {
        setMemoryAuthToken(null);
        activeWorkspaceMode = 'demo';
        return runLocal(() => demoLocalStore.activateSession({ resetToFresh: true }));
      }
      activeWorkspaceMode = 'real';
      demoLocalStore.clearSession();
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      const data = await parseJson<{ user: AuthUser; token: string }>(res);
      setMemoryAuthToken(data.token || null);
      return data;
    },
    demoLogin: async () => {
      setMemoryAuthToken(null);
      activeWorkspaceMode = 'demo';
      return runLocal(() => demoLocalStore.activateSession({ resetToFresh: true }));
    },
    switchDemoRole: async (userId: number) => {
      if (!isDemo()) {
        handleExpiredLocalSession();
      }
      return runLocal(() => demoLocalStore.switchDemoRole(userId));
    },
    logout: async () => {
      if (activeWorkspaceMode === 'demo' || demoLocalStore.isSessionActive()) {
        activeWorkspaceMode = 'real';
        demoLocalStore.clearSession();
        setMemoryAuthToken(null);
        return;
      }
      try {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      } finally {
        activeWorkspaceMode = 'real';
        demoLocalStore.clearSession();
        setMemoryAuthToken(null);
      }
    },
  },

  bootstrap: (): Promise<BootstrapData> => {
    if (isDemo()) return runLocal(() => demoLocalStore.getBootstrap());
    return apiFetch('/api/bootstrap').then((r) => parseJson<BootstrapData>(r));
  },

  resetDemo: (): Promise<BootstrapData> => {
    if (!isDemo()) {
      return Promise.resolve().then(() => handleExpiredLocalSession());
    }
    return runLocal(() => demoLocalStore.resetDemo());
  },

  // CRM
  customers: {
    create: (payload: Partial<Customer>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createCustomer(payload))
        : apiFetch('/api/customers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Customer>(r)),
    update: (id: number, payload: Partial<Customer>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateCustomer(id, payload))
        : apiFetch(`/api/customers/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Customer>(r)),
    delete: (id: number) =>
      isDemo()
        ? runLocal(() => demoLocalStore.deleteCustomer(id))
        : apiFetch(`/api/customers/${id}`, { method: 'DELETE' }).then((r) => parseJson<void>(r)),
  },

  leads: {
    create: (payload: Partial<Lead>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createLead(payload))
        : apiFetch('/api/leads', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Lead>(r)),
    update: (id: number, payload: Partial<Lead>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateLead(id, payload))
        : apiFetch(`/api/leads/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Lead>(r)),
    convert: (id: number) =>
      isDemo()
        ? runLocal(() => demoLocalStore.convertLeadToCustomer(id))
        : apiFetch(`/api/leads/${id}/convert`, { method: 'POST' }).then((r) =>
            parseJson<{ lead: Lead; customer: Customer; createdNew: boolean }>(r)
          ),
  },

  // Products
  products: {
    create: (payload: Partial<Product>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createProduct(payload))
        : apiFetch('/api/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Product>(r)),
    update: (id: number, payload: Partial<Product>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateProduct(id, payload))
        : apiFetch(`/api/products/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Product>(r)),
    createCategory: (payload: Partial<ProductCategory>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createCategory(payload))
        : apiFetch('/api/product-categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<ProductCategory>(r)),
    createBrand: (payload: Partial<ProductBrand>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createBrand(payload))
        : apiFetch('/api/product-brands', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<ProductBrand>(r)),
  },

  // Quotations
  quotations: {
    create: (payload: {
      branchId: number;
      customerId: number;
      leadId?: number | null;
      quotationDate?: string;
      validUntil: string;
      items: DocumentLineItem[];
      discountAmount?: number;
      taxName?: string;
      taxRate?: number;
      transportCharges?: number;
      installationCharges?: number;
      serviceCharges?: number;
      deliveryTimeline?: string;
      paymentTerms?: string;
      termsAndConditions?: string;
      notes?: string;
      status?: QuotationStatus;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createQuotation(payload))
        : apiFetch('/api/quotations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Quotation>(r)),
    revise: (
      id: number,
      payload: {
        revisionNote: string;
        items: DocumentLineItem[];
        discountAmount?: number;
        taxName?: string;
        taxRate?: number;
        transportCharges?: number;
        installationCharges?: number;
        serviceCharges?: number;
        deliveryTimeline?: string;
        paymentTerms?: string;
        validUntil?: string;
        termsAndConditions?: string;
      }
    ) =>
      isDemo()
        ? runLocal(() => demoLocalStore.reviseQuotation(id, payload))
        : apiFetch(`/api/quotations/${id}/revisions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Quotation>(r)),
    updateStatus: (id: number, status: QuotationStatus) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateQuotationStatus(id, status))
        : apiFetch(`/api/quotations/${id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          }).then((r) => parseJson<Quotation>(r)),
    convertToOrder: (id: number, expectedDeliveryDate?: string) =>
      isDemo()
        ? runLocal(() => demoLocalStore.convertQuotationToOrder(id, expectedDeliveryDate))
        : apiFetch(`/api/quotations/${id}/convert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ expectedDeliveryDate }),
          }).then((r) => parseJson<SalesOrder>(r)),
  },

  // Sales Orders
  salesOrders: {
    updateStatus: (id: number, status: SalesOrderStatus) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateSalesOrderStatus(id, status))
        : apiFetch(`/api/sales-orders/${id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          }).then((r) => parseJson<SalesOrder>(r)),
  },

  // Invoices & Payments
  invoices: {
    create: (payload: {
      branchId: number;
      customerId: number;
      salesOrderId?: number | null;
      invoiceDate?: string;
      dueDate: string;
      items: DocumentLineItem[];
      discountAmount?: number;
      taxName?: string;
      taxRate?: number;
      transportCharges?: number;
      installationCharges?: number;
      serviceCharges?: number;
      paymentTerms?: string;
      notes?: string;
      issueImmediately?: boolean;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createInvoice(payload))
        : apiFetch('/api/invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Invoice>(r)),
    issue: (id: number) =>
      isDemo()
        ? runLocal(() => demoLocalStore.issueDraftInvoice(id))
        : apiFetch(`/api/invoices/${id}/issue`, { method: 'POST' }).then((r) =>
            parseJson<Invoice>(r)
          ),
    addAdjustment: (
      id: number,
      payload: { type: 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'CORRECTION'; amount: number; reason: string }
    ) =>
      isDemo()
        ? runLocal(() => demoLocalStore.addInvoiceAdjustment(id, payload))
        : apiFetch(`/api/invoices/${id}/adjustments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Invoice>(r)),
  },

  payments: {
    record: (payload: {
      invoiceId: number;
      amount: number;
      paymentDate?: string;
      paymentMethod: string;
      transactionRef?: string;
      notes?: string;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.recordPayment(payload))
        : apiFetch('/api/payments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<{ payment: Payment; invoice: Invoice }>(r)),
  },

  // Procurement
  suppliers: {
    create: (payload: Partial<Supplier>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createSupplier(payload))
        : apiFetch('/api/suppliers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Supplier>(r)),
    recordPayment: (payload: {
      supplierId: number;
      purchaseOrderId?: number | null;
      branchId: number;
      amount: number;
      paymentDate?: string;
      paymentMethod: string;
      transactionRef?: string;
      notes?: string;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.recordSupplierPayment(payload))
        : apiFetch('/api/supplier-payments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<SupplierPayment>(r)),
  },

  purchaseOrders: {
    create: (payload: {
      branchId: number;
      supplierId: number;
      relatedSalesOrderId?: number | null;
      purchaseDate?: string;
      expectedDeliveryDate?: string;
      paymentTerms?: string;
      items: Array<{
        productId: number | null;
        sku?: string;
        description: string;
        unit: string;
        quantity: number;
        unitCost: number;
      }>;
      taxAmount?: number;
      freightCharges?: number;
      notes?: string;
      status?: PurchaseOrder['status'];
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createPurchaseOrder(payload))
        : apiFetch('/api/purchase-orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<PurchaseOrder>(r)),
    updateStatus: (id: number, status: PurchaseOrder['status']) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updatePurchaseOrderStatus(id, status))
        : apiFetch(`/api/purchase-orders/${id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          }).then((r) => parseJson<PurchaseOrder>(r)),
    receiveGoods: (payload: {
      purchaseOrderId: number;
      receiptDate?: string;
      items: Array<{
        productId: number | null;
        description: string;
        receivedQuantity: number;
        serialNumbers?: string[];
      }>;
      notes?: string;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.recordGoodsReceipt(payload))
        : apiFetch('/api/goods-receipts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<{ receipt: GoodsReceipt; po: PurchaseOrder }>(r)),
  },

  // Operations: Inventory, Deliveries, Services, Warranties
  inventory: {
    recordAction: (payload: {
      productId: number;
      branchId: number;
      targetBranchId?: number;
      action:
        | 'STOCK_IN'
        | 'STOCK_OUT'
        | 'ADJUSTMENT'
        | 'TRANSFER'
        | 'RESERVATION'
        | 'RELEASE_RESERVATION';
      quantity: number;
      serialNumbers?: string[];
      notes?: string;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.recordInventoryAction(payload))
        : apiFetch('/api/inventory/movements', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<void>(r)),
  },

  deliveries: {
    create: (payload: {
      salesOrderId: number;
      dispatchDate?: string;
      vehicleInfo?: string;
      transportDetails?: string;
      deliveryCharges?: number;
      deliveryAddress?: string;
      items: Array<{
        productId: number | null;
        description: string;
        deliveredQuantity: number;
        serialNumbers?: string[];
      }>;
      installationProgress?: Delivery['installationProgress'];
      notes?: string;
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createDelivery(payload))
        : apiFetch('/api/deliveries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Delivery>(r)),
    update: (
      id: number,
      payload: Partial<
        Pick<Delivery, 'status' | 'installationProgress' | 'customerConfirmed' | 'notes'>
      >
    ) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateDelivery(id, payload))
        : apiFetch(`/api/deliveries/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Delivery>(r)),
  },

  services: {
    create: (payload: Partial<ServiceRequest>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createServiceRequest(payload))
        : apiFetch('/api/service-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<ServiceRequest>(r)),
    updateStatus: (id: number, status: ServiceStatus) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateServiceStatus(id, status))
        : apiFetch(`/api/service-requests/${id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status }),
          }).then((r) => parseJson<ServiceRequest>(r)),
    addVisit: (
      id: number,
      payload: Omit<ServiceVisit, 'id' | 'serviceRequestId' | 'createdAt'>
    ) =>
      isDemo()
        ? runLocal(() => demoLocalStore.addServiceVisit(id, payload))
        : apiFetch(`/api/service-requests/${id}/visits`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<ServiceVisit>(r)),
    createWarranty: (payload: Partial<Warranty>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createWarranty(payload))
        : apiFetch('/api/warranties', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Warranty>(r)),
  },

  // Finance
  expenses: {
    create: (payload: Partial<Expense>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createExpense(payload))
        : apiFetch('/api/expenses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Expense>(r)),
    delete: (id: number) =>
      isDemo()
        ? runLocal(() => demoLocalStore.deleteExpense(id))
        : apiFetch(`/api/expenses/${id}`, { method: 'DELETE' }).then((r) => parseJson<void>(r)),
  },

  // Admin & Settings
  admin: {
    updateBranch: (id: number, payload: Partial<Branch>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateBranch(id, payload))
        : apiFetch(`/api/branches/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<Branch>(r)),
    createUser: (payload: {
      name: string;
      email: string;
      password?: string;
      roles: RoleKey[];
      allowedBranchIds: number[];
    }) =>
      isDemo()
        ? runLocal(() => demoLocalStore.createUser(payload))
        : apiFetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<AuthUser>(r)),
    updateUser: (
      id: number,
      payload: Partial<Pick<AuthUser, 'name' | 'roles' | 'allowedBranchIds' | 'isActive'>>
    ) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateUser(id, payload))
        : apiFetch(`/api/users/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<AuthUser>(r)),
    updateSettings: (payload: Partial<AppSettings>) =>
      isDemo()
        ? runLocal(() => demoLocalStore.updateSettings(payload))
        : apiFetch('/api/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).then((r) => parseJson<AppSettings>(r)),
  },
};

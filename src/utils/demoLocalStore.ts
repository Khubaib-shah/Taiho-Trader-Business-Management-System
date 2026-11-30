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
  InventoryMovement,
  Invoice,
  InvoiceAdjustment,
  Lead,
  Payment,
  PermissionKey,
  Product,
  ProductBrand,
  ProductCategory,
  PurchaseOrder,
  Quotation,
  QuotationStatus,
  QuotationVersion,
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
import { buildDemoBootstrapData } from './taihoSeedData.ts';
import {
  calculateDocumentTotals,
  calculateLineTotal,
  canTransitionPurchaseOrder,
  canTransitionQuotation,
  canTransitionSalesOrder,
  canTransitionService,
  generateSequentialDocNumber,
  getLocalPakistanDate,
  hydrateInvoicePaymentBalances,
  roundMoney,
} from './taihoMath.ts';
import { canAccessBranch, hasPermission } from './rbac.ts';

export const DEMO_SESSION_KEY = 'taiho_demo_session_v1';
export const DEMO_DATA_KEY = 'taiho_demo_data_v1';
export const DEMO_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface StoredDemoSession {
  user: AuthUser;
  startedAt: number;
  expiresAt: number;
}

export interface StoredDemoData {
  data: BootstrapData;
  savedAt: number;
  expiresAt: number;
}

export function isStorageEntryExpired(expiresAt: unknown, nowMs: number = Date.now()): boolean {
  return typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || nowMs >= expiresAt;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memoryFallback = new Map<string, string>();
const fallbackStorage: StorageLike = {
  getItem: (k) => memoryFallback.get(k) ?? null,
  setItem: (k, v) => {
    memoryFallback.set(k, v);
  },
  removeItem: (k) => {
    memoryFallback.delete(k);
  },
};

function getStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore
  }
  return fallbackStorage;
}

function nextId(items: Array<{ id: number }>): number {
  return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

class TaihoDemoLocalStore {
  private cache: BootstrapData | null = null;
  private activeUserCache: AuthUser | null = null;
  private sessionExpiresAt: number | null = null;

  private purgeStorage(): void {
    this.cache = null;
    this.activeUserCache = null;
    this.sessionExpiresAt = null;
    const storage = getStorage();
    storage.removeItem(DEMO_SESSION_KEY);
    storage.removeItem(DEMO_DATA_KEY);
  }

  private readValidSession(nowMs: number = Date.now()): StoredDemoSession | null {
    const storage = getStorage();
    const raw = storage.getItem(DEMO_SESSION_KEY);
    if (!raw) {
      // Also clean up any orphaned or expired data key if session does not exist
      if (storage.getItem(DEMO_DATA_KEY)) {
        this.purgeStorage();
      } else {
        this.cache = null;
        this.activeUserCache = null;
        this.sessionExpiresAt = null;
      }
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<StoredDemoSession>;
      if (!parsed || !parsed.user || isStorageEntryExpired(parsed.expiresAt, nowMs)) {
        this.purgeStorage();
        return null;
      }
      const valid: StoredDemoSession = {
        user: parsed.user,
        startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : nowMs,
        expiresAt: parsed.expiresAt as number,
      };
      this.activeUserCache = valid.user;
      this.sessionExpiresAt = valid.expiresAt;
      return valid;
    } catch {
      this.purgeStorage();
      return null;
    }
  }

  isSessionActive(nowMs: number = Date.now()): boolean {
    return Boolean(this.readValidSession(nowMs));
  }

  getSessionExpiry(nowMs: number = Date.now()): number | null {
    return this.readValidSession(nowMs)?.expiresAt ?? null;
  }

  getSessionRemainingMs(nowMs: number = Date.now()): number {
    const session = this.readValidSession(nowMs);
    if (!session) return 0;
    return Math.max(0, session.expiresAt - nowMs);
  }

  enforceExpiry(nowMs: number = Date.now()): boolean {
    const storage = getStorage();
    const hadSessionOrData = Boolean(
      storage.getItem(DEMO_SESSION_KEY) || storage.getItem(DEMO_DATA_KEY)
    );
    const valid = this.readValidSession(nowMs);
    return hadSessionOrData && !valid;
  }

  getSessionUser(nowMs: number = Date.now()): {
    authenticated: boolean;
    user: AuthUser | null;
    expired?: boolean;
  } {
    const hadRawSession = Boolean(getStorage().getItem(DEMO_SESSION_KEY));
    const session = this.readValidSession(nowMs);
    if (!session) {
      return { authenticated: false, user: null, expired: hadRawSession };
    }
    return { authenticated: true, user: session.user, expired: false };
  }

  activateSession(opts?: {
    resetToFresh?: boolean;
    userId?: number;
    nowMs?: number;
  }): { user: AuthUser; token: string; expiresAt: number } {
    const now = opts?.nowMs ?? Date.now();
    const expiresAt = now + DEMO_SESSION_TTL_MS;

    // Clear stale/expired storage before initializing the new 1-hour session
    if (opts?.resetToFresh) {
      this.purgeStorage();
    } else {
      this.enforceExpiry(now);
    }

    this.sessionExpiresAt = expiresAt;

    if (opts?.resetToFresh || !this.readValidData(now)) {
      const fresh = buildDemoBootstrapData();
      this.save(fresh, now);
    }

    const data = this.load(now);
    const user =
      (opts?.userId ? data.users.find((u) => u.id === opts.userId) : data.users[0]) || data.users[0];
    const sessionUser: AuthUser = { ...user, workspace: 'demo' };
    this.activeUserCache = sessionUser;

    const sessionEnvelope: StoredDemoSession = {
      user: sessionUser,
      startedAt: now,
      expiresAt,
    };
    getStorage().setItem(DEMO_SESSION_KEY, JSON.stringify(sessionEnvelope));
    return { user: sessionUser, token: 'demo-local-token', expiresAt };
  }

  switchDemoRole(userId: number, nowMs: number = Date.now()): AuthUser {
    const session = this.readValidSession(nowMs);
    if (!session) {
      throw new Error('Your 1-hour session has expired. Please sign in again.');
    }
    const data = this.load(nowMs);
    const found = data.users.find((u) => u.id === userId);
    if (!found) throw new Error('User not found');
    const sessionUser: AuthUser = { ...found, workspace: 'demo' };
    this.activeUserCache = sessionUser;

    // Preserve the original 1-hour session expiry deadline
    const updatedSession: StoredDemoSession = {
      user: sessionUser,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
    };
    getStorage().setItem(DEMO_SESSION_KEY, JSON.stringify(updatedSession));
    return sessionUser;
  }

  clearSession(): void {
    this.purgeStorage();
  }

  resetDemo(nowMs: number = Date.now()): BootstrapData {
    const session = this.readValidSession(nowMs);
    if (session) {
      this.sessionExpiresAt = session.expiresAt;
    }
    const fresh = buildDemoBootstrapData();
    this.save(fresh, nowMs);
    return this.getBootstrap();
  }

  private getCurrentActor(): AuthUser {
    const session = this.readValidSession();
    if (session) return session.user;
    if (this.activeUserCache) return this.activeUserCache;
    return this.load().users[0];
  }

  private assertPerm(perm: PermissionKey): AuthUser {
    const actor = this.getCurrentActor();
    if (!hasPermission(actor, perm)) {
      throw new Error(`Permission denied: missing ${perm}`);
    }
    return actor;
  }

  private assertBranch(branchId: number | null | undefined, actor: AuthUser): void {
    if (branchId && !canAccessBranch(actor, branchId)) {
      throw new Error('Access denied for the selected branch');
    }
  }

  private readValidData(nowMs: number = Date.now()): BootstrapData | null {
    const storage = getStorage();
    const raw = storage.getItem(DEMO_DATA_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredDemoData>;
      if (!parsed || !parsed.data || isStorageEntryExpired(parsed.expiresAt, nowMs)) {
        storage.removeItem(DEMO_DATA_KEY);
        this.cache = null;
        return null;
      }
      this.cache = parsed.data;
      return parsed.data;
    } catch {
      storage.removeItem(DEMO_DATA_KEY);
      this.cache = null;
      return null;
    }
  }

  private load(nowMs: number = Date.now()): BootstrapData {
    if (
      this.cache &&
      this.sessionExpiresAt !== null &&
      !isStorageEntryExpired(this.sessionExpiresAt, nowMs)
    ) {
      return this.cache;
    }
    const valid = this.readValidData(nowMs);
    if (valid) return valid;

    const fresh = buildDemoBootstrapData();
    this.save(fresh, nowMs);
    return fresh;
  }

  private save(data: BootstrapData, nowMs: number = Date.now()): void {
    const expiresAt =
      this.sessionExpiresAt !== null && !isStorageEntryExpired(this.sessionExpiresAt, nowMs)
        ? this.sessionExpiresAt
        : nowMs + DEMO_SESSION_TTL_MS;
    this.sessionExpiresAt = expiresAt;
    this.cache = data;
    const envelope: StoredDemoData = {
      data,
      savedAt: nowMs,
      expiresAt,
    };
    getStorage().setItem(DEMO_DATA_KEY, JSON.stringify(envelope));
  }

  private appendAudit(
    data: BootstrapData,
    actor: AuthUser,
    action: string,
    entityType: string,
    entityId: string | number,
    summary: string
  ): void {
    data.auditLogs.unshift({
      id: nextId(data.auditLogs),
      userId: actor.id,
      userName: actor.name || actor.email,
      action,
      entityType,
      entityId: String(entityId),
      summary,
      createdAt: new Date().toISOString(),
    });
    if (data.auditLogs.length > 250) {
      data.auditLogs = data.auditLogs.slice(0, 250);
    }
  }

  private hydrateAll(data: BootstrapData): BootstrapData {
    const branchMap = new Map(data.branches.map((b) => [b.id, b.name]));
    const customerMap = new Map(data.customers.map((c) => [c.id, c.name]));
    const supplierMap = new Map(data.suppliers.map((s) => [s.id, s.name]));
    const userMap = new Map(data.users.map((u) => [u.id, u.name || u.email]));
    const productMap = new Map(data.products.map((p) => [p.id, p]));
    const orderMap = new Map(data.salesOrders.map((o) => [o.id, o.orderNumber]));

    const invoices = data.invoices.map((inv) => ({
      ...hydrateInvoicePaymentBalances(inv, data.payments),
      branchName: branchMap.get(inv.branchId) || inv.branchName,
      customerName: customerMap.get(inv.customerId) || inv.customerName,
      salesOrderNumber: inv.salesOrderId ? orderMap.get(inv.salesOrderId) : undefined,
    }));

    const customers = data.customers.map((c) => {
      const custInvoices = invoices.filter(
        (i) => i.customerId === c.id && i.status !== 'CANCELLED' && i.status !== 'DRAFT'
      );
      const custPayments = data.payments.filter((p) => p.customerId === c.id && !p.isVoided);
      const custOrders = data.salesOrders.filter((o) => o.customerId === c.id && o.status !== 'CANCELLED');
      const custQuotes = data.quotations.filter((q) => q.customerId === c.id);
      const totalInvoiced = roundMoney(custInvoices.reduce((s, i) => s + i.grandTotal, 0));
      const totalPaid = roundMoney(custPayments.reduce((s, p) => s + p.amount, 0));
      return {
        ...c,
        assignedUserName: c.assignedUserId ? userMap.get(c.assignedUserId) : undefined,
        totalSales: roundMoney(custOrders.reduce((s, o) => s + o.grandTotal, 0)),
        totalInvoiced,
        totalPaid,
        outstandingBalance: roundMoney(custInvoices.reduce((s, i) => s + i.remainingAmount, 0)),
        quotationsCount: custQuotes.length,
        ordersCount: custOrders.length,
      };
    });

    const suppliers = data.suppliers.map((sup) => {
      const supPOs = data.purchaseOrders.filter(
        (po) => po.supplierId === sup.id && po.status !== 'CANCELLED' && po.status !== 'DRAFT'
      );
      const supPays = data.supplierPayments.filter((sp) => sp.supplierId === sup.id);
      const totalPurchases = roundMoney(supPOs.reduce((s, po) => s + po.grandTotal, 0));
      const totalPaid = roundMoney(supPays.reduce((s, sp) => s + sp.amount, 0));
      return {
        ...sup,
        totalPurchases,
        totalPaid,
        outstandingBalance: roundMoney(Math.max(0, sup.openingBalance + totalPurchases - totalPaid)),
      };
    });

    const inventory = data.inventory.map((rec) => {
      const p = productMap.get(rec.productId);
      return {
        ...rec,
        productName: p?.name || rec.productName,
        productSku: p?.sku || rec.productSku,
        branchName: branchMap.get(rec.branchId) || rec.branchName,
        availableQuantity: Math.max(0, rec.quantityOnHand - rec.reservedQuantity),
        lowStockLevel: p?.lowStockLevel ?? rec.lowStockLevel,
      };
    });

    return {
      ...data,
      customers,
      suppliers,
      invoices,
      inventory,
      leads: data.leads.map((l) => ({
        ...l,
        branchName: branchMap.get(l.branchId) || l.branchName,
        assignedUserName: l.assignedUserId ? userMap.get(l.assignedUserId) : undefined,
      })),
      quotations: data.quotations.map((q) => ({
        ...q,
        branchName: branchMap.get(q.branchId) || q.branchName,
        customerName: customerMap.get(q.customerId) || q.customerName,
        assignedUserName: q.assignedUserId ? userMap.get(q.assignedUserId) : undefined,
      })),
      salesOrders: data.salesOrders.map((o) => ({
        ...o,
        branchName: branchMap.get(o.branchId) || o.branchName,
        customerName: customerMap.get(o.customerId) || o.customerName,
        assignedUserName: o.assignedUserId ? userMap.get(o.assignedUserId) : undefined,
      })),
      payments: data.payments.map((p) => ({
        ...p,
        branchName: branchMap.get(p.branchId) || p.branchName,
        customerName: customerMap.get(p.customerId) || p.customerName,
      })),
      purchaseOrders: data.purchaseOrders.map((po) => ({
        ...po,
        branchName: branchMap.get(po.branchId) || po.branchName,
        supplierName: supplierMap.get(po.supplierId) || po.supplierName,
        relatedSalesOrderNumber: po.relatedSalesOrderId
          ? orderMap.get(po.relatedSalesOrderId)
          : undefined,
      })),
      goodsReceipts: data.goodsReceipts.map((gr) => ({
        ...gr,
        branchName: branchMap.get(gr.branchId) || gr.branchName,
        supplierName: supplierMap.get(gr.supplierId) || gr.supplierName,
      })),
      supplierPayments: data.supplierPayments.map((sp) => ({
        ...sp,
        branchName: branchMap.get(sp.branchId) || sp.branchName,
        supplierName: supplierMap.get(sp.supplierId) || sp.supplierName,
      })),
      deliveries: data.deliveries.map((d) => ({
        ...d,
        branchName: branchMap.get(d.branchId) || d.branchName,
        customerName: customerMap.get(d.customerId) || d.customerName,
        salesOrderNumber: orderMap.get(d.salesOrderId) || d.salesOrderNumber,
      })),
      serviceRequests: data.serviceRequests.map((sr) => ({
        ...sr,
        branchName: branchMap.get(sr.branchId) || sr.branchName,
        customerName: customerMap.get(sr.customerId) || sr.customerName,
      })),
      warranties: data.warranties.map((w) => ({
        ...w,
        customerName: customerMap.get(w.customerId) || w.customerName,
        salesOrderNumber: w.salesOrderId ? orderMap.get(w.salesOrderId) : undefined,
      })),
      expenses: data.expenses.map((e) => ({
        ...e,
        branchName: branchMap.get(e.branchId) || e.branchName,
        relatedSalesOrderNumber: e.relatedSalesOrderId
          ? orderMap.get(e.relatedSalesOrderId)
          : undefined,
      })),
    };
  }

  getBootstrap(): BootstrapData {
    const actor = this.getCurrentActor();
    const hydrated = this.hydrateAll(this.load());
    // Enforce branch scoping on operational records for restricted users
    const branchFilter = <T extends { branchId: number }>(list: T[]) =>
      list.filter((item) => canAccessBranch(actor, item.branchId));

    return {
      ...hydrated,
      leads: branchFilter(hydrated.leads),
      quotations: branchFilter(hydrated.quotations),
      salesOrders: branchFilter(hydrated.salesOrders),
      invoices: branchFilter(hydrated.invoices),
      payments: branchFilter(hydrated.payments),
      purchaseOrders: branchFilter(hydrated.purchaseOrders),
      goodsReceipts: branchFilter(hydrated.goodsReceipts),
      supplierPayments: branchFilter(hydrated.supplierPayments),
      inventory: branchFilter(hydrated.inventory),
      inventoryMovements: branchFilter(hydrated.inventoryMovements),
      deliveries: branchFilter(hydrated.deliveries),
      serviceRequests: branchFilter(hydrated.serviceRequests),
      expenses: branchFilter(hydrated.expenses),
    };
  }

  // --- CRM: Customers & Leads ---
  createCustomer(payload: Partial<Customer>): Customer {
    const actor = this.assertPerm('crm.manage');
    const data = this.load();
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Customer name is required');
    const now = new Date().toISOString();
    const customer: Customer = {
      id: nextId(data.customers),
      customerType: payload.customerType === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'COMPANY',
      name,
      contactPerson: String(payload.contactPerson || '').trim(),
      phone: String(payload.phone || '').trim(),
      whatsapp: String(payload.whatsapp || '').trim(),
      email: String(payload.email || '').trim(),
      ntn: String(payload.ntn || '').trim(),
      strn: String(payload.strn || '').trim(),
      billingAddress: String(payload.billingAddress || '').trim(),
      deliveryAddress: String(payload.deliveryAddress || '').trim(),
      city: String(payload.city || '').trim(),
      category: String(payload.category || 'General').trim(),
      assignedUserId: payload.assignedUserId ?? actor.id,
      notes: String(payload.notes || '').trim(),
      attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
      createdAt: now,
      updatedAt: now,
    };
    data.customers.unshift(customer);
    this.appendAudit(data, actor, 'CUSTOMER_CREATED', 'CUSTOMER', customer.id, `Created customer ${name}`);
    this.save(data);
    return customer;
  }

  updateCustomer(id: number, payload: Partial<Customer>): Customer {
    const actor = this.assertPerm('crm.manage');
    const data = this.load();
    const idx = data.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found');
    const updated: Customer = {
      ...data.customers[idx],
      ...payload,
      id,
      updatedAt: new Date().toISOString(),
    };
    data.customers[idx] = updated;
    this.save(data);
    return updated;
  }

  deleteCustomer(id: number): void {
    const actor = this.assertPerm('crm.manage');
    const data = this.load();
    const hasLinked =
      data.quotations.some((q) => q.customerId === id) ||
      data.salesOrders.some((o) => o.customerId === id) ||
      data.invoices.some((i) => i.customerId === id);
    if (hasLinked) {
      throw new Error('Cannot delete customer with existing quotations, orders, or invoices');
    }
    data.customers = data.customers.filter((c) => c.id !== id);
    this.appendAudit(data, actor, 'CUSTOMER_DELETED', 'CUSTOMER', id, `Deleted customer #${id}`);
    this.save(data);
  }

  createLead(payload: Partial<Lead>): Lead {
    const actor = this.assertPerm('crm.manage');
    const branchId = Number(payload.branchId || 1);
    this.assertBranch(branchId, actor);
    const data = this.load();
    const title = String(payload.title || '').trim();
    if (!title) throw new Error('Lead title is required');
    const now = new Date().toISOString();
    const lead: Lead = {
      id: nextId(data.leads),
      branchId,
      title,
      companyName: String(payload.companyName || '').trim(),
      contactPerson: String(payload.contactPerson || '').trim(),
      phone: String(payload.phone || '').trim(),
      whatsapp: String(payload.whatsapp || '').trim(),
      email: String(payload.email || '').trim(),
      city: String(payload.city || '').trim(),
      source: String(payload.source || 'Direct').trim(),
      requirementDetails: String(payload.requirementDetails || '').trim(),
      assignedUserId: payload.assignedUserId ?? actor.id,
      followUpDate: payload.followUpDate || getLocalPakistanDate(),
      status: payload.status || 'NEW',
      notes: String(payload.notes || '').trim(),
      convertedCustomerId: null,
      createdAt: now,
      updatedAt: now,
    };
    data.leads.unshift(lead);
    this.save(data);
    return lead;
  }

  updateLead(id: number, payload: Partial<Lead>): Lead {
    const actor = this.assertPerm('crm.manage');
    const data = this.load();
    const idx = data.leads.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('Lead not found');
    this.assertBranch(data.leads[idx].branchId, actor);
    data.leads[idx] = {
      ...data.leads[idx],
      ...payload,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.save(data);
    return data.leads[idx];
  }

  convertLeadToCustomer(leadId: number): { lead: Lead; customer: Customer; createdNew: boolean } {
    const actor = this.assertPerm('crm.manage');
    const data = this.load();
    const lead = data.leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('Lead not found');
    this.assertBranch(lead.branchId, actor);

    // Prevent duplicate customer creation
    if (lead.convertedCustomerId) {
      const existing = data.customers.find((c) => c.id === lead.convertedCustomerId);
      if (existing) {
        return { lead, customer: existing, createdNew: false };
      }
    }

    const matchName = (lead.companyName || lead.contactPerson || lead.title).trim().toLowerCase();
    const existingMatch = data.customers.find(
      (c) =>
        c.name.trim().toLowerCase() === matchName ||
        (lead.phone && c.phone && c.phone.replace(/\D/g, '') === lead.phone.replace(/\D/g, '')) ||
        (lead.email && c.email && c.email.trim().toLowerCase() === lead.email.trim().toLowerCase())
    );

    let customer: Customer;
    let createdNew = false;
    if (existingMatch) {
      customer = existingMatch;
    } else {
      const now = new Date().toISOString();
      customer = {
        id: nextId(data.customers),
        customerType: lead.companyName ? 'COMPANY' : 'INDIVIDUAL',
        name: (lead.companyName || lead.contactPerson || lead.title).trim(),
        contactPerson: lead.contactPerson,
        phone: lead.phone,
        whatsapp: lead.whatsapp || lead.phone,
        email: lead.email,
        ntn: '',
        strn: '',
        billingAddress: lead.city,
        deliveryAddress: lead.city,
        city: lead.city,
        category: 'Lead Converted',
        assignedUserId: lead.assignedUserId ?? actor.id,
        notes: lead.requirementDetails,
        attachments: [],
        createdAt: now,
        updatedAt: now,
      };
      data.customers.unshift(customer);
      createdNew = true;
    }

    lead.convertedCustomerId = customer.id;
    lead.status = 'WON';
    lead.updatedAt = new Date().toISOString();
    this.appendAudit(
      data,
      actor,
      'LEAD_CONVERTED',
      'LEAD',
      lead.id,
      `Converted lead "${lead.title}" to customer "${customer.name}"`
    );
    this.save(data);
    return { lead, customer, createdNew };
  }

  // --- Products, Categories & Brands ---
  createCategory(payload: Partial<ProductCategory>): ProductCategory {
    this.assertPerm('products.manage');
    const data = this.load();
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Category name is required');
    const cat: ProductCategory = {
      id: nextId(data.categories),
      name,
      description: String(payload.description || '').trim(),
      defaultSpecKeys: Array.isArray(payload.defaultSpecKeys) ? payload.defaultSpecKeys : [],
    };
    data.categories.push(cat);
    this.save(data);
    return cat;
  }

  createBrand(payload: Partial<ProductBrand>): ProductBrand {
    this.assertPerm('products.manage');
    const data = this.load();
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Brand name is required');
    const brand: ProductBrand = {
      id: nextId(data.brands),
      name,
      manufacturer: String(payload.manufacturer || '').trim(),
      country: String(payload.country || '').trim(),
    };
    data.brands.push(brand);
    this.save(data);
    return brand;
  }

  createProduct(payload: Partial<Product>): Product {
    const actor = this.assertPerm('products.manage');
    const data = this.load();
    const name = String(payload.name || '').trim();
    const sku = String(payload.sku || '').trim();
    if (!name || !sku) throw new Error('Product name and SKU are required');
    if (data.products.some((p) => p.sku.toLowerCase() === sku.toLowerCase())) {
      throw new Error(`SKU "${sku}" already exists`);
    }
    const cat = data.categories.find((c) => c.id === Number(payload.categoryId));
    const brand = data.brands.find((b) => b.id === Number(payload.brandId));
    const now = new Date().toISOString();
    const product: Product = {
      id: nextId(data.products),
      sku,
      name,
      modelNumber: String(payload.modelNumber || '').trim(),
      categoryId: cat?.id ?? null,
      categoryName: cat?.name || String(payload.categoryName || 'Industrial Equipment'),
      brandId: brand?.id ?? null,
      brandName: brand?.name || String(payload.brandName || ''),
      manufacturer: String(payload.manufacturer || brand?.manufacturer || '').trim(),
      description: String(payload.description || '').trim(),
      specifications: Array.isArray(payload.specifications)
        ? payload.specifications.filter((s) => s.key.trim() && s.value.trim())
        : [],
      images: Array.isArray(payload.images) ? payload.images : [],
      documents: Array.isArray(payload.documents) ? payload.documents : [],
      purchasePrice: roundMoney(Math.max(0, Number(payload.purchasePrice) || 0)),
      sellingPrice: roundMoney(Math.max(0, Number(payload.sellingPrice) || 0)),
      warrantyMonths: Math.max(0, Number(payload.warrantyMonths) || 0),
      unit: String(payload.unit || 'Unit'),
      isService: Boolean(payload.isService),
      trackInventory: payload.isService ? false : payload.trackInventory !== false,
      lowStockLevel: Math.max(0, Number(payload.lowStockLevel) || data.settings.defaultLowStockThreshold),
      isActive: payload.isActive !== false,
      createdAt: now,
      updatedAt: now,
    };
    data.products.unshift(product);
    this.appendAudit(data, actor, 'PRODUCT_CREATED', 'PRODUCT', product.sku, `Added product ${product.name}`);
    this.save(data);
    return product;
  }

  updateProduct(id: number, payload: Partial<Product>): Product {
    this.assertPerm('products.manage');
    const data = this.load();
    const idx = data.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found');
    const cat = payload.categoryId
      ? data.categories.find((c) => c.id === Number(payload.categoryId))
      : undefined;
    const brand = payload.brandId
      ? data.brands.find((b) => b.id === Number(payload.brandId))
      : undefined;
    data.products[idx] = {
      ...data.products[idx],
      ...payload,
      id,
      categoryName: cat ? cat.name : payload.categoryName ?? data.products[idx].categoryName,
      brandName: brand ? brand.name : payload.brandName ?? data.products[idx].brandName,
      trackInventory:
        (payload.isService ?? data.products[idx].isService)
          ? false
          : payload.trackInventory ?? data.products[idx].trackInventory,
      updatedAt: new Date().toISOString(),
    };
    this.save(data);
    return data.products[idx];
  }

  // --- Quotations & Versioning ---
  createQuotation(payload: {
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
  }): Quotation {
    const actor = this.assertPerm('quotations.manage');
    this.assertBranch(payload.branchId, actor);
    const data = this.load();
    if (!payload.items || payload.items.length === 0) {
      throw new Error('At least one line item is required');
    }
    const items = payload.items.map((item, idx) => ({
      ...item,
      id: item.id || `item-${Date.now()}-${idx}`,
      lineTotal: calculateLineTotal(item.quantity, item.unitPrice, item.discountPercent || 0),
    }));
    const totals = calculateDocumentTotals({
      items,
      discountAmount: payload.discountAmount,
      taxRate: payload.taxRate,
      transportCharges: payload.transportCharges,
      installationCharges: payload.installationCharges,
      serviceCharges: payload.serviceCharges,
    });
    const quotationNumber = generateSequentialDocNumber(
      data.settings.quotationPrefix || 'QT',
      data.quotations.map((q) => q.quotationNumber)
    );
    const now = new Date().toISOString();
    const quotationId = nextId(data.quotations);
    const maxVersionId = data.quotations.reduce(
      (max, q) => Math.max(max, ...q.versions.map((v) => v.id), 0),
      0
    );
    const version: QuotationVersion = {
      id: maxVersionId + 1,
      quotationId,
      versionNumber: 1,
      revisionNote: 'Original quotation',
      revisedByUserId: actor.id,
      revisedByName: actor.name || actor.email,
      revisedAt: getLocalPakistanDate(),
      items,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxName: payload.taxName || data.settings.defaultTaxName,
      taxRate: Number(payload.taxRate) || 0,
      taxAmount: totals.taxAmount,
      transportCharges: totals.transportCharges,
      installationCharges: totals.installationCharges,
      serviceCharges: totals.serviceCharges,
      grandTotal: totals.grandTotal,
      deliveryTimeline: payload.deliveryTimeline || '',
      paymentTerms: payload.paymentTerms || '',
      validUntil: payload.validUntil,
      termsAndConditions: payload.termsAndConditions || data.settings.defaultTermsAndConditions,
      isLocked: false,
    };
    const quotation: Quotation = {
      id: quotationId,
      quotationNumber,
      branchId: payload.branchId,
      customerId: payload.customerId,
      leadId: payload.leadId ?? null,
      assignedUserId: actor.id,
      quotationDate: payload.quotationDate || getLocalPakistanDate(),
      validUntil: payload.validUntil,
      status: payload.status || 'DRAFT',
      currentVersionNumber: 1,
      convertedOrderId: null,
      notes: payload.notes || '',
      versions: [version],
      createdAt: now,
      updatedAt: now,
    };
    data.quotations.unshift(quotation);
    this.appendAudit(data, actor, 'QUOTATION_CREATED', 'QUOTATION', quotationNumber, `Created ${quotationNumber} (v1)`);
    this.save(data);
    return quotation;
  }

  reviseQuotation(
    quotationId: number,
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
  ): Quotation {
    const actor = this.assertPerm('quotations.manage');
    const data = this.load();
    const q = data.quotations.find((item) => item.id === quotationId);
    if (!q) throw new Error('Quotation not found');
    this.assertBranch(q.branchId, actor);
    if (q.status === 'ACCEPTED' || q.status === 'CONVERTED') {
      throw new Error('Cannot overwrite or revise an accepted/converted quotation');
    }

    // Lock all previous versions so history is immutable
    for (const v of q.versions) {
      v.isLocked = true;
    }

    const items = payload.items.map((item, idx) => ({
      ...item,
      id: item.id || `rev-${Date.now()}-${idx}`,
      lineTotal: calculateLineTotal(item.quantity, item.unitPrice, item.discountPercent || 0),
    }));
    const totals = calculateDocumentTotals({
      items,
      discountAmount: payload.discountAmount,
      taxRate: payload.taxRate,
      transportCharges: payload.transportCharges,
      installationCharges: payload.installationCharges,
      serviceCharges: payload.serviceCharges,
    });
    const maxVersionId = data.quotations.reduce(
      (max, qt) => Math.max(max, ...qt.versions.map((v) => v.id), 0),
      0
    );
    const nextVersionNumber = q.currentVersionNumber + 1;
    const prev = q.versions[q.versions.length - 1];
    const newVersion: QuotationVersion = {
      id: maxVersionId + 1,
      quotationId: q.id,
      versionNumber: nextVersionNumber,
      revisionNote: payload.revisionNote?.trim() || `Revision v${nextVersionNumber}`,
      revisedByUserId: actor.id,
      revisedByName: actor.name || actor.email,
      revisedAt: getLocalPakistanDate(),
      items,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxName: payload.taxName ?? prev?.taxName ?? data.settings.defaultTaxName,
      taxRate: Number(payload.taxRate ?? prev?.taxRate ?? 0),
      taxAmount: totals.taxAmount,
      transportCharges: totals.transportCharges,
      installationCharges: totals.installationCharges,
      serviceCharges: totals.serviceCharges,
      grandTotal: totals.grandTotal,
      deliveryTimeline: payload.deliveryTimeline ?? prev?.deliveryTimeline ?? '',
      paymentTerms: payload.paymentTerms ?? prev?.paymentTerms ?? '',
      validUntil: payload.validUntil ?? q.validUntil,
      termsAndConditions: payload.termsAndConditions ?? prev?.termsAndConditions ?? '',
      isLocked: false,
    };
    q.versions.push(newVersion);
    q.currentVersionNumber = nextVersionNumber;
    if (payload.validUntil) q.validUntil = payload.validUntil;
    if (q.status === 'SENT') q.status = 'UNDER_NEGOTIATION';
    q.updatedAt = new Date().toISOString();
    this.appendAudit(
      data,
      actor,
      'QUOTATION_REVISED',
      'QUOTATION',
      q.quotationNumber,
      `Created revision v${nextVersionNumber}: ${newVersion.revisionNote}`
    );
    this.save(data);
    return q;
  }

  updateQuotationStatus(quotationId: number, status: QuotationStatus): Quotation {
    const actor = this.assertPerm('quotations.manage');
    const data = this.load();
    const q = data.quotations.find((item) => item.id === quotationId);
    if (!q) throw new Error('Quotation not found');
    this.assertBranch(q.branchId, actor);
    if (!canTransitionQuotation(q.status, status)) {
      throw new Error(`Invalid quotation status transition from ${q.status} to ${status}`);
    }
    q.status = status;
    if (status === 'ACCEPTED' || status === 'CONVERTED') {
      for (const v of q.versions) v.isLocked = true;
    }
    q.updatedAt = new Date().toISOString();
    this.appendAudit(data, actor, 'QUOTATION_STATUS', 'QUOTATION', q.quotationNumber, `Status changed to ${status}`);
    this.save(data);
    return q;
  }

  convertQuotationToOrder(quotationId: number, expectedDeliveryDate?: string): SalesOrder {
    const actor = this.assertPerm('sales_orders.manage');
    const data = this.load();
    const q = data.quotations.find((item) => item.id === quotationId);
    if (!q) throw new Error('Quotation not found');
    this.assertBranch(q.branchId, actor);
    if (q.convertedOrderId || q.status === 'CONVERTED') {
      throw new Error('This quotation has already been converted into a Sales Order');
    }
    if (q.status !== 'ACCEPTED') {
      throw new Error('Only ACCEPTED quotations can be converted into a Sales Order');
    }
    const currentVersion =
      q.versions.find((v) => v.versionNumber === q.currentVersionNumber) ||
      q.versions[q.versions.length - 1];
    if (!currentVersion) throw new Error('Quotation version data missing');

    const customer = data.customers.find((c) => c.id === q.customerId);
    const orderNumber = generateSequentialDocNumber(
      data.settings.salesOrderPrefix || 'SO',
      data.salesOrders.map((o) => o.orderNumber)
    );
    const now = new Date().toISOString();
    const order: SalesOrder = {
      id: nextId(data.salesOrders),
      orderNumber,
      branchId: q.branchId,
      customerId: q.customerId,
      sourceQuotationId: q.id,
      sourceQuotationNumber: q.quotationNumber,
      sourceQuotationVersion: currentVersion.versionNumber,
      orderDate: getLocalPakistanDate(),
      expectedDeliveryDate: expectedDeliveryDate || getLocalPakistanDate(),
      deliveryLocation: customer?.deliveryAddress || customer?.billingAddress || customer?.city || '',
      paymentTerms: currentVersion.paymentTerms,
      assignedUserId: q.assignedUserId ?? actor.id,
      status: 'CONFIRMED',
      items: currentVersion.items.map((item) => ({ ...item })),
      subtotal: currentVersion.subtotal,
      discountAmount: currentVersion.discountAmount,
      taxName: currentVersion.taxName,
      taxRate: currentVersion.taxRate,
      taxAmount: currentVersion.taxAmount,
      transportCharges: currentVersion.transportCharges,
      installationCharges: currentVersion.installationCharges,
      serviceCharges: currentVersion.serviceCharges,
      grandTotal: currentVersion.grandTotal,
      notes: q.notes,
      attachments: [],
      createdAt: now,
      updatedAt: now,
    };
    data.salesOrders.unshift(order);
    q.status = 'CONVERTED';
    q.convertedOrderId = order.id;
    q.updatedAt = now;
    for (const v of q.versions) v.isLocked = true;

    this.appendAudit(
      data,
      actor,
      'QUOTATION_CONVERTED',
      'SALES_ORDER',
      orderNumber,
      `Converted ${q.quotationNumber} v${currentVersion.versionNumber} -> ${orderNumber}`
    );
    this.save(data);
    return order;
  }

  // --- Sales Orders ---
  updateSalesOrderStatus(orderId: number, status: SalesOrderStatus): SalesOrder {
    const actor = this.assertPerm('sales_orders.manage');
    const data = this.load();
    const order = data.salesOrders.find((o) => o.id === orderId);
    if (!order) throw new Error('Sales order not found');
    this.assertBranch(order.branchId, actor);
    if (!canTransitionSalesOrder(order.status, status)) {
      throw new Error(`Invalid order transition from ${order.status} to ${status}`);
    }
    order.status = status;
    order.updatedAt = new Date().toISOString();
    this.appendAudit(data, actor, 'ORDER_STATUS', 'SALES_ORDER', order.orderNumber, `Order status -> ${status}`);
    this.save(data);
    return order;
  }

  // --- Invoices & Payments ---
  createInvoice(payload: {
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
  }): Invoice {
    const actor = this.assertPerm('invoices.manage');
    this.assertBranch(payload.branchId, actor);
    const data = this.load();
    if (!payload.items || payload.items.length === 0) {
      throw new Error('Invoice requires at least one line item');
    }
    const items = payload.items.map((item, idx) => ({
      ...item,
      id: item.id || `inv-item-${Date.now()}-${idx}`,
      lineTotal: calculateLineTotal(item.quantity, item.unitPrice, item.discountPercent || 0),
    }));
    const totals = calculateDocumentTotals({
      items,
      discountAmount: payload.discountAmount,
      taxRate: payload.taxRate,
      transportCharges: payload.transportCharges,
      installationCharges: payload.installationCharges,
      serviceCharges: payload.serviceCharges,
    });
    const invoiceNumber = generateSequentialDocNumber(
      data.settings.invoicePrefix || 'INV',
      data.invoices.map((i) => i.invoiceNumber)
    );
    const now = new Date().toISOString();
    const invoice: Invoice = {
      id: nextId(data.invoices),
      invoiceNumber,
      branchId: payload.branchId,
      customerId: payload.customerId,
      salesOrderId: payload.salesOrderId ?? null,
      invoiceDate: payload.invoiceDate || getLocalPakistanDate(),
      dueDate: payload.dueDate || getLocalPakistanDate(),
      status: payload.issueImmediately === false ? 'DRAFT' : 'ISSUED',
      items,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxName: payload.taxName || data.settings.defaultTaxName,
      taxRate: Number(payload.taxRate) || 0,
      taxAmount: totals.taxAmount,
      transportCharges: totals.transportCharges,
      installationCharges: totals.installationCharges,
      serviceCharges: totals.serviceCharges,
      adjustmentsTotal: 0,
      adjustments: [],
      grandTotal: totals.grandTotal,
      paidAmount: 0,
      remainingAmount: totals.grandTotal,
      paymentTerms: payload.paymentTerms || '',
      notes: payload.notes || '',
      createdAt: now,
      updatedAt: now,
    };
    data.invoices.unshift(invoice);
    this.appendAudit(data, actor, 'INVOICE_CREATED', 'INVOICE', invoiceNumber, `Created invoice ${invoiceNumber} (${invoice.status})`);
    this.save(data);
    return invoice;
  }

  issueDraftInvoice(invoiceId: number): Invoice {
    const actor = this.assertPerm('invoices.manage');
    const data = this.load();
    const inv = data.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Invoice not found');
    this.assertBranch(inv.branchId, actor);
    if (inv.status !== 'DRAFT') {
      throw new Error('Only DRAFT invoices can be issued');
    }
    inv.status = 'ISSUED';
    inv.updatedAt = new Date().toISOString();
    this.appendAudit(data, actor, 'INVOICE_ISSUED', 'INVOICE', inv.invoiceNumber, `Issued ${inv.invoiceNumber}`);
    this.save(data);
    return inv;
  }

  addInvoiceAdjustment(
    invoiceId: number,
    payload: { type: 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'CORRECTION'; amount: number; reason: string }
  ): Invoice {
    const actor = this.assertPerm('invoices.manage');
    const data = this.load();
    const inv = data.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Invoice not found');
    this.assertBranch(inv.branchId, actor);
    if (inv.status === 'CANCELLED') throw new Error('Cannot adjust a cancelled invoice');
    if (!payload.reason?.trim()) throw new Error('Adjustment reason is required');

    const signedAmount =
      payload.type === 'CREDIT_NOTE'
        ? -Math.abs(roundMoney(payload.amount))
        : roundMoney(payload.amount);
    const adj: InvoiceAdjustment = {
      id: `ADJ-${Date.now()}`,
      date: getLocalPakistanDate(),
      type: payload.type,
      amount: signedAmount,
      reason: payload.reason.trim(),
      createdBy: actor.name || actor.email,
    };
    inv.adjustments.push(adj);
    inv.adjustmentsTotal = roundMoney(inv.adjustments.reduce((s, a) => s + a.amount, 0));
    const recalculated = calculateDocumentTotals({
      items: inv.items,
      discountAmount: inv.discountAmount,
      taxRate: inv.taxRate,
      transportCharges: inv.transportCharges,
      installationCharges: inv.installationCharges,
      serviceCharges: inv.serviceCharges,
      adjustmentsTotal: inv.adjustmentsTotal,
    });
    inv.grandTotal = recalculated.grandTotal;
    const hydrated = hydrateInvoicePaymentBalances(inv, data.payments);
    inv.paidAmount = hydrated.paidAmount;
    inv.remainingAmount = hydrated.remainingAmount;
    inv.status = hydrated.status;
    inv.updatedAt = new Date().toISOString();

    this.appendAudit(
      data,
      actor,
      'INVOICE_ADJUSTED',
      'INVOICE',
      inv.invoiceNumber,
      `${payload.type} (${signedAmount}): ${payload.reason}`
    );
    this.save(data);
    return inv;
  }

  recordPayment(payload: {
    invoiceId: number;
    amount: number;
    paymentDate?: string;
    paymentMethod: string;
    transactionRef?: string;
    notes?: string;
  }): { payment: Payment; invoice: Invoice } {
    const actor = this.assertPerm('payments.manage');
    const data = this.load();
    const inv = data.invoices.find((i) => i.id === payload.invoiceId);
    if (!inv) throw new Error('Invoice not found');
    this.assertBranch(inv.branchId, actor);
    if (inv.status === 'DRAFT' || inv.status === 'CANCELLED') {
      throw new Error('Payments can only be recorded against issued invoices');
    }
    const amount = roundMoney(Number(payload.amount));
    if (amount <= 0) throw new Error('Payment amount must be greater than zero');

    const currentHydrated = hydrateInvoicePaymentBalances(inv, data.payments);
    if (amount > currentHydrated.remainingAmount + 0.01) {
      throw new Error(`Payment exceeds remaining invoice balance (${currentHydrated.remainingAmount})`);
    }

    const receiptNumber = generateSequentialDocNumber(
      data.settings.paymentReceiptPrefix || 'RCP',
      data.payments.map((p) => p.receiptNumber)
    );
    const payment: Payment = {
      id: nextId(data.payments),
      receiptNumber,
      branchId: inv.branchId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      paymentDate: payload.paymentDate || getLocalPakistanDate(),
      amount,
      paymentMethod: payload.paymentMethod || 'Bank Transfer',
      transactionRef: String(payload.transactionRef || '').trim(),
      notes: String(payload.notes || '').trim(),
      isVoided: false,
      recordedByName: actor.name || actor.email,
      createdAt: new Date().toISOString(),
    };
    data.payments.unshift(payment);

    const updatedInv = hydrateInvoicePaymentBalances(inv, data.payments);
    inv.paidAmount = updatedInv.paidAmount;
    inv.remainingAmount = updatedInv.remainingAmount;
    inv.status = updatedInv.status;
    inv.updatedAt = new Date().toISOString();

    this.appendAudit(
      data,
      actor,
      'PAYMENT_RECORDED',
      'PAYMENT',
      receiptNumber,
      `Recorded ${amount} against ${inv.invoiceNumber} (${inv.status})`
    );
    this.save(data);
    return { payment, invoice: inv };
  }

  // --- Suppliers, Purchase Orders & Goods Receipts ---
  createSupplier(payload: Partial<Supplier>): Supplier {
    const actor = this.assertPerm('suppliers.manage');
    const data = this.load();
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Supplier name is required');
    const now = new Date().toISOString();
    const supplier: Supplier = {
      id: nextId(data.suppliers),
      name,
      contactPerson: String(payload.contactPerson || '').trim(),
      phone: String(payload.phone || '').trim(),
      email: String(payload.email || '').trim(),
      address: String(payload.address || '').trim(),
      city: String(payload.city || '').trim(),
      openingBalance: roundMoney(Math.max(0, Number(payload.openingBalance) || 0)),
      notes: String(payload.notes || '').trim(),
      createdAt: now,
      updatedAt: now,
    };
    data.suppliers.unshift(supplier);
    this.appendAudit(data, actor, 'SUPPLIER_CREATED', 'SUPPLIER', supplier.id, `Added supplier ${name}`);
    this.save(data);
    return supplier;
  }

  createPurchaseOrder(payload: {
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
  }): PurchaseOrder {
    const actor = this.assertPerm('purchases.manage');
    this.assertBranch(payload.branchId, actor);
    const data = this.load();
    if (!payload.items || payload.items.length === 0) {
      throw new Error('Purchase order requires at least one item');
    }
    const items = payload.items.map((item, idx) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const cost = roundMoney(Math.max(0, Number(item.unitCost) || 0));
      return {
        id: `poi-${Date.now()}-${idx}`,
        productId: item.productId,
        sku: item.sku,
        description: item.description,
        unit: item.unit || 'Unit',
        quantity: qty,
        receivedQuantity: 0,
        unitCost: cost,
        lineTotal: roundMoney(qty * cost),
      };
    });
    const subtotal = roundMoney(items.reduce((s, i) => s + i.lineTotal, 0));
    const taxAmount = roundMoney(Math.max(0, Number(payload.taxAmount) || 0));
    const freightCharges = roundMoney(Math.max(0, Number(payload.freightCharges) || 0));
    const poNumber = generateSequentialDocNumber(
      data.settings.purchaseOrderPrefix || 'PO',
      data.purchaseOrders.map((po) => po.poNumber)
    );
    const now = new Date().toISOString();
    const po: PurchaseOrder = {
      id: nextId(data.purchaseOrders),
      poNumber,
      branchId: payload.branchId,
      supplierId: payload.supplierId,
      relatedSalesOrderId: payload.relatedSalesOrderId ?? null,
      purchaseDate: payload.purchaseDate || getLocalPakistanDate(),
      expectedDeliveryDate: payload.expectedDeliveryDate || getLocalPakistanDate(),
      paymentTerms: payload.paymentTerms || '',
      status: payload.status || 'CONFIRMED',
      items,
      subtotal,
      taxAmount,
      freightCharges,
      grandTotal: roundMoney(subtotal + taxAmount + freightCharges),
      notes: payload.notes || '',
      createdAt: now,
      updatedAt: now,
    };
    // Note: Creating a PO NEVER increases stock automatically!
    data.purchaseOrders.unshift(po);
    this.appendAudit(data, actor, 'PO_CREATED', 'PURCHASE_ORDER', poNumber, `Created ${poNumber}`);
    this.save(data);
    return po;
  }

  updatePurchaseOrderStatus(poId: number, status: PurchaseOrder['status']): PurchaseOrder {
    const actor = this.assertPerm('purchases.manage');
    const data = this.load();
    const po = data.purchaseOrders.find((p) => p.id === poId);
    if (!po) throw new Error('Purchase order not found');
    this.assertBranch(po.branchId, actor);
    if (!canTransitionPurchaseOrder(po.status, status)) {
      throw new Error(`Invalid PO transition from ${po.status} to ${status}`);
    }
    po.status = status;
    po.updatedAt = new Date().toISOString();
    this.save(data);
    return po;
  }

  recordGoodsReceipt(payload: {
    purchaseOrderId: number;
    receiptDate?: string;
    items: Array<{ productId: number | null; description: string; receivedQuantity: number; serialNumbers?: string[] }>;
    notes?: string;
  }): { receipt: GoodsReceipt; po: PurchaseOrder } {
    const actor = this.assertPerm('purchases.manage');
    const data = this.load();
    const po = data.purchaseOrders.find((p) => p.id === payload.purchaseOrderId);
    if (!po) throw new Error('Purchase order not found');
    this.assertBranch(po.branchId, actor);
    if (po.status === 'CANCELLED' || po.status === 'RECEIVED') {
      throw new Error(`Cannot receive goods against a ${po.status} purchase order`);
    }

    const receiptItems = payload.items
      .filter((i) => Number(i.receivedQuantity) > 0)
      .map((i) => {
        const poItem = po.items.find(
          (pi) => (i.productId && pi.productId === i.productId) || pi.description === i.description
        );
        if (!poItem) throw new Error(`Item "${i.description}" is not on ${po.poNumber}`);
        const remaining = poItem.quantity - poItem.receivedQuantity;
        const qty = Number(i.receivedQuantity);
        if (qty > remaining) {
          throw new Error(`Received qty (${qty}) exceeds remaining qty (${remaining}) for ${poItem.description}`);
        }
        poItem.receivedQuantity += qty;
        return {
          productId: poItem.productId,
          description: poItem.description,
          orderedQuantity: poItem.quantity,
          receivedQuantity: qty,
          unitCost: poItem.unitCost,
          serialNumbers: (i.serialNumbers || []).filter(Boolean),
        };
      });

    if (receiptItems.length === 0) {
      throw new Error('Specify at least one item with received quantity > 0');
    }

    const allReceived = po.items.every((pi) => pi.receivedQuantity >= pi.quantity);
    po.status = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    po.updatedAt = new Date().toISOString();

    const receiptNumber = generateSequentialDocNumber(
      'GRN',
      data.goodsReceipts.map((gr) => gr.receiptNumber)
    );
    const receiptId = nextId(data.goodsReceipts);
    let inventoryApplied = false;

    // Only apply stock increase if Inventory Management is enabled!
    if (data.settings.inventoryEnabled) {
      for (const item of receiptItems) {
        if (!item.productId) continue;
        const prod = data.products.find((p) => p.id === item.productId);
        if (!prod || prod.isService || !prod.trackInventory) continue;
        this.applyInventoryDelta(data, actor, {
          productId: prod.id,
          branchId: po.branchId,
          delta: item.receivedQuantity,
          movementType: 'STOCK_IN',
          referenceType: 'GOODS_RECEIPT',
          referenceId: receiptId,
          serialNumbers: item.serialNumbers,
          notes: `Received via ${receiptNumber} (${po.poNumber})`,
        });
        inventoryApplied = true;
      }
    }

    const receipt: GoodsReceipt = {
      id: receiptId,
      receiptNumber,
      purchaseOrderId: po.id,
      poNumber: po.poNumber,
      supplierId: po.supplierId,
      branchId: po.branchId,
      receiptDate: payload.receiptDate || getLocalPakistanDate(),
      receivedByName: actor.name || actor.email,
      items: receiptItems,
      inventoryApplied,
      notes: payload.notes || '',
      createdAt: new Date().toISOString(),
    };
    data.goodsReceipts.unshift(receipt);
    this.appendAudit(
      data,
      actor,
      'GOODS_RECEIVED',
      'GOODS_RECEIPT',
      receiptNumber,
      `Received goods for ${po.poNumber} (Inventory applied: ${inventoryApplied ? 'Yes' : 'No'})`
    );
    this.save(data);
    return { receipt, po };
  }

  recordSupplierPayment(payload: {
    supplierId: number;
    purchaseOrderId?: number | null;
    branchId: number;
    amount: number;
    paymentDate?: string;
    paymentMethod: string;
    transactionRef?: string;
    notes?: string;
  }): SupplierPayment {
    const actor = this.assertPerm('purchases.manage');
    this.assertBranch(payload.branchId, actor);
    const data = this.load();
    const amount = roundMoney(Number(payload.amount));
    if (amount <= 0) throw new Error('Payment amount must be greater than zero');
    const sp: SupplierPayment = {
      id: nextId(data.supplierPayments),
      supplierId: payload.supplierId,
      purchaseOrderId: payload.purchaseOrderId ?? null,
      branchId: payload.branchId,
      paymentDate: payload.paymentDate || getLocalPakistanDate(),
      amount,
      paymentMethod: payload.paymentMethod || 'Bank Transfer',
      transactionRef: String(payload.transactionRef || '').trim(),
      notes: String(payload.notes || '').trim(),
      createdAt: new Date().toISOString(),
    };
    data.supplierPayments.unshift(sp);
    this.appendAudit(data, actor, 'SUPPLIER_PAYMENT', 'SUPPLIER', payload.supplierId, `Paid supplier ${amount}`);
    this.save(data);
    return sp;
  }

  // --- Optional Inventory Management ---
  private applyInventoryDelta(
    data: BootstrapData,
    actor: AuthUser,
    params: {
      productId: number;
      branchId: number;
      delta: number;
      movementType: InventoryMovement['movementType'];
      referenceType: string;
      referenceId: number | null;
      serialNumbers?: string[];
      notes: string;
    }
  ): void {
    const prod = data.products.find((p) => p.id === params.productId);
    if (!prod) throw new Error('Product not found');
    if (prod.isService) throw new Error('Inventory tracking does not apply to non-stock services');

    let rec = data.inventory.find(
      (r) => r.productId === params.productId && r.branchId === params.branchId
    );
    if (!rec) {
      rec = {
        id: nextId(data.inventory),
        productId: params.productId,
        productName: prod.name,
        productSku: prod.sku,
        branchId: params.branchId,
        quantityOnHand: 0,
        reservedQuantity: 0,
        availableQuantity: 0,
        lowStockLevel: prod.lowStockLevel,
        serialNumbers: [],
        updatedAt: new Date().toISOString(),
      };
      data.inventory.push(rec);
    }

    if (params.movementType === 'RESERVATION') {
      const nextReserved = rec.reservedQuantity + params.delta;
      if (nextReserved > rec.quantityOnHand && !data.settings.allowNegativeStock) {
        throw new Error(`Insufficient unreserved stock to reserve for ${prod.name}`);
      }
      rec.reservedQuantity = Math.max(0, nextReserved);
    } else if (params.movementType === 'RELEASE_RESERVATION') {
      rec.reservedQuantity = Math.max(0, rec.reservedQuantity - Math.abs(params.delta));
    } else {
      const nextQty = rec.quantityOnHand + params.delta;
      if (nextQty < 0 && !data.settings.allowNegativeStock) {
        throw new Error(`Insufficient stock for ${prod.name} (Available: ${rec.quantityOnHand})`);
      }
      rec.quantityOnHand = nextQty;
      if (params.serialNumbers && params.serialNumbers.length > 0) {
        if (params.delta > 0) {
          rec.serialNumbers = Array.from(new Set([...rec.serialNumbers, ...params.serialNumbers]));
        } else {
          const removeSet = new Set(params.serialNumbers);
          rec.serialNumbers = rec.serialNumbers.filter((sn) => !removeSet.has(sn));
        }
      }
    }

    rec.availableQuantity = Math.max(0, rec.quantityOnHand - rec.reservedQuantity);
    rec.updatedAt = new Date().toISOString();

    data.inventoryMovements.unshift({
      id: nextId(data.inventoryMovements),
      productId: prod.id,
      productName: prod.name,
      branchId: params.branchId,
      movementType: params.movementType,
      quantity: params.delta,
      balanceAfter: rec.quantityOnHand,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      serialNumbers: params.serialNumbers || [],
      notes: params.notes,
      createdByName: actor.name || actor.email,
      createdAt: new Date().toISOString(),
    });
  }

  recordInventoryAction(payload: {
    productId: number;
    branchId: number;
    targetBranchId?: number;
    action: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'TRANSFER' | 'RESERVATION' | 'RELEASE_RESERVATION';
    quantity: number;
    serialNumbers?: string[];
    notes?: string;
  }): void {
    const actor = this.assertPerm('inventory.manage');
    const data = this.load();
    if (!data.settings.inventoryEnabled) {
      throw new Error('Inventory management is currently disabled in Settings');
    }
    this.assertBranch(payload.branchId, actor);
    const qty = Number(payload.quantity);
    if (!Number.isFinite(qty) || qty === 0) {
      throw new Error('Quantity must be non-zero');
    }

    if (payload.action === 'TRANSFER') {
      if (!payload.targetBranchId || payload.targetBranchId === payload.branchId) {
        throw new Error('Select a different destination branch for stock transfer');
      }
      const absQty = Math.abs(qty);
      this.applyInventoryDelta(data, actor, {
        productId: payload.productId,
        branchId: payload.branchId,
        delta: -absQty,
        movementType: 'TRANSFER_OUT',
        referenceType: 'STOCK_TRANSFER',
        referenceId: payload.targetBranchId,
        serialNumbers: payload.serialNumbers,
        notes: payload.notes || `Transferred out to branch #${payload.targetBranchId}`,
      });
      this.applyInventoryDelta(data, actor, {
        productId: payload.productId,
        branchId: payload.targetBranchId,
        delta: absQty,
        movementType: 'TRANSFER_IN',
        referenceType: 'STOCK_TRANSFER',
        referenceId: payload.branchId,
        serialNumbers: payload.serialNumbers,
        notes: payload.notes || `Transferred in from branch #${payload.branchId}`,
      });
    } else {
      const delta =
        payload.action === 'STOCK_OUT' || payload.action === 'RELEASE_RESERVATION'
          ? -Math.abs(qty)
          : payload.action === 'ADJUSTMENT'
          ? qty
          : Math.abs(qty);
      this.applyInventoryDelta(data, actor, {
        productId: payload.productId,
        branchId: payload.branchId,
        delta,
        movementType: payload.action,
        referenceType: 'MANUAL_MOVEMENT',
        referenceId: null,
        serialNumbers: payload.serialNumbers,
        notes: payload.notes || `${payload.action} entry`,
      });
    }

    this.save(data);
  }

  // --- Deliveries & Projects ---
  createDelivery(payload: {
    salesOrderId: number;
    dispatchDate?: string;
    vehicleInfo?: string;
    transportDetails?: string;
    deliveryCharges?: number;
    deliveryAddress?: string;
    items: Array<{ productId: number | null; description: string; deliveredQuantity: number; serialNumbers?: string[] }>;
    installationProgress?: Delivery['installationProgress'];
    notes?: string;
  }): Delivery {
    const actor = this.assertPerm('deliveries.manage');
    const data = this.load();
    const order = data.salesOrders.find((o) => o.id === payload.salesOrderId);
    if (!order) throw new Error('Sales order not found');
    this.assertBranch(order.branchId, actor);
    if (order.status === 'CANCELLED') throw new Error('Cannot deliver a cancelled sales order');

    // Compute already delivered quantities per item across existing deliveries
    const existingDeliveries = data.deliveries.filter((d) => d.salesOrderId === order.id);
    const deliveredSoFar = (desc: string, prodId: number | null) =>
      existingDeliveries.reduce((sum, d) => {
        const match = d.items.find((i) => (prodId && i.productId === prodId) || i.description === desc);
        return sum + (match?.deliveredQuantity || 0);
      }, 0);

    const deliveryItems = payload.items
      .filter((i) => Number(i.deliveredQuantity) > 0)
      .map((i) => {
        const orderItem = order.items.find(
          (oi) => (i.productId && oi.productId === i.productId) || oi.description === i.description
        );
        if (!orderItem) throw new Error(`Item "${i.description}" does not belong to ${order.orderNumber}`);
        const prevDelivered = deliveredSoFar(orderItem.description, orderItem.productId);
        const remaining = orderItem.quantity - prevDelivered;
        const qty = Number(i.deliveredQuantity);
        if (qty > remaining) {
          throw new Error(`Delivery qty (${qty}) exceeds undelivered qty (${remaining}) for ${orderItem.description}`);
        }
        return {
          productId: orderItem.productId,
          description: orderItem.description,
          orderedQuantity: orderItem.quantity,
          deliveredQuantity: qty,
          serialNumbers: (i.serialNumbers || []).filter(Boolean),
        };
      });

    if (deliveryItems.length === 0) {
      throw new Error('Enter at least one delivered item quantity > 0');
    }

    const challanNumber = generateSequentialDocNumber(
      data.settings.deliveryChallanPrefix || 'DC',
      data.deliveries.map((d) => d.challanNumber)
    );
    const deliveryId = nextId(data.deliveries);
    let inventoryDeducted = false;

    if (data.settings.inventoryEnabled) {
      for (const item of deliveryItems) {
        if (!item.productId) continue;
        const prod = data.products.find((p) => p.id === item.productId);
        if (!prod || prod.isService || !prod.trackInventory) continue;
        this.applyInventoryDelta(data, actor, {
          productId: prod.id,
          branchId: order.branchId,
          delta: -item.deliveredQuantity,
          movementType: 'STOCK_OUT',
          referenceType: 'DELIVERY',
          referenceId: deliveryId,
          serialNumbers: item.serialNumbers,
          notes: `Delivered via ${challanNumber} (${order.orderNumber})`,
        });
        inventoryDeducted = true;
      }
    }

    const delivery: Delivery = {
      id: deliveryId,
      challanNumber,
      branchId: order.branchId,
      salesOrderId: order.id,
      salesOrderNumber: order.orderNumber,
      customerId: order.customerId,
      dispatchDate: payload.dispatchDate || getLocalPakistanDate(),
      vehicleInfo: payload.vehicleInfo || '',
      transportDetails: payload.transportDetails || '',
      deliveryCharges: roundMoney(Math.max(0, Number(payload.deliveryCharges) || 0)),
      deliveryAddress: payload.deliveryAddress || order.deliveryLocation,
      items: deliveryItems,
      customerConfirmed: false,
      customerConfirmedAt: null,
      installationProgress: payload.installationProgress || 'PENDING',
      status: 'DISPATCHED',
      inventoryDeducted,
      notes: payload.notes || '',
      createdAt: new Date().toISOString(),
    };
    data.deliveries.unshift(delivery);

    // Update Sales Order status accurately: PARTIALLY_DELIVERED unless EVERY item is fully delivered
    const allItemsDelivered = order.items.every((oi) => {
      const prev = deliveredSoFar(oi.description, oi.productId);
      const curr = deliveryItems.find(
        (di) => (oi.productId && di.productId === oi.productId) || di.description === oi.description
      );
      return prev + (curr?.deliveredQuantity || 0) >= oi.quantity;
    });
    order.status = allItemsDelivered ? 'DELIVERED' : 'PARTIALLY_DELIVERED';
    order.updatedAt = new Date().toISOString();

    this.appendAudit(
      data,
      actor,
      'DELIVERY_CREATED',
      'DELIVERY',
      challanNumber,
      `Created ${challanNumber} for ${order.orderNumber} (${order.status})`
    );
    this.save(data);
    return delivery;
  }

  updateDelivery(
    id: number,
    payload: Partial<Pick<Delivery, 'status' | 'installationProgress' | 'customerConfirmed' | 'notes'>>
  ): Delivery {
    const actor = this.assertPerm('deliveries.manage');
    const data = this.load();
    const delivery = data.deliveries.find((d) => d.id === id);
    if (!delivery) throw new Error('Delivery record not found');
    this.assertBranch(delivery.branchId, actor);
    Object.assign(delivery, payload);
    if (payload.customerConfirmed && !delivery.customerConfirmedAt) {
      delivery.customerConfirmedAt = getLocalPakistanDate();
    }
    this.save(data);
    return delivery;
  }

  // --- Service Requests, Visits & Warranties ---
  createServiceRequest(payload: Partial<ServiceRequest>): ServiceRequest {
    const actor = this.assertPerm('services.manage');
    const branchId = Number(payload.branchId || 1);
    this.assertBranch(branchId, actor);
    const data = this.load();
    if (!payload.customerId || !payload.problemDescription?.trim()) {
      throw new Error('Customer and problem description are required');
    }
    const ticketNumber = generateSequentialDocNumber(
      data.settings.serviceRequestPrefix || 'SR',
      data.serviceRequests.map((sr) => sr.ticketNumber)
    );
    const tech = payload.assignedTechnicianId
      ? data.users.find((u) => u.id === Number(payload.assignedTechnicianId))
      : undefined;
    const prod = payload.productId
      ? data.products.find((p) => p.id === Number(payload.productId))
      : undefined;
    const now = new Date().toISOString();
    const sr: ServiceRequest = {
      id: nextId(data.serviceRequests),
      ticketNumber,
      branchId,
      customerId: Number(payload.customerId),
      contactPerson: String(payload.contactPerson || '').trim(),
      customerLocation: String(payload.customerLocation || '').trim(),
      productId: prod?.id ?? null,
      productName: prod?.name || String(payload.productName || '').trim(),
      serialNumber: String(payload.serialNumber || '').trim(),
      serviceType: payload.serviceType || 'MAINTENANCE',
      requestDate: payload.requestDate || getLocalPakistanDate(),
      problemDescription: payload.problemDescription.trim(),
      priority: payload.priority || 'MEDIUM',
      assignedTechnicianId: tech?.id ?? null,
      assignedTechnicianName: tech?.name || payload.assignedTechnicianName || 'Unassigned',
      warrantyId: payload.warrantyId ?? null,
      status: tech ? 'ASSIGNED' : 'NEW',
      visits: [],
      createdAt: now,
      updatedAt: now,
    };
    data.serviceRequests.unshift(sr);
    this.appendAudit(data, actor, 'SERVICE_CREATED', 'SERVICE_REQUEST', ticketNumber, `Created ${ticketNumber}`);
    this.save(data);
    return sr;
  }

  updateServiceStatus(id: number, status: ServiceStatus): ServiceRequest {
    const actor = this.assertPerm('services.manage');
    const data = this.load();
    const sr = data.serviceRequests.find((s) => s.id === id);
    if (!sr) throw new Error('Service request not found');
    this.assertBranch(sr.branchId, actor);
    if (!canTransitionService(sr.status, status)) {
      throw new Error(`Invalid service transition from ${sr.status} to ${status}`);
    }
    sr.status = status;
    sr.updatedAt = new Date().toISOString();
    this.save(data);
    return sr;
  }

  addServiceVisit(
    serviceRequestId: number,
    payload: Omit<ServiceVisit, 'id' | 'serviceRequestId' | 'createdAt'>
  ): ServiceVisit {
    const actor = this.assertPerm('services.manage');
    const data = this.load();
    const sr = data.serviceRequests.find((s) => s.id === serviceRequestId);
    if (!sr) throw new Error('Service request not found');
    this.assertBranch(sr.branchId, actor);
    const maxVisitId = data.serviceRequests.reduce(
      (max, item) => Math.max(max, ...item.visits.map((v) => v.id), 0),
      0
    );
    const visit: ServiceVisit = {
      ...payload,
      id: maxVisitId + 1,
      serviceRequestId,
      labourCharges: roundMoney(Math.max(0, Number(payload.labourCharges) || 0)),
      transportCharges: roundMoney(Math.max(0, Number(payload.transportCharges) || 0)),
      serviceCharges: roundMoney(Math.max(0, Number(payload.serviceCharges) || 0)),
      isWarrantyCovered: Boolean(payload.isWarrantyCovered),
      createdAt: new Date().toISOString(),
    };
    sr.visits.push(visit);
    if (sr.status === 'NEW' || sr.status === 'ASSIGNED' || sr.status === 'SCHEDULED') {
      sr.status = 'IN_PROGRESS';
    }
    sr.updatedAt = new Date().toISOString();
    this.save(data);
    return visit;
  }

  createWarranty(payload: Partial<Warranty>): Warranty {
    const actor = this.assertPerm('services.manage');
    const data = this.load();
    if (!payload.customerId || !payload.productName?.trim()) {
      throw new Error('Customer and product name are required for warranty');
    }
    const warrantyNumber = generateSequentialDocNumber(
      'WR',
      data.warranties.map((w) => w.warrantyNumber)
    );
    const warranty: Warranty = {
      id: nextId(data.warranties),
      warrantyNumber,
      customerId: Number(payload.customerId),
      productId: payload.productId ?? null,
      productName: payload.productName.trim(),
      salesOrderId: payload.salesOrderId ?? null,
      serialNumber: String(payload.serialNumber || '').trim(),
      startDate: payload.startDate || getLocalPakistanDate(),
      endDate: payload.endDate || getLocalPakistanDate(),
      status: payload.status || 'ACTIVE',
      notes: String(payload.notes || '').trim(),
      createdAt: new Date().toISOString(),
    };
    data.warranties.unshift(warranty);
    this.appendAudit(data, actor, 'WARRANTY_CREATED', 'WARRANTY', warrantyNumber, `Registered ${warrantyNumber}`);
    this.save(data);
    return warranty;
  }

  // --- Expenses ---
  createExpense(payload: Partial<Expense>): Expense {
    const actor = this.assertPerm('expenses.manage');
    const branchId = Number(payload.branchId || 1);
    this.assertBranch(branchId, actor);
    const data = this.load();
    const title = String(payload.title || '').trim();
    const amount = roundMoney(Number(payload.amount));
    if (!title || amount <= 0) throw new Error('Expense title and positive amount are required');
    const expense: Expense = {
      id: nextId(data.expenses),
      title,
      category: String(payload.category || 'Other Expenses'),
      amount,
      expenseDate: payload.expenseDate || getLocalPakistanDate(),
      branchId,
      paymentMethod: String(payload.paymentMethod || 'Cash'),
      paidBy: String(payload.paidBy || actor.name || '').trim(),
      relatedSalesOrderId: payload.relatedSalesOrderId ? Number(payload.relatedSalesOrderId) : null,
      description: String(payload.description || '').trim(),
      receiptAttachment: payload.receiptAttachment || null,
      createdAt: new Date().toISOString(),
    };
    data.expenses.unshift(expense);
    this.appendAudit(data, actor, 'EXPENSE_RECORDED', 'EXPENSE', expense.id, `${title} (${amount})`);
    this.save(data);
    return expense;
  }

  deleteExpense(id: number): void {
    const actor = this.assertPerm('expenses.manage');
    const data = this.load();
    const found = data.expenses.find((e) => e.id === id);
    if (!found) return;
    this.assertBranch(found.branchId, actor);
    data.expenses = data.expenses.filter((e) => e.id !== id);
    this.appendAudit(data, actor, 'EXPENSE_DELETED', 'EXPENSE', id, `Deleted expense "${found.title}"`);
    this.save(data);
  }

  // --- Administration: Branches, Users & Settings ---
  updateBranch(id: number, payload: Partial<Branch>): Branch {
    const actor = this.assertPerm('branches.manage');
    const data = this.load();
    const idx = data.branches.findIndex((b) => b.id === id);
    if (idx === -1) throw new Error('Branch not found');
    data.branches[idx] = { ...data.branches[idx], ...payload, id };
    this.appendAudit(data, actor, 'BRANCH_UPDATED', 'BRANCH', id, `Updated branch ${data.branches[idx].name}`);
    this.save(data);
    return data.branches[idx];
  }

  createUser(payload: {
    name: string;
    email: string;
    roles: RoleKey[];
    allowedBranchIds: number[];
  }): AuthUser {
    const actor = this.assertPerm('users.manage');
    const data = this.load();
    const email = payload.email.trim().toLowerCase();
    if (!email || !payload.name.trim()) throw new Error('Name and email are required');
    if (data.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('A user with this email already exists');
    }
    const roles: RoleKey[] = payload.roles.length > 0 ? payload.roles : ['sales_manager'];
    const user: AuthUser = {
      id: nextId(data.users),
      uid: `user-${Date.now()}`,
      email,
      name: payload.name.trim(),
      role: roles[0],
      roles,
      allowedBranchIds: payload.allowedBranchIds || [],
      isActive: true,
      workspace: 'demo',
    };
    data.users.push(user);
    this.appendAudit(data, actor, 'USER_CREATED', 'USER', user.email, `Created user ${user.name} (${roles.join(', ')})`);
    this.save(data);
    return user;
  }

  updateUser(
    id: number,
    payload: Partial<Pick<AuthUser, 'name' | 'roles' | 'allowedBranchIds' | 'isActive'>>
  ): AuthUser {
    const actor = this.assertPerm('users.manage');
    const data = this.load();
    const idx = data.users.findIndex((u) => u.id === id);
    if (idx === -1) throw new Error('User not found');
    const roles = payload.roles && payload.roles.length > 0 ? payload.roles : data.users[idx].roles;
    data.users[idx] = {
      ...data.users[idx],
      ...payload,
      role: roles[0],
      roles,
    };
    this.appendAudit(data, actor, 'USER_UPDATED', 'USER', data.users[idx].email, `Updated permissions for ${data.users[idx].email}`);
    this.save(data);
    return data.users[idx];
  }

  updateSettings(payload: Partial<AppSettings>): AppSettings {
    const actor = this.assertPerm('settings.manage');
    const data = this.load();
    data.settings = { ...data.settings, ...payload };
    this.appendAudit(data, actor, 'SETTINGS_UPDATED', 'SETTINGS', 'global', 'Updated company & system settings');
    this.save(data);
    return data.settings;
  }
}

export const demoLocalStore = new TaihoDemoLocalStore();

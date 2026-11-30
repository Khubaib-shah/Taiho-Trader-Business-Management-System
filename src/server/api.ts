import express, { NextFunction, Request, Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { ensureSchema } from '../db/ensureSchema.js';
import {
  auditLogs,
  branches,
  customers,
  deliveries,
  expenses,
  goodsReceipts,
  inventoryMovements,
  inventoryStock,
  invoices,
  leads,
  payments,
  productBrands,
  productCategories,
  products,
  purchaseOrders,
  quotations,
  quotationVersions,
  salesOrders,
  serviceRequests,
  serviceVisits,
  settings,
  supplierPayments,
  suppliers,
  users,
  warranties,
} from '../db/schema.js';
import {
  extractTokenFromHeaders,
  getSessionSecret,
  hashPassword,
  SessionPayload,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../utils/authCrypto.js';
import { canAccessBranch, hasPermission, normalizeRoles } from '../utils/rbac.js';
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
} from '../utils/taihoMath.js';
import { DEFAULT_SETTINGS } from '../utils/taihoSeedData.js';
import {
  AppSettings,
  DocumentLineItem,
  InvoiceAdjustment,
  PermissionKey,
  PurchaseOrderItem,
  QuotationStatus,
  RoleKey,
  SalesOrderStatus,
  ServiceStatus,
} from '../types/index.js';

const SESSION_COOKIE_NAME = 'taiho_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

type AuthedRequest = Request & { authUser?: SessionPayload };

function getAuthSecret(): string {
  return getSessionSecret(
    process.env.AUTH_SECRET || process.env.SESSION_SECRET,
    process.env.DATABASE_URL
  );
}

function formatSessionCookie(token: string, maxAgeSeconds: number, isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isSecure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function resolveRequestSession(req: Request): SessionPayload | null {
  const token = extractTokenFromHeaders(
    {
      authorization: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
      cookie: typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined,
    },
    SESSION_COOKIE_NAME
  );
  if (!token) return null;
  return verifySessionToken(token, getAuthSecret());
}

function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL || process.env.SQL_HOST);
}

function verifyMutationCsrf(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) {
    return true;
  }
  if (req.headers['x-requested-with'] === 'TaihoTraderBMS') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = resolveRequestSession(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!verifyMutationCsrf(req)) {
    res.status(403).json({ error: 'Cross-site mutation rejected' });
    return;
  }
  req.authUser = session;
  next();
}

function requirePermission(perm: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!hasPermission(req.authUser, perm)) {
      res.status(403).json({ error: `Permission denied: ${perm} required` });
      return;
    }
    next();
  };
}

async function getWorkspaceSettings(ws: string): Promise<AppSettings> {
  const [row] = await db
    .select()
    .from(settings)
    .where(and(eq(settings.workspace, ws), eq(settings.key, 'app_settings_json')))
    .limit(1);
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function writeAudit(
  tx: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0],
  ws: string,
  user: SessionPayload,
  action: string,
  entityType: string,
  entityId: string | number,
  summary: string
): Promise<void> {
  await tx.insert(auditLogs).values({
    workspace: ws,
    userId: user.id > 0 ? user.id : null,
    userName: user.name || user.email,
    action,
    entityType,
    entityId: String(entityId),
    summary,
  });
}

export const apiRouter = express.Router();
apiRouter.use(express.json({ limit: '5mb' }));

// Health & Auth setup status (safe when DB is unconfigured)
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, dbConfigured: isDbConfigured(), app: 'Taiho Trader BMS' });
});

apiRouter.get('/auth/setup-status', async (_req, res) => {
  if (!isDbConfigured()) {
    return res.json({ dbConfigured: false, needsAdminSetup: false });
  }
  try {
    await ensureSchema();
    const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
    return res.json({ dbConfigured: true, needsAdminSetup: existingUsers.length === 0 });
  } catch {
    return res.json({ dbConfigured: false, needsAdminSetup: false });
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', formatSessionCookie('', 0, isSecure));
  return res.json({ success: true });
});

apiRouter.get('/auth/me', async (req, res) => {
  const session = resolveRequestSession(req);
  if (!session) {
    return res.json({ authenticated: false, user: null });
  }
  return res.json({
    authenticated: true,
    user: {
      id: session.id,
      uid: session.uid,
      email: session.email,
      name: session.name,
      role: session.role,
      roles: session.roles,
      allowedBranchIds: session.allowedBranchIds,
      workspace: session.workspace,
    },
  });
});

// DB gate for all remaining endpoints
apiRouter.use(async (_req, res, next) => {
  if (!isDbConfigured()) {
    res.status(503).json({
      error: 'Database is not configured. Use Demo Mode or configure DATABASE_URL in Settings.',
    });
    return;
  }
  try {
    await ensureSchema();
    next();
  } catch (error: any) {
    console.error('Database initialization failed:', error);
    res.status(500).json({ error: 'Database initialization failed' });
  }
});

// First-run atomic admin claim (locks automatically once any user exists)
apiRouter.post('/auth/claim-admin', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!name || !email || password.length < 8) {
      return res
        .status(400)
        .json({ error: 'Name, valid email, and password (min 8 chars) are required' });
    }
    const created = await db.transaction(async (tx) => {
      const existing = await tx.select({ id: users.id }).from(users).limit(1);
      if (existing.length > 0) {
        return null;
      }
      const [adminRow] = await tx
        .insert(users)
        .values({
          uid: `admin-${Date.now()}`,
          email,
          name,
          passwordHash: hashPassword(password),
          role: 'admin',
          roles: ['admin'],
          allowedBranchIds: [],
          isActive: true,
        })
        .returning();
      return adminRow;
    });
    if (!created) {
      return res.status(409).json({ error: 'Administrator account already exists. Please sign in.' });
    }
    const sessionUser = {
      id: created.id,
      uid: created.uid,
      email: created.email,
      name: created.name,
      role: 'admin' as RoleKey,
      roles: ['admin'] as RoleKey[],
      allowedBranchIds: [] as number[],
      workspace: 'real' as const,
    };
    const token = signSessionToken(sessionUser, getAuthSecret(), SESSION_TTL_SECONDS);
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', formatSessionCookie(token, SESSION_TTL_SECONDS, isSecure));
    return res.status(201).json({ user: sessionUser, token });
  } catch (err: any) {
    console.error('Claim admin error:', err);
    return res.status(500).json({ error: 'Unable to initialize administrator account' });
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const [found] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!found || !found.isActive || !verifyPassword(password, found.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const roles = normalizeRoles({ role: found.role, roles: found.roles });
    const sessionUser = {
      id: found.id,
      uid: found.uid,
      email: found.email,
      name: found.name,
      role: roles[0] || 'sales_manager',
      roles,
      allowedBranchIds: Array.isArray(found.allowedBranchIds) ? found.allowedBranchIds : [],
      workspace: 'real' as const,
    };
    const token = signSessionToken(sessionUser, getAuthSecret(), SESSION_TTL_SECONDS);
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', formatSessionCookie(token, SESSION_TTL_SECONDS, isSecure));
    return res.json({ user: sessionUser, token });
  } catch (err: any) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Unable to sign in right now' });
  }
});

// Protect all business routes
apiRouter.use(requireAuth);

// --- BOOTSTRAP ---
apiRouter.get('/bootstrap', async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const [
      branchRows,
      userRows,
      customerRows,
      leadRows,
      catRows,
      brandRows,
      productRows,
      quoteRows,
      quoteVerRows,
      orderRows,
      invoiceRows,
      paymentRows,
      supplierRows,
      poRows,
      grnRows,
      supPayRows,
      invStockRows,
      invMoveRows,
      deliveryRows,
      srRows,
      svRows,
      warrantyRows,
      expenseRows,
      auditRows,
      appSettings,
    ] = await Promise.all([
      db.select().from(branches).where(eq(branches.workspace, ws)),
      db.select().from(users),
      db.select().from(customers).where(eq(customers.workspace, ws)).orderBy(desc(customers.id)),
      db.select().from(leads).where(eq(leads.workspace, ws)).orderBy(desc(leads.id)),
      db.select().from(productCategories).where(eq(productCategories.workspace, ws)),
      db.select().from(productBrands).where(eq(productBrands.workspace, ws)),
      db.select().from(products).where(eq(products.workspace, ws)).orderBy(desc(products.id)),
      db.select().from(quotations).where(eq(quotations.workspace, ws)).orderBy(desc(quotations.id)),
      db.select().from(quotationVersions).where(eq(quotationVersions.workspace, ws)),
      db.select().from(salesOrders).where(eq(salesOrders.workspace, ws)).orderBy(desc(salesOrders.id)),
      db.select().from(invoices).where(eq(invoices.workspace, ws)).orderBy(desc(invoices.id)),
      db.select().from(payments).where(eq(payments.workspace, ws)).orderBy(desc(payments.id)),
      db.select().from(suppliers).where(eq(suppliers.workspace, ws)).orderBy(desc(suppliers.id)),
      db.select().from(purchaseOrders).where(eq(purchaseOrders.workspace, ws)).orderBy(desc(purchaseOrders.id)),
      db.select().from(goodsReceipts).where(eq(goodsReceipts.workspace, ws)).orderBy(desc(goodsReceipts.id)),
      db.select().from(supplierPayments).where(eq(supplierPayments.workspace, ws)).orderBy(desc(supplierPayments.id)),
      db.select().from(inventoryStock).where(eq(inventoryStock.workspace, ws)),
      db.select().from(inventoryMovements).where(eq(inventoryMovements.workspace, ws)).orderBy(desc(inventoryMovements.id)),
      db.select().from(deliveries).where(eq(deliveries.workspace, ws)).orderBy(desc(deliveries.id)),
      db.select().from(serviceRequests).where(eq(serviceRequests.workspace, ws)).orderBy(desc(serviceRequests.id)),
      db.select().from(serviceVisits).where(eq(serviceVisits.workspace, ws)),
      db.select().from(warranties).where(eq(warranties.workspace, ws)).orderBy(desc(warranties.id)),
      db.select().from(expenses).where(eq(expenses.workspace, ws)).orderBy(desc(expenses.id)),
      db.select().from(auditLogs).where(eq(auditLogs.workspace, ws)).orderBy(desc(auditLogs.id)).limit(200),
      getWorkspaceSettings(ws),
    ]);

    const branchMap = new Map(branchRows.map((b) => [b.id, b.name]));
    const customerMap = new Map(customerRows.map((c) => [c.id, c.name]));
    const supplierMap = new Map(supplierRows.map((s) => [s.id, s.name]));
    const productMap = new Map(productRows.map((p) => [p.id, p]));
    const orderMap = new Map(orderRows.map((o) => [o.id, o.orderNumber]));
    const userMap = new Map(userRows.map((u) => [u.id, u.name]));

    const mappedPayments = paymentRows
      .filter((p) => canAccessBranch(user, p.branchId))
      .map((p) => ({
        ...p,
        amount: Number(p.amount),
        branchName: branchMap.get(p.branchId),
        customerName: customerMap.get(p.customerId),
        createdAt: p.createdAt.toISOString(),
      }));

    const mappedInvoices = invoiceRows
      .filter((i) => canAccessBranch(user, i.branchId))
      .map((inv) => {
        const base = {
          ...inv,
          branchName: branchMap.get(inv.branchId),
          customerName: customerMap.get(inv.customerId),
          salesOrderNumber: inv.salesOrderId ? orderMap.get(inv.salesOrderId) : undefined,
          status: inv.status as any,
          items: (inv.items as DocumentLineItem[]) || [],
          subtotal: Number(inv.subtotal),
          discountAmount: Number(inv.discountAmount),
          taxRate: Number(inv.taxRate),
          taxAmount: Number(inv.taxAmount),
          transportCharges: Number(inv.transportCharges),
          installationCharges: Number(inv.installationCharges),
          serviceCharges: Number(inv.serviceCharges),
          adjustmentsTotal: Number(inv.adjustmentsTotal),
          adjustments: (inv.adjustments as InvoiceAdjustment[]) || [],
          grandTotal: Number(inv.grandTotal),
          paidAmount: 0,
          remainingAmount: Number(inv.grandTotal),
          createdAt: inv.createdAt.toISOString(),
          updatedAt: inv.updatedAt.toISOString(),
        };
        return hydrateInvoicePaymentBalances(base, mappedPayments);
      });

    const mappedOrders = orderRows
      .filter((o) => canAccessBranch(user, o.branchId))
      .map((o) => ({
        ...o,
        branchName: branchMap.get(o.branchId),
        customerName: customerMap.get(o.customerId),
        assignedUserName: o.assignedUserId ? userMap.get(o.assignedUserId) : undefined,
        status: o.status as SalesOrderStatus,
        items: (o.items as DocumentLineItem[]) || [],
        subtotal: Number(o.subtotal),
        discountAmount: Number(o.discountAmount),
        taxRate: Number(o.taxRate),
        taxAmount: Number(o.taxAmount),
        transportCharges: Number(o.transportCharges),
        installationCharges: Number(o.installationCharges),
        serviceCharges: Number(o.serviceCharges),
        grandTotal: Number(o.grandTotal),
        attachments: (o.attachments as any[]) || [],
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
      }));

    const mappedQuotations = quoteRows
      .filter((q) => canAccessBranch(user, q.branchId))
      .map((q) => ({
        ...q,
        branchName: branchMap.get(q.branchId),
        customerName: customerMap.get(q.customerId),
        assignedUserName: q.assignedUserId ? userMap.get(q.assignedUserId) : undefined,
        status: q.status as QuotationStatus,
        versions: quoteVerRows
          .filter((v) => v.quotationId === q.id)
          .sort((a, b) => a.versionNumber - b.versionNumber)
          .map((v) => ({
            ...v,
            items: (v.items as DocumentLineItem[]) || [],
            subtotal: Number(v.subtotal),
            discountAmount: Number(v.discountAmount),
            taxRate: Number(v.taxRate),
            taxAmount: Number(v.taxAmount),
            transportCharges: Number(v.transportCharges),
            installationCharges: Number(v.installationCharges),
            serviceCharges: Number(v.serviceCharges),
            grandTotal: Number(v.grandTotal),
          })),
        createdAt: q.createdAt.toISOString(),
        updatedAt: q.updatedAt.toISOString(),
      }));

    const mappedPOs = poRows
      .filter((po) => canAccessBranch(user, po.branchId))
      .map((po) => ({
        ...po,
        branchName: branchMap.get(po.branchId),
        supplierName: supplierMap.get(po.supplierId),
        relatedSalesOrderNumber: po.relatedSalesOrderId
          ? orderMap.get(po.relatedSalesOrderId)
          : undefined,
        status: po.status as any,
        items: (po.items as PurchaseOrderItem[]) || [],
        subtotal: Number(po.subtotal),
        taxAmount: Number(po.taxAmount),
        freightCharges: Number(po.freightCharges),
        grandTotal: Number(po.grandTotal),
        createdAt: po.createdAt.toISOString(),
        updatedAt: po.updatedAt.toISOString(),
      }));

    const mappedSupPays = supPayRows
      .filter((sp) => canAccessBranch(user, sp.branchId))
      .map((sp) => ({
        ...sp,
        amount: Number(sp.amount),
        branchName: branchMap.get(sp.branchId),
        supplierName: supplierMap.get(sp.supplierId),
        createdAt: sp.createdAt.toISOString(),
      }));

    const mappedCustomers = customerRows.map((c) => {
      const cInvs = mappedInvoices.filter(
        (i) => i.customerId === c.id && i.status !== 'CANCELLED' && i.status !== 'DRAFT'
      );
      const cPays = mappedPayments.filter((p) => p.customerId === c.id && !p.isVoided);
      const cOrds = mappedOrders.filter((o) => o.customerId === c.id && o.status !== 'CANCELLED');
      const cQuotes = mappedQuotations.filter((q) => q.customerId === c.id);
      return {
        ...c,
        customerType: c.customerType as 'COMPANY' | 'INDIVIDUAL',
        attachments: (c.attachments as any[]) || [],
        assignedUserName: c.assignedUserId ? userMap.get(c.assignedUserId) : undefined,
        totalSales: roundMoney(cOrds.reduce((s, o) => s + o.grandTotal, 0)),
        totalInvoiced: roundMoney(cInvs.reduce((s, i) => s + i.grandTotal, 0)),
        totalPaid: roundMoney(cPays.reduce((s, p) => s + p.amount, 0)),
        outstandingBalance: roundMoney(cInvs.reduce((s, i) => s + i.remainingAmount, 0)),
        quotationsCount: cQuotes.length,
        ordersCount: cOrds.length,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      };
    });

    const mappedSuppliers = supplierRows.map((s) => {
      const sPOs = mappedPOs.filter(
        (po) => po.supplierId === s.id && po.status !== 'CANCELLED' && po.status !== 'DRAFT'
      );
      const sPays = mappedSupPays.filter((sp) => sp.supplierId === s.id);
      const totalPurchases = roundMoney(sPOs.reduce((sum, po) => sum + po.grandTotal, 0));
      const totalPaid = roundMoney(sPays.reduce((sum, sp) => sum + sp.amount, 0));
      return {
        ...s,
        openingBalance: Number(s.openingBalance),
        totalPurchases,
        totalPaid,
        outstandingBalance: roundMoney(Math.max(0, Number(s.openingBalance) + totalPurchases - totalPaid)),
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      };
    });

    return res.json({
      branches: branchRows.map((b) => ({ ...b, createdAt: b.createdAt.toISOString() })),
      users: userRows.map((u) => ({
        id: u.id,
        uid: u.uid,
        email: u.email,
        name: u.name,
        role: u.role,
        roles: normalizeRoles({ role: u.role, roles: u.roles }),
        allowedBranchIds: u.allowedBranchIds || [],
        isActive: u.isActive,
      })),
      customers: mappedCustomers,
      leads: leadRows
        .filter((l) => canAccessBranch(user, l.branchId))
        .map((l) => ({
          ...l,
          branchName: branchMap.get(l.branchId),
          assignedUserName: l.assignedUserId ? userMap.get(l.assignedUserId) : undefined,
          createdAt: l.createdAt.toISOString(),
          updatedAt: l.updatedAt.toISOString(),
        })),
      categories: catRows,
      brands: brandRows,
      products: productRows.map((p) => ({
        ...p,
        purchasePrice: Number(p.purchasePrice),
        sellingPrice: Number(p.sellingPrice),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      quotations: mappedQuotations,
      salesOrders: mappedOrders,
      invoices: mappedInvoices,
      payments: mappedPayments,
      suppliers: mappedSuppliers,
      purchaseOrders: mappedPOs,
      goodsReceipts: grnRows
        .filter((gr) => canAccessBranch(user, gr.branchId))
        .map((gr) => ({
          ...gr,
          branchName: branchMap.get(gr.branchId),
          supplierName: supplierMap.get(gr.supplierId),
          createdAt: gr.createdAt.toISOString(),
        })),
      supplierPayments: mappedSupPays,
      inventory: invStockRows
        .filter((r) => canAccessBranch(user, r.branchId))
        .map((r) => {
          const p = productMap.get(r.productId);
          return {
            ...r,
            productName: p?.name || '',
            productSku: p?.sku || '',
            branchName: branchMap.get(r.branchId),
            availableQuantity: Math.max(0, r.quantityOnHand - r.reservedQuantity),
            lowStockLevel: p?.lowStockLevel ?? 2,
            updatedAt: r.updatedAt.toISOString(),
          };
        }),
      inventoryMovements: invMoveRows
        .filter((m) => canAccessBranch(user, m.branchId))
        .map((m) => ({
          ...m,
          productName: productMap.get(m.productId)?.name || '',
          branchName: branchMap.get(m.branchId),
          createdAt: m.createdAt.toISOString(),
        })),
      deliveries: deliveryRows
        .filter((d) => canAccessBranch(user, d.branchId))
        .map((d) => ({
          ...d,
          deliveryCharges: Number(d.deliveryCharges),
          branchName: branchMap.get(d.branchId),
          customerName: customerMap.get(d.customerId),
          salesOrderNumber: orderMap.get(d.salesOrderId),
          createdAt: d.createdAt.toISOString(),
        })),
      serviceRequests: srRows
        .filter((sr) => canAccessBranch(user, sr.branchId))
        .map((sr) => ({
          ...sr,
          branchName: branchMap.get(sr.branchId),
          customerName: customerMap.get(sr.customerId),
          visits: svRows
            .filter((v) => v.serviceRequestId === sr.id)
            .map((v) => ({
              ...v,
              labourCharges: Number(v.labourCharges),
              transportCharges: Number(v.transportCharges),
              serviceCharges: Number(v.serviceCharges),
              nextMaintenanceDate: v.nextMaintenanceDate || '',
              createdAt: v.createdAt.toISOString(),
            })),
          createdAt: sr.createdAt.toISOString(),
          updatedAt: sr.updatedAt.toISOString(),
        })),
      warranties: warrantyRows.map((w) => ({
        ...w,
        customerName: customerMap.get(w.customerId),
        salesOrderNumber: w.salesOrderId ? orderMap.get(w.salesOrderId) : undefined,
        createdAt: w.createdAt.toISOString(),
      })),
      expenses: expenseRows
        .filter((e) => canAccessBranch(user, e.branchId))
        .map((e) => ({
          ...e,
          amount: Number(e.amount),
          branchName: branchMap.get(e.branchId),
          relatedSalesOrderNumber: e.relatedSalesOrderId
            ? orderMap.get(e.relatedSalesOrderId)
            : undefined,
          createdAt: e.createdAt.toISOString(),
        })),
      auditLogs: auditRows.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
      settings: appSettings,
    });
  } catch (err: any) {
    console.error('Bootstrap error:', err);
    return res.status(500).json({ error: 'Failed to load workspace data' });
  }
});

// --- CRM: CUSTOMERS ---
apiRouter.post('/customers', requirePermission('crm.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Customer name is required' });
    const [created] = await db
      .insert(customers)
      .values({
        workspace: ws,
        customerType: req.body?.customerType === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'COMPANY',
        name,
        contactPerson: String(req.body?.contactPerson || '').trim(),
        phone: String(req.body?.phone || '').trim(),
        whatsapp: String(req.body?.whatsapp || '').trim(),
        email: String(req.body?.email || '').trim(),
        ntn: String(req.body?.ntn || '').trim(),
        strn: String(req.body?.strn || '').trim(),
        billingAddress: String(req.body?.billingAddress || '').trim(),
        deliveryAddress: String(req.body?.deliveryAddress || '').trim(),
        city: String(req.body?.city || '').trim(),
        category: String(req.body?.category || 'General').trim(),
        assignedUserId: req.body?.assignedUserId ? Number(req.body.assignedUserId) : user.id,
        notes: String(req.body?.notes || '').trim(),
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
      })
      .returning();
    await writeAudit(db, ws, user, 'CUSTOMER_CREATED', 'CUSTOMER', created.id, `Created customer ${name}`);
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create customer' });
  }
});

apiRouter.put('/customers/:id', requirePermission('crm.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [updated] = await db
      .update(customers)
      .set({
        name: req.body?.name ? String(req.body.name).trim() : undefined,
        customerType: req.body?.customerType,
        contactPerson: req.body?.contactPerson,
        phone: req.body?.phone,
        whatsapp: req.body?.whatsapp,
        email: req.body?.email,
        ntn: req.body?.ntn,
        strn: req.body?.strn,
        billingAddress: req.body?.billingAddress,
        deliveryAddress: req.body?.deliveryAddress,
        city: req.body?.city,
        category: req.body?.category,
        notes: req.body?.notes,
        updatedAt: new Date(),
      })
      .where(and(eq(customers.id, id), eq(customers.workspace, ws)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Customer not found' });
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update customer' });
  }
});

apiRouter.delete('/customers/:id', requirePermission('crm.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [q] = await db.select({ id: quotations.id }).from(quotations).where(eq(quotations.customerId, id)).limit(1);
    const [o] = await db.select({ id: salesOrders.id }).from(salesOrders).where(eq(salesOrders.customerId, id)).limit(1);
    const [i] = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.customerId, id)).limit(1);
    if (q || o || i) {
      return res.status(409).json({ error: 'Cannot delete customer with linked quotations, orders, or invoices' });
    }
    await db.delete(customers).where(and(eq(customers.id, id), eq(customers.workspace, ws)));
    await writeAudit(db, ws, user, 'CUSTOMER_DELETED', 'CUSTOMER', id, `Deleted customer #${id}`);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to delete customer' });
  }
});

// --- CRM: LEADS ---
apiRouter.post('/leads', requirePermission('crm.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Lead title is required' });
    const [created] = await db
      .insert(leads)
      .values({
        workspace: ws,
        branchId,
        title,
        companyName: String(req.body?.companyName || '').trim(),
        contactPerson: String(req.body?.contactPerson || '').trim(),
        phone: String(req.body?.phone || '').trim(),
        whatsapp: String(req.body?.whatsapp || '').trim(),
        email: String(req.body?.email || '').trim(),
        city: String(req.body?.city || '').trim(),
        source: String(req.body?.source || 'Direct').trim(),
        requirementDetails: String(req.body?.requirementDetails || '').trim(),
        assignedUserId: req.body?.assignedUserId ? Number(req.body.assignedUserId) : user.id,
        followUpDate: req.body?.followUpDate || getLocalPakistanDate(),
        status: req.body?.status || 'NEW',
        notes: String(req.body?.notes || '').trim(),
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create lead' });
  }
});

apiRouter.put('/leads/:id', requirePermission('crm.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [existing] = await db.select().from(leads).where(and(eq(leads.id, id), eq(leads.workspace, ws))).limit(1);
    if (!existing) return res.status(404).json({ error: 'Lead not found' });
    if (!canAccessBranch(user, existing.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const [updated] = await db
      .update(leads)
      .set({
        title: req.body?.title ?? existing.title,
        status: req.body?.status ?? existing.status,
        followUpDate: req.body?.followUpDate ?? existing.followUpDate,
        notes: req.body?.notes ?? existing.notes,
        requirementDetails: req.body?.requirementDetails ?? existing.requirementDetails,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, id))
      .returning();
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update lead' });
  }
});

apiRouter.post('/leads/:id/convert', requirePermission('crm.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const result = await db.transaction(async (tx) => {
      const [lead] = await tx.select().from(leads).where(and(eq(leads.id, id), eq(leads.workspace, ws))).limit(1);
      if (!lead) throw new Error('Lead not found');
      if (!canAccessBranch(user, lead.branchId)) throw new Error('Branch access denied');

      if (lead.convertedCustomerId) {
        const [existingCust] = await tx.select().from(customers).where(eq(customers.id, lead.convertedCustomerId)).limit(1);
        if (existingCust) return { lead, customer: existingCust, createdNew: false };
      }

      const allCusts = await tx.select().from(customers).where(eq(customers.workspace, ws));
      const targetName = (lead.companyName || lead.contactPerson || lead.title).trim().toLowerCase();
      const matched = allCusts.find(
        (c) =>
          c.name.trim().toLowerCase() === targetName ||
          (lead.phone && c.phone && c.phone.replace(/\D/g, '') === lead.phone.replace(/\D/g, '')) ||
          (lead.email && c.email && c.email.trim().toLowerCase() === lead.email.trim().toLowerCase())
      );

      let customer = matched;
      let createdNew = false;
      if (!customer) {
        const [inserted] = await tx
          .insert(customers)
          .values({
            workspace: ws,
            customerType: lead.companyName ? 'COMPANY' : 'INDIVIDUAL',
            name: (lead.companyName || lead.contactPerson || lead.title).trim(),
            contactPerson: lead.contactPerson,
            phone: lead.phone,
            whatsapp: lead.whatsapp || lead.phone,
            email: lead.email,
            city: lead.city,
            billingAddress: lead.city,
            deliveryAddress: lead.city,
            category: 'Lead Converted',
            assignedUserId: lead.assignedUserId ?? user.id,
            notes: lead.requirementDetails,
          })
          .returning();
        customer = inserted;
        createdNew = true;
      }

      const [updatedLead] = await tx
        .update(leads)
        .set({ convertedCustomerId: customer.id, status: 'WON', updatedAt: new Date() })
        .where(eq(leads.id, lead.id))
        .returning();

      await writeAudit(tx, ws, user, 'LEAD_CONVERTED', 'LEAD', lead.id, `Converted lead "${lead.title}" to ${customer.name}`);
      return { lead: updatedLead, customer, createdNew };
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to convert lead' });
  }
});

// --- PRODUCTS, CATEGORIES & BRANDS ---
apiRouter.post('/product-categories', requirePermission('products.manage'), async (req: AuthedRequest, res) => {
  try {
    const ws = req.authUser!.workspace || 'real';
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Category name required' });
    const [created] = await db
      .insert(productCategories)
      .values({
        workspace: ws,
        name,
        description: String(req.body?.description || '').trim(),
        defaultSpecKeys: Array.isArray(req.body?.defaultSpecKeys) ? req.body.defaultSpecKeys : [],
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to create category' });
  }
});

apiRouter.post('/product-brands', requirePermission('products.manage'), async (req: AuthedRequest, res) => {
  try {
    const ws = req.authUser!.workspace || 'real';
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Brand name required' });
    const [created] = await db
      .insert(productBrands)
      .values({
        workspace: ws,
        name,
        manufacturer: String(req.body?.manufacturer || '').trim(),
        country: String(req.body?.country || '').trim(),
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to create brand' });
  }
});

apiRouter.post('/products', requirePermission('products.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const name = String(req.body?.name || '').trim();
    const sku = String(req.body?.sku || '').trim();
    if (!name || !sku) return res.status(400).json({ error: 'Product name and SKU are required' });
    const [created] = await db
      .insert(products)
      .values({
        workspace: ws,
        sku,
        name,
        modelNumber: String(req.body?.modelNumber || '').trim(),
        categoryId: req.body?.categoryId ? Number(req.body.categoryId) : null,
        categoryName: String(req.body?.categoryName || 'Industrial Equipment'),
        brandId: req.body?.brandId ? Number(req.body.brandId) : null,
        brandName: String(req.body?.brandName || ''),
        manufacturer: String(req.body?.manufacturer || '').trim(),
        description: String(req.body?.description || '').trim(),
        specifications: Array.isArray(req.body?.specifications) ? req.body.specifications : [],
        purchasePrice: String(roundMoney(Math.max(0, Number(req.body?.purchasePrice) || 0))),
        sellingPrice: String(roundMoney(Math.max(0, Number(req.body?.sellingPrice) || 0))),
        warrantyMonths: Math.max(0, Number(req.body?.warrantyMonths) || 0),
        unit: String(req.body?.unit || 'Unit'),
        isService: Boolean(req.body?.isService),
        trackInventory: req.body?.isService ? false : req.body?.trackInventory !== false,
        lowStockLevel: Math.max(0, Number(req.body?.lowStockLevel) || 2),
        isActive: req.body?.isActive !== false,
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create product' });
  }
});

apiRouter.put('/products/:id', requirePermission('products.manage'), async (req: AuthedRequest, res) => {
  try {
    const ws = req.authUser!.workspace || 'real';
    const id = Number(req.params.id);
    const [updated] = await db
      .update(products)
      .set({
        name: req.body?.name,
        modelNumber: req.body?.modelNumber,
        categoryId: req.body?.categoryId ?? undefined,
        categoryName: req.body?.categoryName,
        brandId: req.body?.brandId ?? undefined,
        brandName: req.body?.brandName,
        manufacturer: req.body?.manufacturer,
        description: req.body?.description,
        specifications: req.body?.specifications,
        purchasePrice:
          req.body?.purchasePrice !== undefined ? String(roundMoney(Number(req.body.purchasePrice))) : undefined,
        sellingPrice:
          req.body?.sellingPrice !== undefined ? String(roundMoney(Number(req.body.sellingPrice))) : undefined,
        warrantyMonths: req.body?.warrantyMonths,
        unit: req.body?.unit,
        isService: req.body?.isService,
        trackInventory: req.body?.isService ? false : req.body?.trackInventory,
        lowStockLevel: req.body?.lowStockLevel,
        isActive: req.body?.isActive,
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), eq(products.workspace, ws)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Product not found' });
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update product' });
  }
});

// --- QUOTATIONS & VERSION HISTORY ---
apiRouter.post('/quotations', requirePermission('quotations.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const rawItems = (req.body?.items || []) as DocumentLineItem[];
    if (rawItems.length === 0) return res.status(400).json({ error: 'At least one item is required' });

    const result = await db.transaction(async (tx) => {
      const appSettings = await getWorkspaceSettings(ws);
      const existingNums = (await tx.select({ n: quotations.quotationNumber }).from(quotations).where(eq(quotations.workspace, ws))).map((r) => r.n);
      const quotationNumber = generateSequentialDocNumber(appSettings.quotationPrefix || 'QT', existingNums);
      const items = rawItems.map((it, i) => ({
        ...it,
        id: it.id || `qi-${Date.now()}-${i}`,
        lineTotal: calculateLineTotal(it.quantity, it.unitPrice, it.discountPercent || 0),
      }));
      const totals = calculateDocumentTotals({
        items,
        discountAmount: req.body?.discountAmount,
        taxRate: req.body?.taxRate,
        transportCharges: req.body?.transportCharges,
        installationCharges: req.body?.installationCharges,
        serviceCharges: req.body?.serviceCharges,
      });

      const [qt] = await tx
        .insert(quotations)
        .values({
          workspace: ws,
          quotationNumber,
          branchId,
          customerId: Number(req.body.customerId),
          leadId: req.body?.leadId ? Number(req.body.leadId) : null,
          assignedUserId: user.id,
          quotationDate: req.body?.quotationDate || getLocalPakistanDate(),
          validUntil: req.body?.validUntil || getLocalPakistanDate(),
          status: req.body?.status || 'DRAFT',
          currentVersionNumber: 1,
          notes: String(req.body?.notes || ''),
        })
        .returning();

      await tx.insert(quotationVersions).values({
        workspace: ws,
        quotationId: qt.id,
        versionNumber: 1,
        revisionNote: 'Original quotation',
        revisedByUserId: user.id,
        revisedByName: user.name || user.email,
        revisedAt: getLocalPakistanDate(),
        items,
        subtotal: String(totals.subtotal),
        discountAmount: String(totals.discountAmount),
        taxName: String(req.body?.taxName || appSettings.defaultTaxName),
        taxRate: String(Number(req.body?.taxRate) || 0),
        taxAmount: String(totals.taxAmount),
        transportCharges: String(totals.transportCharges),
        installationCharges: String(totals.installationCharges),
        serviceCharges: String(totals.serviceCharges),
        grandTotal: String(totals.grandTotal),
        deliveryTimeline: String(req.body?.deliveryTimeline || ''),
        paymentTerms: String(req.body?.paymentTerms || ''),
        validUntil: req.body?.validUntil || getLocalPakistanDate(),
        termsAndConditions: String(req.body?.termsAndConditions || appSettings.defaultTermsAndConditions),
        isLocked: false,
      });

      await writeAudit(tx, ws, user, 'QUOTATION_CREATED', 'QUOTATION', quotationNumber, `Created ${quotationNumber} (v1)`);
      return qt;
    });
    return res.status(201).json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create quotation' });
  }
});

apiRouter.post('/quotations/:id/revisions', requirePermission('quotations.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const result = await db.transaction(async (tx) => {
      const [qt] = await tx.select().from(quotations).where(and(eq(quotations.id, id), eq(quotations.workspace, ws))).limit(1);
      if (!qt) throw new Error('Quotation not found');
      if (!canAccessBranch(user, qt.branchId)) throw new Error('Branch access denied');
      if (qt.status === 'ACCEPTED' || qt.status === 'CONVERTED') {
        throw new Error('Cannot revise an accepted or converted quotation');
      }

      await tx.update(quotationVersions).set({ isLocked: true }).where(eq(quotationVersions.quotationId, qt.id));
      const rawItems = (req.body?.items || []) as DocumentLineItem[];
      if (rawItems.length === 0) throw new Error('Revision requires at least one item');
      const items = rawItems.map((it, i) => ({
        ...it,
        id: it.id || `qr-${Date.now()}-${i}`,
        lineTotal: calculateLineTotal(it.quantity, it.unitPrice, it.discountPercent || 0),
      }));
      const totals = calculateDocumentTotals({
        items,
        discountAmount: req.body?.discountAmount,
        taxRate: req.body?.taxRate,
        transportCharges: req.body?.transportCharges,
        installationCharges: req.body?.installationCharges,
        serviceCharges: req.body?.serviceCharges,
      });
      const nextVer = qt.currentVersionNumber + 1;
      await tx.insert(quotationVersions).values({
        workspace: ws,
        quotationId: qt.id,
        versionNumber: nextVer,
        revisionNote: String(req.body?.revisionNote || `Revision v${nextVer}`),
        revisedByUserId: user.id,
        revisedByName: user.name || user.email,
        revisedAt: getLocalPakistanDate(),
        items,
        subtotal: String(totals.subtotal),
        discountAmount: String(totals.discountAmount),
        taxName: String(req.body?.taxName || 'GST'),
        taxRate: String(Number(req.body?.taxRate) || 0),
        taxAmount: String(totals.taxAmount),
        transportCharges: String(totals.transportCharges),
        installationCharges: String(totals.installationCharges),
        serviceCharges: String(totals.serviceCharges),
        grandTotal: String(totals.grandTotal),
        deliveryTimeline: String(req.body?.deliveryTimeline || ''),
        paymentTerms: String(req.body?.paymentTerms || ''),
        validUntil: req.body?.validUntil || qt.validUntil,
        termsAndConditions: String(req.body?.termsAndConditions || ''),
        isLocked: false,
      });
      const [updated] = await tx
        .update(quotations)
        .set({
          currentVersionNumber: nextVer,
          validUntil: req.body?.validUntil || qt.validUntil,
          status: qt.status === 'SENT' ? 'UNDER_NEGOTIATION' : qt.status,
          updatedAt: new Date(),
        })
        .where(eq(quotations.id, qt.id))
        .returning();
      await writeAudit(tx, ws, user, 'QUOTATION_REVISED', 'QUOTATION', qt.quotationNumber, `Created v${nextVer}`);
      return updated;
    });
    return res.status(201).json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create revision' });
  }
});

apiRouter.patch('/quotations/:id/status', requirePermission('quotations.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const nextStatus = String(req.body?.status || '') as QuotationStatus;
    const [qt] = await db.select().from(quotations).where(and(eq(quotations.id, id), eq(quotations.workspace, ws))).limit(1);
    if (!qt) return res.status(404).json({ error: 'Quotation not found' });
    if (!canAccessBranch(user, qt.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    if (!canTransitionQuotation(qt.status as QuotationStatus, nextStatus)) {
      return res.status(400).json({ error: `Invalid transition from ${qt.status} to ${nextStatus}` });
    }
    const [updated] = await db
      .update(quotations)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(quotations.id, id))
      .returning();
    if (nextStatus === 'ACCEPTED' || nextStatus === 'CONVERTED') {
      await db.update(quotationVersions).set({ isLocked: true }).where(eq(quotationVersions.quotationId, id));
    }
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update quotation status' });
  }
});

apiRouter.post('/quotations/:id/convert', requirePermission('sales_orders.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const order = await db.transaction(async (tx) => {
      const [qt] = await tx.select().from(quotations).where(and(eq(quotations.id, id), eq(quotations.workspace, ws))).limit(1);
      if (!qt) throw new Error('Quotation not found');
      if (!canAccessBranch(user, qt.branchId)) throw new Error('Branch access denied');
      if (qt.convertedOrderId || qt.status === 'CONVERTED') {
        throw new Error('Quotation has already been converted to a Sales Order');
      }
      if (qt.status !== 'ACCEPTED') {
        throw new Error('Only ACCEPTED quotations can be converted');
      }
      const [ver] = await tx
        .select()
        .from(quotationVersions)
        .where(and(eq(quotationVersions.quotationId, qt.id), eq(quotationVersions.versionNumber, qt.currentVersionNumber)))
        .limit(1);
      if (!ver) throw new Error('Quotation version missing');

      const [cust] = await tx.select().from(customers).where(eq(customers.id, qt.customerId)).limit(1);
      const appSettings = await getWorkspaceSettings(ws);
      const existingOrderNums = (await tx.select({ n: salesOrders.orderNumber }).from(salesOrders).where(eq(salesOrders.workspace, ws))).map((r) => r.n);
      const orderNumber = generateSequentialDocNumber(appSettings.salesOrderPrefix || 'SO', existingOrderNums);

      const [created] = await tx
        .insert(salesOrders)
        .values({
          workspace: ws,
          orderNumber,
          branchId: qt.branchId,
          customerId: qt.customerId,
          sourceQuotationId: qt.id,
          sourceQuotationVersion: ver.versionNumber,
          orderDate: getLocalPakistanDate(),
          expectedDeliveryDate: req.body?.expectedDeliveryDate || getLocalPakistanDate(),
          deliveryLocation: cust?.deliveryAddress || cust?.billingAddress || cust?.city || '',
          paymentTerms: ver.paymentTerms,
          assignedUserId: qt.assignedUserId ?? user.id,
          status: 'CONFIRMED',
          items: ver.items,
          subtotal: ver.subtotal,
          discountAmount: ver.discountAmount,
          taxName: ver.taxName,
          taxRate: ver.taxRate,
          taxAmount: ver.taxAmount,
          transportCharges: ver.transportCharges,
          installationCharges: ver.installationCharges,
          serviceCharges: ver.serviceCharges,
          grandTotal: ver.grandTotal,
          notes: qt.notes,
        })
        .returning();

      await tx
        .update(quotations)
        .set({ status: 'CONVERTED', convertedOrderId: created.id, updatedAt: new Date() })
        .where(eq(quotations.id, qt.id));
      await tx.update(quotationVersions).set({ isLocked: true }).where(eq(quotationVersions.quotationId, qt.id));
      await writeAudit(tx, ws, user, 'QUOTATION_CONVERTED', 'SALES_ORDER', orderNumber, `Converted ${qt.quotationNumber} v${ver.versionNumber}`);
      return created;
    });
    return res.status(201).json(order);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to convert quotation' });
  }
});

// --- SALES ORDERS ---
apiRouter.patch('/sales-orders/:id/status', requirePermission('sales_orders.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const nextStatus = String(req.body?.status || '') as SalesOrderStatus;
    const [ord] = await db.select().from(salesOrders).where(and(eq(salesOrders.id, id), eq(salesOrders.workspace, ws))).limit(1);
    if (!ord) return res.status(404).json({ error: 'Sales order not found' });
    if (!canAccessBranch(user, ord.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    if (!canTransitionSalesOrder(ord.status as SalesOrderStatus, nextStatus)) {
      return res.status(400).json({ error: `Invalid order transition from ${ord.status} to ${nextStatus}` });
    }
    const [updated] = await db
      .update(salesOrders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(salesOrders.id, id))
      .returning();
    await writeAudit(db, ws, user, 'ORDER_STATUS', 'SALES_ORDER', ord.orderNumber, `Status -> ${nextStatus}`);
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update sales order' });
  }
});

// --- INVOICES & PAYMENTS ---
apiRouter.post('/invoices', requirePermission('invoices.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const rawItems = (req.body?.items || []) as DocumentLineItem[];
    if (rawItems.length === 0) return res.status(400).json({ error: 'Invoice requires at least one line item' });

    const created = await db.transaction(async (tx) => {
      const appSettings = await getWorkspaceSettings(ws);
      const existingNums = (await tx.select({ n: invoices.invoiceNumber }).from(invoices).where(eq(invoices.workspace, ws))).map((r) => r.n);
      const invoiceNumber = generateSequentialDocNumber(appSettings.invoicePrefix || 'INV', existingNums);
      const items = rawItems.map((it, i) => ({
        ...it,
        id: it.id || `ii-${Date.now()}-${i}`,
        lineTotal: calculateLineTotal(it.quantity, it.unitPrice, it.discountPercent || 0),
      }));
      const totals = calculateDocumentTotals({
        items,
        discountAmount: req.body?.discountAmount,
        taxRate: req.body?.taxRate,
        transportCharges: req.body?.transportCharges,
        installationCharges: req.body?.installationCharges,
        serviceCharges: req.body?.serviceCharges,
      });
      const [inv] = await tx
        .insert(invoices)
        .values({
          workspace: ws,
          invoiceNumber,
          branchId,
          customerId: Number(req.body.customerId),
          salesOrderId: req.body?.salesOrderId ? Number(req.body.salesOrderId) : null,
          invoiceDate: req.body?.invoiceDate || getLocalPakistanDate(),
          dueDate: req.body?.dueDate || getLocalPakistanDate(),
          status: req.body?.issueImmediately === false ? 'DRAFT' : 'ISSUED',
          items,
          subtotal: String(totals.subtotal),
          discountAmount: String(totals.discountAmount),
          taxName: String(req.body?.taxName || appSettings.defaultTaxName),
          taxRate: String(Number(req.body?.taxRate) || 0),
          taxAmount: String(totals.taxAmount),
          transportCharges: String(totals.transportCharges),
          installationCharges: String(totals.installationCharges),
          serviceCharges: String(totals.serviceCharges),
          adjustmentsTotal: '0.00',
          adjustments: [],
          grandTotal: String(totals.grandTotal),
          paymentTerms: String(req.body?.paymentTerms || ''),
          notes: String(req.body?.notes || ''),
        })
        .returning();
      await writeAudit(tx, ws, user, 'INVOICE_CREATED', 'INVOICE', invoiceNumber, `Created ${invoiceNumber}`);
      return inv;
    });
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create invoice' });
  }
});

apiRouter.post('/invoices/:id/issue', requirePermission('invoices.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [inv] = await db.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.workspace, ws))).limit(1);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    if (!canAccessBranch(user, inv.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    if (inv.status !== 'DRAFT') return res.status(400).json({ error: 'Only draft invoices can be issued' });
    const [updated] = await db.update(invoices).set({ status: 'ISSUED', updatedAt: new Date() }).where(eq(invoices.id, id)).returning();
    await writeAudit(db, ws, user, 'INVOICE_ISSUED', 'INVOICE', inv.invoiceNumber, `Issued ${inv.invoiceNumber}`);
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to issue invoice' });
  }
});

apiRouter.post('/invoices/:id/adjustments', requirePermission('invoices.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    const type = req.body?.type as InvoiceAdjustment['type'];
    if (!reason) return res.status(400).json({ error: 'Adjustment reason is required' });
    const updated = await db.transaction(async (tx) => {
      const [inv] = await tx.select().from(invoices).where(and(eq(invoices.id, id), eq(invoices.workspace, ws))).limit(1);
      if (!inv) throw new Error('Invoice not found');
      if (!canAccessBranch(user, inv.branchId)) throw new Error('Branch access denied');
      if (inv.status === 'CANCELLED') throw new Error('Cannot adjust cancelled invoice');
      const signedAmount =
        type === 'CREDIT_NOTE'
          ? -Math.abs(roundMoney(Number(req.body?.amount)))
          : roundMoney(Number(req.body?.amount));
      const existingAdjs = (inv.adjustments as InvoiceAdjustment[]) || [];
      const nextAdjs: InvoiceAdjustment[] = [
        ...existingAdjs,
        {
          id: `ADJ-${Date.now()}`,
          date: getLocalPakistanDate(),
          type,
          amount: signedAmount,
          reason,
          createdBy: user.name || user.email,
        },
      ];
      const adjustmentsTotal = roundMoney(nextAdjs.reduce((s, a) => s + a.amount, 0));
      const recalculated = calculateDocumentTotals({
        items: (inv.items as DocumentLineItem[]) || [],
        discountAmount: Number(inv.discountAmount),
        taxRate: Number(inv.taxRate),
        transportCharges: Number(inv.transportCharges),
        installationCharges: Number(inv.installationCharges),
        serviceCharges: Number(inv.serviceCharges),
        adjustmentsTotal,
      });
      const [saved] = await tx
        .update(invoices)
        .set({
          adjustments: nextAdjs,
          adjustmentsTotal: String(adjustmentsTotal),
          grandTotal: String(recalculated.grandTotal),
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, id))
        .returning();
      await writeAudit(tx, ws, user, 'INVOICE_ADJUSTED', 'INVOICE', inv.invoiceNumber, `${type} (${signedAmount}): ${reason}`);
      return saved;
    });
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to adjust invoice' });
  }
});

apiRouter.post('/payments', requirePermission('payments.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const invoiceId = Number(req.body?.invoiceId);
    const amount = roundMoney(Number(req.body?.amount));
    if (amount <= 0) return res.status(400).json({ error: 'Payment amount must be positive' });

    const result = await db.transaction(async (tx) => {
      const [inv] = await tx.select().from(invoices).where(and(eq(invoices.id, invoiceId), eq(invoices.workspace, ws))).limit(1);
      if (!inv) throw new Error('Invoice not found');
      if (!canAccessBranch(user, inv.branchId)) throw new Error('Branch access denied');
      if (inv.status === 'DRAFT' || inv.status === 'CANCELLED') {
        throw new Error('Payments can only be recorded against issued invoices');
      }
      const existingPays = await tx.select().from(payments).where(eq(payments.invoiceId, inv.id));
      const paidSoFar = roundMoney(
        existingPays.filter((p) => !p.isVoided).reduce((s, p) => s + Number(p.amount), 0)
      );
      const remaining = roundMoney(Number(inv.grandTotal) - paidSoFar);
      if (amount > remaining + 0.01) {
        throw new Error(`Payment (${amount}) exceeds remaining balance (${remaining})`);
      }

      const appSettings = await getWorkspaceSettings(ws);
      const existingReceipts = (await tx.select({ n: payments.receiptNumber }).from(payments).where(eq(payments.workspace, ws))).map((r) => r.n);
      const receiptNumber = generateSequentialDocNumber(appSettings.paymentReceiptPrefix || 'RCP', existingReceipts);

      const [payment] = await tx
        .insert(payments)
        .values({
          workspace: ws,
          receiptNumber,
          branchId: inv.branchId,
          invoiceId: inv.id,
          customerId: inv.customerId,
          paymentDate: req.body?.paymentDate || getLocalPakistanDate(),
          amount: String(amount),
          paymentMethod: String(req.body?.paymentMethod || 'Bank Transfer'),
          transactionRef: String(req.body?.transactionRef || '').trim(),
          notes: String(req.body?.notes || '').trim(),
          isVoided: false,
          recordedByName: user.name || user.email,
        })
        .returning();

      const nextPaid = roundMoney(paidSoFar + amount);
      const nextStatus = nextPaid >= Number(inv.grandTotal) - 0.01 ? 'PAID' : 'PARTIALLY_PAID';
      const [updatedInv] = await tx
        .update(invoices)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(invoices.id, inv.id))
        .returning();

      await writeAudit(tx, ws, user, 'PAYMENT_RECORDED', 'PAYMENT', receiptNumber, `Recorded ${amount} against ${inv.invoiceNumber}`);
      return { payment, invoice: updatedInv };
    });
    return res.status(201).json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to record payment' });
  }
});

// --- PROCUREMENT: SUPPLIERS, POs, GOODS RECEIPTS ---
apiRouter.post('/suppliers', requirePermission('suppliers.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Supplier name required' });
    const [created] = await db
      .insert(suppliers)
      .values({
        workspace: ws,
        name,
        contactPerson: String(req.body?.contactPerson || '').trim(),
        phone: String(req.body?.phone || '').trim(),
        email: String(req.body?.email || '').trim(),
        address: String(req.body?.address || '').trim(),
        city: String(req.body?.city || '').trim(),
        openingBalance: String(roundMoney(Math.max(0, Number(req.body?.openingBalance) || 0))),
        notes: String(req.body?.notes || '').trim(),
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create supplier' });
  }
});

apiRouter.post('/purchase-orders', requirePermission('purchases.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const rawItems = (req.body?.items || []) as Array<any>;
    if (rawItems.length === 0) return res.status(400).json({ error: 'Purchase order requires items' });

    const created = await db.transaction(async (tx) => {
      const appSettings = await getWorkspaceSettings(ws);
      const existingPOs = (await tx.select({ n: purchaseOrders.poNumber }).from(purchaseOrders).where(eq(purchaseOrders.workspace, ws))).map((r) => r.n);
      const poNumber = generateSequentialDocNumber(appSettings.purchaseOrderPrefix || 'PO', existingPOs);
      const items: PurchaseOrderItem[] = rawItems.map((it, i) => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const unitCost = roundMoney(Math.max(0, Number(it.unitCost) || 0));
        return {
          id: `poi-${Date.now()}-${i}`,
          productId: it.productId ? Number(it.productId) : null,
          sku: it.sku,
          description: String(it.description || ''),
          unit: String(it.unit || 'Unit'),
          quantity: qty,
          receivedQuantity: 0,
          unitCost,
          lineTotal: roundMoney(qty * unitCost),
        };
      });
      const subtotal = roundMoney(items.reduce((s, i) => s + i.lineTotal, 0));
      const taxAmount = roundMoney(Math.max(0, Number(req.body?.taxAmount) || 0));
      const freightCharges = roundMoney(Math.max(0, Number(req.body?.freightCharges) || 0));
      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          workspace: ws,
          poNumber,
          branchId,
          supplierId: Number(req.body.supplierId),
          relatedSalesOrderId: req.body?.relatedSalesOrderId ? Number(req.body.relatedSalesOrderId) : null,
          purchaseDate: req.body?.purchaseDate || getLocalPakistanDate(),
          expectedDeliveryDate: req.body?.expectedDeliveryDate || getLocalPakistanDate(),
          paymentTerms: String(req.body?.paymentTerms || ''),
          status: req.body?.status || 'CONFIRMED',
          items,
          subtotal: String(subtotal),
          taxAmount: String(taxAmount),
          freightCharges: String(freightCharges),
          grandTotal: String(roundMoney(subtotal + taxAmount + freightCharges)),
          notes: String(req.body?.notes || ''),
        })
        .returning();
      await writeAudit(tx, ws, user, 'PO_CREATED', 'PURCHASE_ORDER', poNumber, `Created ${poNumber}`);
      return po;
    });
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create purchase order' });
  }
});

apiRouter.patch('/purchase-orders/:id/status', requirePermission('purchases.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const nextStatus = req.body?.status;
    const [po] = await db.select().from(purchaseOrders).where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.workspace, ws))).limit(1);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (!canAccessBranch(user, po.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    if (!canTransitionPurchaseOrder(po.status as any, nextStatus)) {
      return res.status(400).json({ error: `Invalid PO transition from ${po.status} to ${nextStatus}` });
    }
    const [updated] = await db.update(purchaseOrders).set({ status: nextStatus, updatedAt: new Date() }).where(eq(purchaseOrders.id, id)).returning();
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update purchase order' });
  }
});

async function applyDbStockDelta(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  ws: string,
  user: SessionPayload,
  appSettings: AppSettings,
  params: {
    productId: number;
    branchId: number;
    delta: number;
    movementType: string;
    referenceType: string;
    referenceId: number | null;
    serialNumbers?: string[];
    notes: string;
  }
) {
  const [prod] = await tx.select().from(products).where(eq(products.id, params.productId)).limit(1);
  if (!prod || prod.isService) return;

  const [existing] = await tx
    .select()
    .from(inventoryStock)
    .where(
      and(
        eq(inventoryStock.workspace, ws),
        eq(inventoryStock.productId, params.productId),
        eq(inventoryStock.branchId, params.branchId)
      )
    )
    .limit(1);

  const curQty = existing?.quantityOnHand ?? 0;
  const curRes = existing?.reservedQuantity ?? 0;
  let nextQty = curQty;
  let nextRes = curRes;
  let serials = existing?.serialNumbers ?? [];

  if (params.movementType === 'RESERVATION') {
    nextRes = curRes + params.delta;
    if (nextRes > curQty && !appSettings.allowNegativeStock) {
      throw new Error(`Insufficient stock to reserve for ${prod.name}`);
    }
  } else if (params.movementType === 'RELEASE_RESERVATION') {
    nextRes = Math.max(0, curRes - Math.abs(params.delta));
  } else {
    nextQty = curQty + params.delta;
    if (nextQty < 0 && !appSettings.allowNegativeStock) {
      throw new Error(`Insufficient stock for ${prod.name} (On hand: ${curQty})`);
    }
    if (params.serialNumbers && params.serialNumbers.length > 0) {
      if (params.delta > 0) {
        serials = Array.from(new Set([...serials, ...params.serialNumbers]));
      } else {
        const remove = new Set(params.serialNumbers);
        serials = serials.filter((s) => !remove.has(s));
      }
    }
  }

  if (existing) {
    await tx
      .update(inventoryStock)
      .set({ quantityOnHand: nextQty, reservedQuantity: nextRes, serialNumbers: serials, updatedAt: new Date() })
      .where(eq(inventoryStock.id, existing.id));
  } else {
    await tx.insert(inventoryStock).values({
      workspace: ws,
      productId: params.productId,
      branchId: params.branchId,
      quantityOnHand: nextQty,
      reservedQuantity: nextRes,
      serialNumbers: serials,
    });
  }

  await tx.insert(inventoryMovements).values({
    workspace: ws,
    productId: params.productId,
    branchId: params.branchId,
    movementType: params.movementType,
    quantity: params.delta,
    balanceAfter: nextQty,
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    serialNumbers: params.serialNumbers || [],
    notes: params.notes,
    createdByName: user.name || user.email,
  });
}

apiRouter.post('/goods-receipts', requirePermission('purchases.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const purchaseOrderId = Number(req.body?.purchaseOrderId);
    const result = await db.transaction(async (tx) => {
      const [po] = await tx.select().from(purchaseOrders).where(and(eq(purchaseOrders.id, purchaseOrderId), eq(purchaseOrders.workspace, ws))).limit(1);
      if (!po) throw new Error('Purchase order not found');
      if (!canAccessBranch(user, po.branchId)) throw new Error('Branch access denied');
      if (po.status === 'CANCELLED' || po.status === 'RECEIVED') {
        throw new Error(`Cannot receive goods against ${po.status} PO`);
      }

      const appSettings = await getWorkspaceSettings(ws);
      const poItems = [...((po.items as PurchaseOrderItem[]) || [])];
      const incoming = (req.body?.items || []) as Array<any>;
      const receiptItems: any[] = [];

      for (const item of incoming) {
        const qty = Number(item.receivedQuantity) || 0;
        if (qty <= 0) continue;
        const target = poItems.find(
          (pi) => (item.productId && pi.productId === Number(item.productId)) || pi.description === item.description
        );
        if (!target) throw new Error(`Item "${item.description}" not on ${po.poNumber}`);
        if (qty > target.quantity - target.receivedQuantity) {
          throw new Error(`Received quantity exceeds remaining quantity for ${target.description}`);
        }
        target.receivedQuantity += qty;
        receiptItems.push({
          productId: target.productId,
          description: target.description,
          orderedQuantity: target.quantity,
          receivedQuantity: qty,
          unitCost: target.unitCost,
          serialNumbers: (item.serialNumbers || []).filter(Boolean),
        });
      }
      if (receiptItems.length === 0) throw new Error('Enter received quantity > 0 for at least one item');

      const existingGrns = (await tx.select({ n: goodsReceipts.receiptNumber }).from(goodsReceipts).where(eq(goodsReceipts.workspace, ws))).map((r) => r.n);
      const receiptNumber = generateSequentialDocNumber('GRN', existingGrns);
      const nextStatus = poItems.every((pi) => pi.receivedQuantity >= pi.quantity)
        ? 'RECEIVED'
        : 'PARTIALLY_RECEIVED';

      const [updatedPO] = await tx
        .update(purchaseOrders)
        .set({ items: poItems, status: nextStatus, updatedAt: new Date() })
        .where(eq(purchaseOrders.id, po.id))
        .returning();

      const [receipt] = await tx
        .insert(goodsReceipts)
        .values({
          workspace: ws,
          receiptNumber,
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          branchId: po.branchId,
          receiptDate: req.body?.receiptDate || getLocalPakistanDate(),
          receivedByName: user.name || user.email,
          items: receiptItems,
          inventoryApplied: appSettings.inventoryEnabled,
          notes: String(req.body?.notes || ''),
        })
        .returning();

      if (appSettings.inventoryEnabled) {
        for (const ri of receiptItems) {
          if (!ri.productId) continue;
          await applyDbStockDelta(tx, ws, user, appSettings, {
            productId: ri.productId,
            branchId: po.branchId,
            delta: ri.receivedQuantity,
            movementType: 'STOCK_IN',
            referenceType: 'GOODS_RECEIPT',
            referenceId: receipt.id,
            serialNumbers: ri.serialNumbers,
            notes: `Goods received via ${receiptNumber} (${po.poNumber})`,
          });
        }
      }

      await writeAudit(tx, ws, user, 'GOODS_RECEIVED', 'GOODS_RECEIPT', receiptNumber, `Received for ${po.poNumber}`);
      return { receipt, po: updatedPO };
    });
    return res.status(201).json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to record goods receipt' });
  }
});

apiRouter.post('/supplier-payments', requirePermission('purchases.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const amount = roundMoney(Number(req.body?.amount));
    if (amount <= 0) return res.status(400).json({ error: 'Amount must be positive' });
    const [created] = await db
      .insert(supplierPayments)
      .values({
        workspace: ws,
        supplierId: Number(req.body.supplierId),
        purchaseOrderId: req.body?.purchaseOrderId ? Number(req.body.purchaseOrderId) : null,
        branchId,
        paymentDate: req.body?.paymentDate || getLocalPakistanDate(),
        amount: String(amount),
        paymentMethod: String(req.body?.paymentMethod || 'Bank Transfer'),
        transactionRef: String(req.body?.transactionRef || '').trim(),
        notes: String(req.body?.notes || '').trim(),
      })
      .returning();
    await writeAudit(db, ws, user, 'SUPPLIER_PAYMENT', 'SUPPLIER', req.body.supplierId, `Paid supplier ${amount}`);
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to record supplier payment' });
  }
});

// --- INVENTORY MOVEMENTS ---
apiRouter.post('/inventory/movements', requirePermission('inventory.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    await db.transaction(async (tx) => {
      const appSettings = await getWorkspaceSettings(ws);
      if (!appSettings.inventoryEnabled) throw new Error('Inventory tracking is disabled in Settings');
      const action = String(req.body?.action || '');
      const qty = Number(req.body?.quantity);
      const productId = Number(req.body?.productId);
      if (!qty || !productId) throw new Error('Product and non-zero quantity required');

      if (action === 'TRANSFER') {
        const targetBranchId = Number(req.body?.targetBranchId);
        if (!targetBranchId || targetBranchId === branchId) throw new Error('Select a valid destination branch');
        await applyDbStockDelta(tx, ws, user, appSettings, {
          productId,
          branchId,
          delta: -Math.abs(qty),
          movementType: 'TRANSFER_OUT',
          referenceType: 'STOCK_TRANSFER',
          referenceId: targetBranchId,
          serialNumbers: req.body?.serialNumbers,
          notes: String(req.body?.notes || `Transfer out to branch #${targetBranchId}`),
        });
        await applyDbStockDelta(tx, ws, user, appSettings, {
          productId,
          branchId: targetBranchId,
          delta: Math.abs(qty),
          movementType: 'TRANSFER_IN',
          referenceType: 'STOCK_TRANSFER',
          referenceId: branchId,
          serialNumbers: req.body?.serialNumbers,
          notes: String(req.body?.notes || `Transfer in from branch #${branchId}`),
        });
      } else {
        const delta =
          action === 'STOCK_OUT' || action === 'RELEASE_RESERVATION'
            ? -Math.abs(qty)
            : action === 'ADJUSTMENT'
            ? qty
            : Math.abs(qty);
        await applyDbStockDelta(tx, ws, user, appSettings, {
          productId,
          branchId,
          delta,
          movementType: action,
          referenceType: 'MANUAL_MOVEMENT',
          referenceId: null,
          serialNumbers: req.body?.serialNumbers,
          notes: String(req.body?.notes || action),
        });
      }
    });
    return res.status(201).json({ success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to record stock movement' });
  }
});

// --- DELIVERIES & PROJECTS ---
apiRouter.post('/deliveries', requirePermission('deliveries.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const salesOrderId = Number(req.body?.salesOrderId);
    const created = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(salesOrders).where(and(eq(salesOrders.id, salesOrderId), eq(salesOrders.workspace, ws))).limit(1);
      if (!order) throw new Error('Sales order not found');
      if (!canAccessBranch(user, order.branchId)) throw new Error('Branch access denied');
      if (order.status === 'CANCELLED') throw new Error('Cannot deliver a cancelled order');

      const existingDeliveries = await tx.select().from(deliveries).where(eq(deliveries.salesOrderId, order.id));
      const orderItems = (order.items as DocumentLineItem[]) || [];
      const deliveredSoFar = (descStr: string, prodId: number | null) =>
        existingDeliveries.reduce((sum, d) => {
          const items = (d.items as any[]) || [];
          const match = items.find((i) => (prodId && i.productId === prodId) || i.description === descStr);
          return sum + (Number(match?.deliveredQuantity) || 0);
        }, 0);

      const deliveryItems: any[] = [];
      for (const item of (req.body?.items || []) as any[]) {
        const qty = Number(item.deliveredQuantity) || 0;
        if (qty <= 0) continue;
        const oi = orderItems.find(
          (x) => (item.productId && x.productId === Number(item.productId)) || x.description === item.description
        );
        if (!oi) throw new Error(`Item "${item.description}" not on ${order.orderNumber}`);
        const remaining = oi.quantity - deliveredSoFar(oi.description, oi.productId);
        if (qty > remaining) throw new Error(`Delivery qty exceeds undelivered qty for ${oi.description}`);
        deliveryItems.push({
          productId: oi.productId,
          description: oi.description,
          orderedQuantity: oi.quantity,
          deliveredQuantity: qty,
          serialNumbers: (item.serialNumbers || []).filter(Boolean),
        });
      }
      if (deliveryItems.length === 0) throw new Error('Enter at least one delivered quantity > 0');

      const appSettings = await getWorkspaceSettings(ws);
      const existingChallans = (await tx.select({ n: deliveries.challanNumber }).from(deliveries).where(eq(deliveries.workspace, ws))).map((r) => r.n);
      const challanNumber = generateSequentialDocNumber(appSettings.deliveryChallanPrefix || 'DC', existingChallans);

      const [delivery] = await tx
        .insert(deliveries)
        .values({
          workspace: ws,
          challanNumber,
          branchId: order.branchId,
          salesOrderId: order.id,
          customerId: order.customerId,
          dispatchDate: req.body?.dispatchDate || getLocalPakistanDate(),
          vehicleInfo: String(req.body?.vehicleInfo || ''),
          transportDetails: String(req.body?.transportDetails || ''),
          deliveryCharges: String(roundMoney(Math.max(0, Number(req.body?.deliveryCharges) || 0))),
          deliveryAddress: String(req.body?.deliveryAddress || order.deliveryLocation),
          items: deliveryItems,
          installationProgress: req.body?.installationProgress || 'PENDING',
          status: 'DISPATCHED',
          inventoryDeducted: appSettings.inventoryEnabled,
          notes: String(req.body?.notes || ''),
        })
        .returning();

      if (appSettings.inventoryEnabled) {
        for (const di of deliveryItems) {
          if (!di.productId) continue;
          await applyDbStockDelta(tx, ws, user, appSettings, {
            productId: di.productId,
            branchId: order.branchId,
            delta: -di.deliveredQuantity,
            movementType: 'STOCK_OUT',
            referenceType: 'DELIVERY',
            referenceId: delivery.id,
            serialNumbers: di.serialNumbers,
            notes: `Dispatched on ${challanNumber} (${order.orderNumber})`,
          });
        }
      }

      const allDelivered = orderItems.every((oi) => {
        const prev = deliveredSoFar(oi.description, oi.productId);
        const curr = deliveryItems.find(
          (di) => (oi.productId && di.productId === oi.productId) || di.description === oi.description
        );
        return prev + (curr?.deliveredQuantity || 0) >= oi.quantity;
      });
      await tx
        .update(salesOrders)
        .set({ status: allDelivered ? 'DELIVERED' : 'PARTIALLY_DELIVERED', updatedAt: new Date() })
        .where(eq(salesOrders.id, order.id));

      await writeAudit(tx, ws, user, 'DELIVERY_CREATED', 'DELIVERY', challanNumber, `Dispatched ${challanNumber}`);
      return delivery;
    });
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create delivery challan' });
  }
});

apiRouter.patch('/deliveries/:id', requirePermission('deliveries.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [existing] = await db.select().from(deliveries).where(and(eq(deliveries.id, id), eq(deliveries.workspace, ws))).limit(1);
    if (!existing) return res.status(404).json({ error: 'Delivery not found' });
    if (!canAccessBranch(user, existing.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const [updated] = await db
      .update(deliveries)
      .set({
        status: req.body?.status ?? existing.status,
        installationProgress: req.body?.installationProgress ?? existing.installationProgress,
        customerConfirmed: req.body?.customerConfirmed ?? existing.customerConfirmed,
        customerConfirmedAt: req.body?.customerConfirmed ? getLocalPakistanDate() : existing.customerConfirmedAt,
        notes: req.body?.notes ?? existing.notes,
      })
      .where(eq(deliveries.id, id))
      .returning();
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update delivery' });
  }
});

// --- SERVICE REQUESTS, VISITS & WARRANTIES ---
apiRouter.post('/service-requests', requirePermission('services.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const appSettings = await getWorkspaceSettings(ws);
    const existingTickets = (await db.select({ n: serviceRequests.ticketNumber }).from(serviceRequests).where(eq(serviceRequests.workspace, ws))).map((r) => r.n);
    const ticketNumber = generateSequentialDocNumber(appSettings.serviceRequestPrefix || 'SR', existingTickets);

    const [created] = await db
      .insert(serviceRequests)
      .values({
        workspace: ws,
        ticketNumber,
        branchId,
        customerId: Number(req.body.customerId),
        contactPerson: String(req.body?.contactPerson || ''),
        customerLocation: String(req.body?.customerLocation || ''),
        productId: req.body?.productId ? Number(req.body.productId) : null,
        productName: String(req.body?.productName || ''),
        serialNumber: String(req.body?.serialNumber || ''),
        serviceType: String(req.body?.serviceType || 'MAINTENANCE'),
        requestDate: req.body?.requestDate || getLocalPakistanDate(),
        problemDescription: String(req.body?.problemDescription || ''),
        priority: String(req.body?.priority || 'MEDIUM'),
        assignedTechnicianId: req.body?.assignedTechnicianId ? Number(req.body.assignedTechnicianId) : null,
        assignedTechnicianName: String(req.body?.assignedTechnicianName || 'Unassigned'),
        warrantyId: req.body?.warrantyId ? Number(req.body.warrantyId) : null,
        status: req.body?.assignedTechnicianId ? 'ASSIGNED' : 'NEW',
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create service request' });
  }
});

apiRouter.patch('/service-requests/:id/status', requirePermission('services.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const nextStatus = req.body?.status as ServiceStatus;
    const [sr] = await db.select().from(serviceRequests).where(and(eq(serviceRequests.id, id), eq(serviceRequests.workspace, ws))).limit(1);
    if (!sr) return res.status(404).json({ error: 'Service request not found' });
    if (!canAccessBranch(user, sr.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    if (!canTransitionService(sr.status as ServiceStatus, nextStatus)) {
      return res.status(400).json({ error: `Invalid service transition from ${sr.status} to ${nextStatus}` });
    }
    const [updated] = await db.update(serviceRequests).set({ status: nextStatus, updatedAt: new Date() }).where(eq(serviceRequests.id, id)).returning();
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update service status' });
  }
});

apiRouter.post('/service-requests/:id/visits', requirePermission('services.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [sr] = await db.select().from(serviceRequests).where(and(eq(serviceRequests.id, id), eq(serviceRequests.workspace, ws))).limit(1);
    if (!sr) return res.status(404).json({ error: 'Service request not found' });
    if (!canAccessBranch(user, sr.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const [visit] = await db
      .insert(serviceVisits)
      .values({
        workspace: ws,
        serviceRequestId: id,
        technicianName: String(req.body?.technicianName || user.name || 'Technician'),
        visitDate: req.body?.visitDate || getLocalPakistanDate(),
        workPerformed: String(req.body?.workPerformed || ''),
        sparePartsUsed: Array.isArray(req.body?.sparePartsUsed) ? req.body.sparePartsUsed : [],
        labourCharges: String(roundMoney(Math.max(0, Number(req.body?.labourCharges) || 0))),
        transportCharges: String(roundMoney(Math.max(0, Number(req.body?.transportCharges) || 0))),
        serviceCharges: String(roundMoney(Math.max(0, Number(req.body?.serviceCharges) || 0))),
        isWarrantyCovered: Boolean(req.body?.isWarrantyCovered),
        customerRemarks: String(req.body?.customerRemarks || ''),
        nextMaintenanceDate: req.body?.nextMaintenanceDate || null,
      })
      .returning();
    if (['NEW', 'ASSIGNED', 'SCHEDULED'].includes(sr.status)) {
      await db.update(serviceRequests).set({ status: 'IN_PROGRESS', updatedAt: new Date() }).where(eq(serviceRequests.id, id));
    }
    return res.status(201).json(visit);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to log service visit' });
  }
});

apiRouter.post('/warranties', requirePermission('services.manage'), async (req: AuthedRequest, res) => {
  try {
    const ws = req.authUser!.workspace || 'real';
    const existingNums = (await db.select({ n: warranties.warrantyNumber }).from(warranties).where(eq(warranties.workspace, ws))).map((r) => r.n);
    const warrantyNumber = generateSequentialDocNumber('WR', existingNums);
    const [created] = await db
      .insert(warranties)
      .values({
        workspace: ws,
        warrantyNumber,
        customerId: Number(req.body.customerId),
        productId: req.body?.productId ? Number(req.body.productId) : null,
        productName: String(req.body?.productName || ''),
        salesOrderId: req.body?.salesOrderId ? Number(req.body.salesOrderId) : null,
        serialNumber: String(req.body?.serialNumber || ''),
        startDate: req.body?.startDate || getLocalPakistanDate(),
        endDate: req.body?.endDate || getLocalPakistanDate(),
        status: String(req.body?.status || 'ACTIVE'),
        notes: String(req.body?.notes || ''),
      })
      .returning();
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to register warranty' });
  }
});

// --- EXPENSES ---
apiRouter.post('/expenses', requirePermission('expenses.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const branchId = Number(req.body?.branchId || 1);
    if (!canAccessBranch(user, branchId)) return res.status(403).json({ error: 'Branch access denied' });
    const title = String(req.body?.title || '').trim();
    const amount = roundMoney(Number(req.body?.amount));
    if (!title || amount <= 0) return res.status(400).json({ error: 'Expense title and positive amount required' });
    const [created] = await db
      .insert(expenses)
      .values({
        workspace: ws,
        title,
        category: String(req.body?.category || 'Other Expenses'),
        amount: String(amount),
        expenseDate: req.body?.expenseDate || getLocalPakistanDate(),
        branchId,
        paymentMethod: String(req.body?.paymentMethod || 'Cash'),
        paidBy: String(req.body?.paidBy || user.name || ''),
        relatedSalesOrderId: req.body?.relatedSalesOrderId ? Number(req.body.relatedSalesOrderId) : null,
        description: String(req.body?.description || ''),
        receiptAttachment: req.body?.receiptAttachment || null,
      })
      .returning();
    await writeAudit(db, ws, user, 'EXPENSE_RECORDED', 'EXPENSE', created.id, `${title} (${amount})`);
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to record expense' });
  }
});

apiRouter.delete('/expenses/:id', requirePermission('expenses.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [existing] = await db.select().from(expenses).where(and(eq(expenses.id, id), eq(expenses.workspace, ws))).limit(1);
    if (!existing) return res.status(404).json({ error: 'Expense not found' });
    if (!canAccessBranch(user, existing.branchId)) return res.status(403).json({ error: 'Branch access denied' });
    await db.delete(expenses).where(eq(expenses.id, id));
    await writeAudit(db, ws, user, 'EXPENSE_DELETED', 'EXPENSE', id, `Deleted expense ${existing.title}`);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to delete expense' });
  }
});

// --- ADMINISTRATION: BRANCHES, USERS & SETTINGS ---
apiRouter.put('/branches/:id', requirePermission('branches.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const [updated] = await db
      .update(branches)
      .set({
        name: req.body?.name,
        address: req.body?.address,
        phone: req.body?.phone,
        email: req.body?.email,
        isActive: req.body?.isActive,
      })
      .where(and(eq(branches.id, id), eq(branches.workspace, ws)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Branch not found' });
    await writeAudit(db, ws, user, 'BRANCH_UPDATED', 'BRANCH', id, `Updated branch ${updated.name}`);
    return res.json(updated);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update branch' });
  }
});

apiRouter.post('/users', requirePermission('users.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!name || !email || password.length < 8) {
      return res.status(400).json({ error: 'Name, email, and password (min 8 chars) required' });
    }
    const roles: RoleKey[] =
      Array.isArray(req.body?.roles) && req.body.roles.length > 0 ? req.body.roles : ['sales_manager'];
    const [created] = await db
      .insert(users)
      .values({
        uid: `usr-${Date.now()}`,
        email,
        name,
        passwordHash: hashPassword(password),
        role: roles[0],
        roles,
        allowedBranchIds: Array.isArray(req.body?.allowedBranchIds) ? req.body.allowedBranchIds : [],
        isActive: true,
      })
      .returning();
    await writeAudit(db, ws, user, 'USER_CREATED', 'USER', email, `Created user ${name}`);
    return res.status(201).json({
      id: created.id,
      uid: created.uid,
      email: created.email,
      name: created.name,
      role: created.role,
      roles: created.roles,
      allowedBranchIds: created.allowedBranchIds,
      isActive: created.isActive,
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to create user' });
  }
});

apiRouter.put('/users/:id', requirePermission('users.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const id = Number(req.params.id);
    const roles = Array.isArray(req.body?.roles) && req.body.roles.length > 0 ? req.body.roles : undefined;
    const [updated] = await db
      .update(users)
      .set({
        name: req.body?.name,
        role: roles ? roles[0] : undefined,
        roles,
        allowedBranchIds: req.body?.allowedBranchIds,
        isActive: req.body?.isActive,
      })
      .where(eq(users.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'User not found' });
    await writeAudit(db, ws, user, 'USER_UPDATED', 'USER', updated.email, `Updated permissions for ${updated.email}`);
    return res.json({
      id: updated.id,
      uid: updated.uid,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      roles: updated.roles,
      allowedBranchIds: updated.allowedBranchIds,
      isActive: updated.isActive,
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to update user' });
  }
});

apiRouter.put('/settings', requirePermission('settings.manage'), async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const ws = user.workspace || 'real';
    const current = await getWorkspaceSettings(ws);
    const merged: AppSettings = { ...current, ...req.body };
    await db
      .insert(settings)
      .values({
        workspace: ws,
        key: 'app_settings_json',
        value: JSON.stringify(merged),
        description: 'Taiho Trader system settings',
      })
      .onConflictDoUpdate({
        target: [settings.workspace, settings.key],
        set: { value: JSON.stringify(merged), updatedAt: new Date() },
      });
    await writeAudit(db, ws, user, 'SETTINGS_UPDATED', 'SETTINGS', 'global', 'Updated system settings');
    return res.json(merged);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to save settings' });
  }
});

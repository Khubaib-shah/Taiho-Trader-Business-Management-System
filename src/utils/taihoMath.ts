import type {
  BootstrapData,
  DocumentLineItem,
  Invoice,
  InvoiceStatus,
  Payment,
  PurchaseOrderStatus,
  QuotationStatus,
  SalesOrderStatus,
  ServiceStatus,
} from '../types/index.js';

const PKT_OFFSET_MS = 5 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getLocalPakistanDate(d: Date = new Date()): string {
  const pkt = new Date(d.getTime() + PKT_OFFSET_MS);
  return pkt.toISOString().split('T')[0];
}

export function shiftPakistanDate(deltaDays: number, baseDate: Date = new Date()): string {
  return getLocalPakistanDate(new Date(baseDate.getTime() + deltaDays * DAY_MS));
}

export function getPeriodRange(
  period: string,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): { startDate: string; endDate: string } {
  const today = getLocalPakistanDate(now);
  if (period === 'today') {
    return { startDate: today, endDate: today };
  }
  if (period === 'yesterday') {
    const y = shiftPakistanDate(-1, now);
    return { startDate: y, endDate: y };
  }
  if (period === 'thisweek' || period === 'last7days') {
    return { startDate: shiftPakistanDate(-6, now), endDate: today };
  }
  if (period === 'thismonth') {
    const [yyyy, mm] = today.split('-');
    return { startDate: `${yyyy}-${mm}-01`, endDate: today };
  }
  if (period === 'all') {
    return { startDate: '2000-01-01', endDate: '2099-12-31' };
  }
  if (period === 'custom' && customStart && customEnd) {
    return customStart <= customEnd
      ? { startDate: customStart, endDate: customEnd }
      : { startDate: customEnd, endDate: customStart };
  }
  return { startDate: shiftPakistanDate(-29, now), endDate: today };
}

export function calculateLineTotal(
  quantity: number,
  unitPrice: number,
  discountPercent: number = 0
): number {
  const qty = Math.max(0, Number(quantity) || 0);
  const price = Math.max(0, Number(unitPrice) || 0);
  const disc = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  return roundMoney(qty * price * (1 - disc / 100));
}

export interface DocumentTotalsInput {
  items: Array<{
    quantity: number;
    unitPrice: number;
    discountPercent?: number;
  }>;
  discountAmount?: number;
  taxRate?: number;
  transportCharges?: number;
  installationCharges?: number;
  serviceCharges?: number;
  adjustmentsTotal?: number;
}

export interface DocumentTotalsResult {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  transportCharges: number;
  installationCharges: number;
  serviceCharges: number;
  adjustmentsTotal: number;
  grandTotal: number;
}

export function calculateDocumentTotals(input: DocumentTotalsInput): DocumentTotalsResult {
  const subtotal = roundMoney(
    input.items.reduce(
      (sum, item) => sum + calculateLineTotal(item.quantity, item.unitPrice, item.discountPercent || 0),
      0
    )
  );
  const discountAmount = roundMoney(Math.min(subtotal, Math.max(0, Number(input.discountAmount) || 0)));
  const taxableAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  const taxRate = Math.max(0, Number(input.taxRate) || 0);
  const taxAmount = roundMoney((taxableAmount * taxRate) / 100);
  const transportCharges = roundMoney(Math.max(0, Number(input.transportCharges) || 0));
  const installationCharges = roundMoney(Math.max(0, Number(input.installationCharges) || 0));
  const serviceCharges = roundMoney(Math.max(0, Number(input.serviceCharges) || 0));
  const adjustmentsTotal = roundMoney(Number(input.adjustmentsTotal) || 0);
  const grandTotal = roundMoney(
    Math.max(
      0,
      taxableAmount + taxAmount + transportCharges + installationCharges + serviceCharges + adjustmentsTotal
    )
  );

  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    transportCharges,
    installationCharges,
    serviceCharges,
    adjustmentsTotal,
    grandTotal,
  };
}

export function calculateInvoiceOutstanding(
  invoiceTotal: number,
  payments: Array<{ amount: number; isVoided?: boolean }>
): { paidAmount: number; remainingAmount: number } {
  const paidAmount = roundMoney(
    payments.filter((p) => !p.isVoided).reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0)
  );
  const remainingAmount = roundMoney(Math.max(0, roundMoney(invoiceTotal) - paidAmount));
  return { paidAmount, remainingAmount };
}

export function deriveInvoiceStatus(
  currentStatus: InvoiceStatus,
  grandTotal: number,
  paidAmount: number,
  dueDate: string,
  todayStr: string = getLocalPakistanDate()
): InvoiceStatus {
  if (currentStatus === 'CANCELLED' || currentStatus === 'DRAFT') {
    return currentStatus;
  }
  const total = roundMoney(grandTotal);
  const paid = roundMoney(paidAmount);
  if (total > 0 && paid >= total - 0.01) {
    return 'PAID';
  }
  if (paid > 0) {
    return 'PARTIALLY_PAID';
  }
  if (dueDate && todayStr > dueDate) {
    return 'OVERDUE';
  }
  return 'ISSUED';
}

export function generateSequentialDocNumber(
  prefix: string,
  existingNumbers: string[],
  year: number = Number(getLocalPakistanDate().slice(0, 4))
): string {
  const cleanPrefix = (prefix || 'DOC').trim().toUpperCase();
  const base = `${cleanPrefix}-${year}-`;
  let maxSeq = 0;
  for (const num of existingNumbers) {
    if (typeof num === 'string' && num.startsWith(base)) {
      const seq = parseInt(num.slice(base.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${base}${String(maxSeq + 1).padStart(3, '0')}`;
}

// Strict business workflow state transitions
const QUOTATION_TRANSITIONS: Record<QuotationStatus, QuotationStatus[]> = {
  DRAFT: ['SENT', 'UNDER_NEGOTIATION', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
  SENT: ['UNDER_NEGOTIATION', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
  UNDER_NEGOTIATION: ['SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
  ACCEPTED: ['CONVERTED'],
  REJECTED: ['DRAFT'],
  EXPIRED: ['DRAFT'],
  CONVERTED: [],
};

const SALES_ORDER_TRANSITIONS: Record<SalesOrderStatus, SalesOrderStatus[]> = {
  PENDING: ['CONFIRMED', 'PROCUREMENT_REQUIRED', 'CANCELLED'],
  CONFIRMED: ['PROCUREMENT_REQUIRED', 'IN_PROGRESS', 'READY_FOR_DELIVERY', 'CANCELLED'],
  PROCUREMENT_REQUIRED: ['IN_PROGRESS', 'READY_FOR_DELIVERY', 'CANCELLED'],
  IN_PROGRESS: ['READY_FOR_DELIVERY', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'],
  READY_FOR_DELIVERY: ['PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'],
  PARTIALLY_DELIVERED: ['DELIVERED', 'COMPLETED'],
  DELIVERED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

const PURCHASE_ORDER_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  DRAFT: ['SENT', 'CONFIRMED', 'CANCELLED'],
  SENT: ['CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  CONFIRMED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['RECEIVED'],
  RECEIVED: [],
  CANCELLED: [],
};

const SERVICE_TRANSITIONS: Record<ServiceStatus, ServiceStatus[]> = {
  NEW: ['ASSIGNED', 'SCHEDULED', 'CANCELLED'],
  ASSIGNED: ['SCHEDULED', 'IN_PROGRESS', 'CANCELLED'],
  SCHEDULED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransitionQuotation(from: QuotationStatus, to: QuotationStatus): boolean {
  return from === to || (QUOTATION_TRANSITIONS[from] || []).includes(to);
}

export function canTransitionSalesOrder(from: SalesOrderStatus, to: SalesOrderStatus): boolean {
  return from === to || (SALES_ORDER_TRANSITIONS[from] || []).includes(to);
}

export function canTransitionPurchaseOrder(from: PurchaseOrderStatus, to: PurchaseOrderStatus): boolean {
  return from === to || (PURCHASE_ORDER_TRANSITIONS[from] || []).includes(to);
}

export function canTransitionService(from: ServiceStatus, to: ServiceStatus): boolean {
  return from === to || (SERVICE_TRANSITIONS[from] || []).includes(to);
}

export function getAllowedSalesOrderTransitions(from: SalesOrderStatus): SalesOrderStatus[] {
  return SALES_ORDER_TRANSITIONS[from] || [];
}

export function getAllowedPurchaseOrderTransitions(from: PurchaseOrderStatus): PurchaseOrderStatus[] {
  return PURCHASE_ORDER_TRANSITIONS[from] || [];
}

export function getAllowedServiceTransitions(from: ServiceStatus): ServiceStatus[] {
  return SERVICE_TRANSITIONS[from] || [];
}

/**
 * Strip internal cost fields from items before rendering customer-facing documents.
 */
export function sanitizeItemsForCustomerDocument(items: DocumentLineItem[]): Array<{
  sku?: string;
  description: string;
  specificationsSummary?: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  lineTotal: number;
}> {
  return items.map((item) => ({
    sku: item.sku,
    description: item.description,
    specificationsSummary: item.specificationsSummary,
    unit: item.unit,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountPercent: item.discountPercent,
    lineTotal: item.lineTotal,
  }));
}

export interface FinancialSummary {
  // Operational counts
  totalCustomers: number;
  newLeads: number;
  pendingQuotations: number;
  acceptedQuotations: number;
  quotationConversionRate: number;
  pendingOrders: number;
  activeServiceRequests: number;
  // Financial metrics (Revenue vs Cash strictly separated)
  invoicedRevenue: number;
  totalSalesOrdersValue: number;
  paymentsReceived: number;
  outstandingCustomerBalance: number;
  outstandingInvoicesCount: number;
  totalPurchaseCosts: number;
  supplierPayables: number;
  cogs: number;
  directProjectExpenses: number;
  operatingExpenses: number;
  totalExpenses: number;
  grossProfit: number;
  projectProfit: number;
  netProfit: number;
}

export function computeItemCogs(
  items: DocumentLineItem[],
  productCostMap: Map<number, number>
): number {
  return roundMoney(
    items.reduce((sum, item) => {
      const unitCost =
        item.unitCost !== undefined && item.unitCost !== null
          ? Number(item.unitCost)
          : item.productId && productCostMap.has(item.productId)
          ? Number(productCostMap.get(item.productId))
          : 0;
      return sum + Math.max(0, Number(item.quantity) || 0) * Math.max(0, unitCost);
    }, 0)
  );
}

/**
 * Core financial calculator:
 * - Gross Profit = Invoiced Revenue - COGS (only non-cancelled, non-draft invoices)
 * - Project Profit = Project Invoiced Revenue - (Project COGS + Direct Project Expenses)
 * - Net Profit = Gross Profit - Operating Expenses (supplier purchases are NOT double-counted as operating expenses)
 */
export function computeFinancialSummary(params: {
  data: BootstrapData;
  startDate: string;
  endDate: string;
  branchId?: number | null;
}): {
  summary: FinancialSummary;
  dailySeries: Array<{
    date: string;
    invoicedRevenue: number;
    paymentsReceived: number;
    cogs: number;
    expenses: number;
    netProfit: number;
  }>;
  expensesByCategory: Record<string, number>;
  branchBreakdown: Array<{
    branchId: number;
    branchName: string;
    invoicedRevenue: number;
    paymentsReceived: number;
    cogs: number;
    expenses: number;
    grossProfit: number;
    netProfit: number;
    ordersCount: number;
  }>;
} {
  const { data, startDate, endDate, branchId } = params;
  const inRange = (d: string | null | undefined) => Boolean(d && d >= startDate && d <= endDate);
  const inBranch = (bId: number | null | undefined) => !branchId || branchId === 0 || bId === branchId;

  const productCostMap = new Map<number, number>();
  for (const p of data.products) {
    productCostMap.set(p.id, Number(p.purchasePrice) || 0);
  }

  const branchLeads = data.leads.filter((l) => inBranch(l.branchId));
  const branchQuotations = data.quotations.filter((q) => inBranch(q.branchId));
  const branchOrders = data.salesOrders.filter((o) => inBranch(o.branchId));
  const branchInvoices = data.invoices.filter((i) => inBranch(i.branchId));
  const branchPayments = data.payments.filter((p) => !p.isVoided && inBranch(p.branchId));
  const branchPOs = data.purchaseOrders.filter((po) => inBranch(po.branchId));
  const branchSupplierPayments = data.supplierPayments.filter((sp) => inBranch(sp.branchId));
  const branchExpenses = data.expenses.filter((e) => inBranch(e.branchId));
  const branchServices = data.serviceRequests.filter((s) => inBranch(s.branchId));

  // Period-filtered financials
  const periodInvoices = branchInvoices.filter(
    (inv) => inv.status !== 'CANCELLED' && inv.status !== 'DRAFT' && inRange(inv.invoiceDate)
  );
  const periodOrders = branchOrders.filter(
    (o) => o.status !== 'CANCELLED' && inRange(o.orderDate)
  );
  const periodPayments = branchPayments.filter((p) => inRange(p.paymentDate));
  const periodPOs = branchPOs.filter(
    (po) => po.status !== 'CANCELLED' && po.status !== 'DRAFT' && inRange(po.purchaseDate)
  );
  const periodExpenses = branchExpenses.filter((e) => inRange(e.expenseDate));

  const invoicedRevenue = roundMoney(periodInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0));
  const totalSalesOrdersValue = roundMoney(periodOrders.reduce((s, o) => s + Number(o.grandTotal || 0), 0));
  const paymentsReceived = roundMoney(periodPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const cogs = roundMoney(
    periodInvoices.reduce((s, inv) => s + computeItemCogs(inv.items, productCostMap), 0)
  );

  // Separate direct project expenses (linked to sales orders) vs general operating expenses
  // so Net Profit = Gross Profit - Total Operating & Project Expenses without double counting COGS/POs
  const directProjectExpenses = roundMoney(
    periodExpenses
      .filter((e) => e.relatedSalesOrderId !== null)
      .reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const generalOperatingExpenses = roundMoney(
    periodExpenses
      .filter((e) => e.relatedSalesOrderId === null)
      .reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const totalExpenses = roundMoney(directProjectExpenses + generalOperatingExpenses);

  const grossProfit = roundMoney(invoicedRevenue - cogs);
  const projectInvoices = periodInvoices.filter((inv) => inv.salesOrderId !== null);
  const projectRevenue = roundMoney(projectInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0));
  const projectCogs = roundMoney(
    projectInvoices.reduce((s, i) => s + computeItemCogs(i.items, productCostMap), 0)
  );
  const projectProfit = roundMoney(projectRevenue - projectCogs - directProjectExpenses);
  const netProfit = roundMoney(grossProfit - totalExpenses);

  // Live point-in-time balances (not constrained to narrow date window)
  const validAllInvoices = branchInvoices.filter(
    (inv) => inv.status !== 'CANCELLED' && inv.status !== 'DRAFT'
  );
  const outstandingInvoices = validAllInvoices.filter((inv) => inv.remainingAmount > 0.01);
  const outstandingCustomerBalance = roundMoney(
    outstandingInvoices.reduce((s, inv) => s + Number(inv.remainingAmount || 0), 0)
  );

  const totalPurchaseCosts = roundMoney(periodPOs.reduce((s, po) => s + Number(po.grandTotal || 0), 0));
  const allConfirmedPOsTotal = roundMoney(
    branchPOs
      .filter((po) => po.status !== 'CANCELLED' && po.status !== 'DRAFT')
      .reduce((s, po) => s + Number(po.grandTotal || 0), 0)
  );
  const allSupplierPaid = roundMoney(
    branchSupplierPayments.reduce((s, sp) => s + Number(sp.amount || 0), 0)
  );
  const suppliersOpening = branchId
    ? 0
    : roundMoney(data.suppliers.reduce((s, sup) => s + Number(sup.openingBalance || 0), 0));
  const supplierPayables = roundMoney(Math.max(0, suppliersOpening + allConfirmedPOsTotal - allSupplierPaid));

  // Operational KPIs
  const pendingQuotations = branchQuotations.filter(
    (q) => q.status === 'DRAFT' || q.status === 'SENT' || q.status === 'UNDER_NEGOTIATION'
  ).length;
  const acceptedQuotations = branchQuotations.filter(
    (q) => q.status === 'ACCEPTED' || q.status === 'CONVERTED'
  ).length;
  const totalDecidedQuotations = branchQuotations.filter((q) => q.status !== 'DRAFT').length;
  const quotationConversionRate =
    totalDecidedQuotations > 0
      ? roundMoney((acceptedQuotations / totalDecidedQuotations) * 100)
      : 0;
  const pendingOrders = branchOrders.filter(
    (o) => !['COMPLETED', 'CANCELLED'].includes(o.status)
  ).length;
  const activeServiceRequests = branchServices.filter(
    (sr) => !['COMPLETED', 'CANCELLED'].includes(sr.status)
  ).length;
  const newLeads = branchLeads.filter(
    (l) => !['WON', 'LOST'].includes(l.status)
  ).length;

  // Expenses by category
  const expensesByCategory: Record<string, number> = {};
  for (const exp of periodExpenses) {
    expensesByCategory[exp.category] = roundMoney(
      (expensesByCategory[exp.category] || 0) + Number(exp.amount || 0)
    );
  }

  // Daily chart series (up to last 14 active/recent days inside window)
  const dayMap = new Map<
    string,
    { date: string; invoicedRevenue: number; paymentsReceived: number; cogs: number; expenses: number; netProfit: number }
  >();
  const ensureDay = (dateStr: string) => {
    if (!dayMap.has(dateStr)) {
      dayMap.set(dateStr, {
        date: dateStr,
        invoicedRevenue: 0,
        paymentsReceived: 0,
        cogs: 0,
        expenses: 0,
        netProfit: 0,
      });
    }
    return dayMap.get(dateStr)!;
  };
  for (const inv of periodInvoices) {
    const row = ensureDay(inv.invoiceDate);
    row.invoicedRevenue = roundMoney(row.invoicedRevenue + inv.grandTotal);
    row.cogs = roundMoney(row.cogs + computeItemCogs(inv.items, productCostMap));
  }
  for (const pay of periodPayments) {
    const row = ensureDay(pay.paymentDate);
    row.paymentsReceived = roundMoney(row.paymentsReceived + pay.amount);
  }
  for (const exp of periodExpenses) {
    const row = ensureDay(exp.expenseDate);
    row.expenses = roundMoney(row.expenses + exp.amount);
  }
  const dailySeries = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({
      ...row,
      netProfit: roundMoney(row.invoicedRevenue - row.cogs - row.expenses),
    }));

  // Branch-wise breakdown
  const branchBreakdown = data.branches.map((br) => {
    const brInv = periodInvoices.filter((i) => i.branchId === br.id);
    const brPay = periodPayments.filter((p) => p.branchId === br.id);
    const brExp = periodExpenses.filter((e) => e.branchId === br.id);
    const brOrd = periodOrders.filter((o) => o.branchId === br.id);
    const rev = roundMoney(brInv.reduce((s, i) => s + i.grandTotal, 0));
    const paid = roundMoney(brPay.reduce((s, p) => s + p.amount, 0));
    const brCogs = roundMoney(brInv.reduce((s, i) => s + computeItemCogs(i.items, productCostMap), 0));
    const expTotal = roundMoney(brExp.reduce((s, e) => s + e.amount, 0));
    const gp = roundMoney(rev - brCogs);
    return {
      branchId: br.id,
      branchName: br.name,
      invoicedRevenue: rev,
      paymentsReceived: paid,
      cogs: brCogs,
      expenses: expTotal,
      grossProfit: gp,
      netProfit: roundMoney(gp - expTotal),
      ordersCount: brOrd.length,
    };
  });

  return {
    summary: {
      totalCustomers: data.customers.length,
      newLeads,
      pendingQuotations,
      acceptedQuotations,
      quotationConversionRate,
      pendingOrders,
      activeServiceRequests,
      invoicedRevenue,
      totalSalesOrdersValue,
      paymentsReceived,
      outstandingCustomerBalance,
      outstandingInvoicesCount: outstandingInvoices.length,
      totalPurchaseCosts,
      supplierPayables,
      cogs,
      directProjectExpenses,
      operatingExpenses: generalOperatingExpenses,
      totalExpenses,
      grossProfit,
      projectProfit,
      netProfit,
    },
    dailySeries,
    expensesByCategory,
    branchBreakdown,
  };
}

export function hydrateInvoicePaymentBalances(
  invoice: Invoice,
  allPayments: Payment[]
): Invoice {
  const related = allPayments.filter((p) => p.invoiceId === invoice.id && !p.isVoided);
  const { paidAmount, remainingAmount } = calculateInvoiceOutstanding(invoice.grandTotal, related);
  const status = deriveInvoiceStatus(invoice.status, invoice.grandTotal, paidAmount, invoice.dueDate);
  return {
    ...invoice,
    paidAmount,
    remainingAmount,
    status,
  };
}

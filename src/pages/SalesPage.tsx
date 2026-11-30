import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  FileCheck2,
  FilePlus2,
  FileText,
  GitBranch,
  Lock,
  Plus,
  Printer,
  Receipt,
  Scale,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { api } from '../services/api.ts';
import {
  AuthUser,
  DocumentLineItem,
  Invoice,
  InvoiceStatus,
  Payment,
  Quotation,
  QuotationStatus,
  QuotationVersion,
  SalesOrder,
  SalesOrderStatus,
} from '../types/index.ts';
import { DataTable, DataTableColumn } from '../components/common/DataTable.tsx';
import { Modal } from '../components/common/Modal.tsx';
import { Select } from '../components/common/Select.tsx';
import { SegmentedTabs, SegmentedTabItem } from '../components/common/DesignSystem.tsx';
import { DatePicker } from '../components/common/DatePicker.tsx';
import { formatDate, formatPKR } from '../utils/formatters.ts';
import {
  calculateDocumentTotals,
  calculateLineTotal,
  canTransitionQuotation,
  getAllowedSalesOrderTransitions,
  getLocalPakistanDate,
  shiftPakistanDate,
} from '../utils/taihoMath.ts';
import { filterByAllowedBranches, hasPermission } from '../utils/rbac.ts';
import {
  buildInvoicePdf,
  buildPaymentReceiptPdf,
  buildQuotationPdf,
  buildSalesOrderPdf,
  PrintableDocument,
} from '../utils/documentPdf.ts';

interface SalesPageProps {
  currentUser: AuthUser;
  onOpenDocument: (doc: PrintableDocument) => void;
  quickCreateSignal?: number;
}

type SalesSubTab = 'quotations' | 'orders' | 'invoices' | 'payments';

const QUOTATION_STATUS_BADGE: Record<QuotationStatus, string> = {
  DRAFT: 'bg-[#F3F5F6] text-[#636B76] dark:bg-[#1F2328] dark:text-[#8A929C]',
  SENT: 'bg-[#E5EFFF] text-[#1D4ED8] dark:bg-[#1E2E4A] dark:text-[#93C5FD]',
  UNDER_NEGOTIATION: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3A2B14] dark:text-[#FCD34D]',
  ACCEPTED: 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]',
  REJECTED: 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#3A1C1E] dark:text-[#FCA5A5]',
  EXPIRED: 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#272B30] dark:text-[#9CA3AF]',
  CONVERTED: 'bg-[#17807D]/15 text-[#17807D] dark:bg-[#17807D]/30 dark:text-[#92E2B3]',
};

const ORDER_STATUS_BADGE: Record<SalesOrderStatus, string> = {
  PENDING: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3A2B14] dark:text-[#FCD34D]',
  CONFIRMED: 'bg-[#E5EFFF] text-[#1D4ED8] dark:bg-[#1E2E4A] dark:text-[#93C5FD]',
  PROCUREMENT_REQUIRED: 'bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#2B204A] dark:text-[#C4B5FD]',
  IN_PROGRESS: 'bg-[#E0F2FE] text-[#0369A1] dark:bg-[#132E40] dark:text-[#7DD3FC]',
  READY_FOR_DELIVERY: 'bg-[#CCFBF1] text-[#0F766E] dark:bg-[#133330] dark:text-[#5EEAD4]',
  PARTIALLY_DELIVERED: 'bg-[#FEF9C3] text-[#854D0E] dark:bg-[#383114] dark:text-[#FDE047]',
  DELIVERED: 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]',
  COMPLETED: 'bg-[#17807D]/15 text-[#17807D] dark:bg-[#17807D]/30 dark:text-[#92E2B3]',
  CANCELLED: 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#3A1C1E] dark:text-[#FCA5A5]',
};

const INVOICE_STATUS_BADGE: Record<InvoiceStatus, string> = {
  DRAFT: 'bg-[#F3F5F6] text-[#636B76] dark:bg-[#1F2328] dark:text-[#8A929C]',
  ISSUED: 'bg-[#E5EFFF] text-[#1D4ED8] dark:bg-[#1E2E4A] dark:text-[#93C5FD]',
  PARTIALLY_PAID: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3A2B14] dark:text-[#FCD34D]',
  PAID: 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]',
  OVERDUE: 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#3A1C1E] dark:text-[#FCA5A5]',
  CANCELLED: 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#272B30] dark:text-[#9CA3AF]',
};

function makeBlankLineItem(): DocumentLineItem {
  return {
    productId: null,
    sku: '',
    description: '',
    specificationsSummary: '',
    unit: 'Unit',
    quantity: 1,
    unitPrice: 0,
    unitCost: 0,
    discountPercent: 0,
    lineTotal: 0,
  };
}

export const SalesPage: React.FC<SalesPageProps> = ({
  currentUser,
  onOpenDocument,
  quickCreateSignal,
}) => {
  const { data, selectedBranchId, refreshAfterMutation, addToast } = useAppStore();
  const sym = data.settings.currencySymbol || 'Rs.';

  const canViewQuotes = hasPermission(currentUser, 'quotations.view');
  const canManageQuotes = hasPermission(currentUser, 'quotations.manage');
  const canViewOrders = hasPermission(currentUser, 'sales_orders.view');
  const canManageOrders = hasPermission(currentUser, 'sales_orders.manage');
  const canViewInvoices = hasPermission(currentUser, 'invoices.view');
  const canManageInvoices = hasPermission(currentUser, 'invoices.manage');
  const canViewPayments = hasPermission(currentUser, 'payments.view');
  const canManagePayments = hasPermission(currentUser, 'payments.manage');

  const defaultTab: SalesSubTab = canViewQuotes
    ? 'quotations'
    : canViewOrders
    ? 'orders'
    : canViewInvoices
    ? 'invoices'
    : 'payments';

  const [activeTab, setActiveTab] = useState<SalesSubTab>(defaultTab);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [submitting, setSubmitting] = useState(false);

  // Quotation Create / Revise modal state
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [revisingQuotation, setRevisingQuotation] = useState<Quotation | null>(null);
  const [versionHistoryQuote, setVersionHistoryQuote] = useState<Quotation | null>(null);

  const defaultBranchId = useMemo(() => {
    if (selectedBranchId > 0) return selectedBranchId;
    if (currentUser.allowedBranchIds.length > 0) return currentUser.allowedBranchIds[0];
    return data.branches[0]?.id || 1;
  }, [selectedBranchId, currentUser.allowedBranchIds, data.branches]);

  const [quoteForm, setQuoteForm] = useState({
    branchId: defaultBranchId,
    customerId: 0,
    quotationDate: getLocalPakistanDate(),
    validUntil: shiftPakistanDate(15),
    revisionNote: '',
    items: [makeBlankLineItem()] as DocumentLineItem[],
    discountAmount: 0,
    taxName: data.settings.defaultTaxName || 'GST',
    taxRate: data.settings.taxEnabledByDefault ? data.settings.defaultTaxRate : 0,
    transportCharges: 0,
    installationCharges: 0,
    serviceCharges: 0,
    deliveryTimeline: '2–3 weeks from confirmation',
    paymentTerms: '50% Advance, 50% Upon Delivery',
    termsAndConditions: data.settings.defaultTermsAndConditions,
    notes: '',
    status: 'SENT' as QuotationStatus,
  });

  // Invoice modal state
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState({
    branchId: defaultBranchId,
    customerId: 0,
    salesOrderId: 0,
    invoiceDate: getLocalPakistanDate(),
    dueDate: shiftPakistanDate(15),
    items: [makeBlankLineItem()] as DocumentLineItem[],
    discountAmount: 0,
    taxName: data.settings.defaultTaxName || 'GST',
    taxRate: data.settings.taxEnabledByDefault ? data.settings.defaultTaxRate : 0,
    transportCharges: 0,
    installationCharges: 0,
    serviceCharges: 0,
    paymentTerms: 'Net 15 Days',
    notes: '',
    issueImmediately: true,
  });

  // Invoice Adjustment modal state
  const [adjustInvoice, setAdjustInvoice] = useState<Invoice | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    type: 'CREDIT_NOTE' as 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'CORRECTION',
    amount: '',
    reason: '',
  });

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    invoiceId: 0,
    amount: '',
    paymentDate: getLocalPakistanDate(),
    paymentMethod: data.settings.paymentMethods[0] || 'Bank Transfer',
    transactionRef: '',
    notes: '',
  });

  useEffect(() => {
    if (quickCreateSignal && quickCreateSignal > 0 && canManageQuotes) {
      setActiveTab('quotations');
      openNewQuotationModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickCreateSignal]);

  const visibleBranches = useMemo(() => {
    if (currentUser.roles.includes('admin') || currentUser.allowedBranchIds.length === 0) {
      return data.branches;
    }
    return data.branches.filter((b) => currentUser.allowedBranchIds.includes(b.id));
  }, [data.branches, currentUser]);

  const quotations = useMemo(
    () =>
      filterByAllowedBranches(data.quotations, currentUser, selectedBranchId).filter(
        (q) => statusFilter === 'ALL' || q.status === statusFilter
      ),
    [data.quotations, currentUser, selectedBranchId, statusFilter]
  );

  const salesOrders = useMemo(
    () =>
      filterByAllowedBranches(data.salesOrders, currentUser, selectedBranchId).filter(
        (o) => statusFilter === 'ALL' || o.status === statusFilter
      ),
    [data.salesOrders, currentUser, selectedBranchId, statusFilter]
  );

  const invoices = useMemo(
    () =>
      filterByAllowedBranches(data.invoices, currentUser, selectedBranchId).filter(
        (i) => statusFilter === 'ALL' || i.status === statusFilter
      ),
    [data.invoices, currentUser, selectedBranchId, statusFilter]
  );

  const payments = useMemo(
    () => filterByAllowedBranches(data.payments, currentUser, selectedBranchId),
    [data.payments, currentUser, selectedBranchId]
  );

  const openInvoicesForPayment = useMemo(
    () =>
      filterByAllowedBranches(data.invoices, currentUser, selectedBranchId).filter(
        (i) => i.status !== 'DRAFT' && i.status !== 'CANCELLED' && i.remainingAmount > 0.01
      ),
    [data.invoices, currentUser, selectedBranchId]
  );

  const quoteTotals = useMemo(
    () =>
      calculateDocumentTotals({
        items: quoteForm.items,
        discountAmount: quoteForm.discountAmount,
        taxRate: quoteForm.taxRate,
        transportCharges: quoteForm.transportCharges,
        installationCharges: quoteForm.installationCharges,
        serviceCharges: quoteForm.serviceCharges,
      }),
    [quoteForm]
  );

  const invoiceTotals = useMemo(
    () =>
      calculateDocumentTotals({
        items: invoiceForm.items,
        discountAmount: invoiceForm.discountAmount,
        taxRate: invoiceForm.taxRate,
        transportCharges: invoiceForm.transportCharges,
        installationCharges: invoiceForm.installationCharges,
        serviceCharges: invoiceForm.serviceCharges,
      }),
    [invoiceForm]
  );

  function openNewQuotationModal() {
    setRevisingQuotation(null);
    setQuoteForm({
      branchId: defaultBranchId,
      customerId: data.customers[0]?.id || 0,
      quotationDate: getLocalPakistanDate(),
      validUntil: shiftPakistanDate(15),
      revisionNote: '',
      items: [makeBlankLineItem()],
      discountAmount: 0,
      taxName: data.settings.defaultTaxName || 'GST',
      taxRate: data.settings.taxEnabledByDefault ? data.settings.defaultTaxRate : 0,
      transportCharges: 0,
      installationCharges: 0,
      serviceCharges: 0,
      deliveryTimeline: '2–3 weeks from confirmation',
      paymentTerms: '50% Advance, 50% Upon Delivery',
      termsAndConditions: data.settings.defaultTermsAndConditions,
      notes: '',
      status: 'SENT',
    });
    setQuoteModalOpen(true);
  }

  function openReviseQuotationModal(q: Quotation) {
    const latest =
      q.versions.find((v) => v.versionNumber === q.currentVersionNumber) ||
      q.versions[q.versions.length - 1];
    setRevisingQuotation(q);
    setQuoteForm({
      branchId: q.branchId,
      customerId: q.customerId,
      quotationDate: q.quotationDate,
      validUntil: latest?.validUntil || q.validUntil,
      revisionNote: '',
      items:
        latest?.items.map((it) => ({ ...it })) || [makeBlankLineItem()],
      discountAmount: latest?.discountAmount || 0,
      taxName: latest?.taxName || data.settings.defaultTaxName || 'GST',
      taxRate: latest?.taxRate ?? 0,
      transportCharges: latest?.transportCharges || 0,
      installationCharges: latest?.installationCharges || 0,
      serviceCharges: latest?.serviceCharges || 0,
      deliveryTimeline: latest?.deliveryTimeline || '',
      paymentTerms: latest?.paymentTerms || '',
      termsAndConditions: latest?.termsAndConditions || data.settings.defaultTermsAndConditions,
      notes: q.notes || '',
      status: q.status,
    });
    setQuoteModalOpen(true);
  }

  function openNewInvoiceModal(fromOrder?: SalesOrder) {
    if (fromOrder) {
      setInvoiceForm({
        branchId: fromOrder.branchId,
        customerId: fromOrder.customerId,
        salesOrderId: fromOrder.id,
        invoiceDate: getLocalPakistanDate(),
        dueDate: shiftPakistanDate(15),
        items: fromOrder.items.map((it) => ({ ...it })),
        discountAmount: fromOrder.discountAmount,
        taxName: fromOrder.taxName || data.settings.defaultTaxName || 'GST',
        taxRate: fromOrder.taxRate,
        transportCharges: fromOrder.transportCharges,
        installationCharges: fromOrder.installationCharges,
        serviceCharges: fromOrder.serviceCharges,
        paymentTerms: fromOrder.paymentTerms || 'Net 15 Days',
        notes: `Generated from ${fromOrder.orderNumber}`,
        issueImmediately: true,
      });
    } else {
      setInvoiceForm({
        branchId: defaultBranchId,
        customerId: data.customers[0]?.id || 0,
        salesOrderId: 0,
        invoiceDate: getLocalPakistanDate(),
        dueDate: shiftPakistanDate(15),
        items: [makeBlankLineItem()],
        discountAmount: 0,
        taxName: data.settings.defaultTaxName || 'GST',
        taxRate: data.settings.taxEnabledByDefault ? data.settings.defaultTaxRate : 0,
        transportCharges: 0,
        installationCharges: 0,
        serviceCharges: 0,
        paymentTerms: 'Net 15 Days',
        notes: '',
        issueImmediately: true,
      });
    }
    setInvoiceModalOpen(true);
  }

  function openRecordPaymentModal(inv?: Invoice) {
    const target = inv || openInvoicesForPayment[0];
    setPaymentForm({
      invoiceId: target?.id || 0,
      amount: target ? String(target.remainingAmount) : '',
      paymentDate: getLocalPakistanDate(),
      paymentMethod: data.settings.paymentMethods[0] || 'Bank Transfer',
      transactionRef: '',
      notes: '',
    });
    setPaymentModalOpen(true);
  }

  function handleLineItemProductChange(
    items: DocumentLineItem[],
    index: number,
    productIdStr: string,
    setter: (next: DocumentLineItem[]) => void
  ) {
    const pid = Number(productIdStr);
    const product = data.products.find((p) => p.id === pid);
    const next = items.map((it, idx) => {
      if (idx !== index) return it;
      if (!product) return { ...it, productId: null };
      const qty = it.quantity || 1;
      const specSummary = product.specifications
        .slice(0, 3)
        .map((s) => `${s.key}: ${s.value}`)
        .join(' · ');
      return {
        ...it,
        productId: product.id,
        sku: product.sku,
        description: `${product.name}${product.modelNumber ? ` (${product.modelNumber})` : ''}`,
        specificationsSummary: specSummary,
        unit: product.unit || 'Unit',
        unitPrice: product.sellingPrice,
        unitCost: product.purchasePrice,
        lineTotal: calculateLineTotal(qty, product.sellingPrice, it.discountPercent),
      };
    });
    setter(next);
  }

  function handleLineItemFieldChange(
    items: DocumentLineItem[],
    index: number,
    field: keyof DocumentLineItem,
    value: string | number,
    setter: (next: DocumentLineItem[]) => void
  ) {
    const next = items.map((it, idx) => {
      if (idx !== index) return it;
      const updated = { ...it, [field]: value };
      updated.lineTotal = calculateLineTotal(
        Number(updated.quantity) || 0,
        Number(updated.unitPrice) || 0,
        Number(updated.discountPercent) || 0
      );
      return updated;
    });
    setter(next);
  }

  async function handleSaveQuotation(e: React.FormEvent) {
    e.preventDefault();
    const validItems = quoteForm.items.filter((it) => it.description.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      addToast('error', 'Please add at least one line item with description and quantity.');
      return;
    }
    if (!revisingQuotation && !quoteForm.customerId) {
      addToast('error', 'Please select a customer.');
      return;
    }
    setSubmitting(true);
    try {
      if (revisingQuotation) {
        await api.quotations.revise(revisingQuotation.id, {
          revisionNote: quoteForm.revisionNote.trim() || 'Revised commercial offer',
          items: validItems,
          discountAmount: Number(quoteForm.discountAmount) || 0,
          taxName: quoteForm.taxName,
          taxRate: Number(quoteForm.taxRate) || 0,
          transportCharges: Number(quoteForm.transportCharges) || 0,
          installationCharges: Number(quoteForm.installationCharges) || 0,
          serviceCharges: Number(quoteForm.serviceCharges) || 0,
          deliveryTimeline: quoteForm.deliveryTimeline,
          paymentTerms: quoteForm.paymentTerms,
          validUntil: quoteForm.validUntil,
          termsAndConditions: quoteForm.termsAndConditions,
        });
        await refreshAfterMutation(
          `Saved Revision v${revisingQuotation.currentVersionNumber + 1} for ${revisingQuotation.quotationNumber}`
        );
      } else {
        await api.quotations.create({
          branchId: Number(quoteForm.branchId),
          customerId: Number(quoteForm.customerId),
          quotationDate: quoteForm.quotationDate,
          validUntil: quoteForm.validUntil,
          items: validItems,
          discountAmount: Number(quoteForm.discountAmount) || 0,
          taxName: quoteForm.taxName,
          taxRate: Number(quoteForm.taxRate) || 0,
          transportCharges: Number(quoteForm.transportCharges) || 0,
          installationCharges: Number(quoteForm.installationCharges) || 0,
          serviceCharges: Number(quoteForm.serviceCharges) || 0,
          deliveryTimeline: quoteForm.deliveryTimeline,
          paymentTerms: quoteForm.paymentTerms,
          termsAndConditions: quoteForm.termsAndConditions,
          notes: quoteForm.notes,
          status: quoteForm.status,
        });
        await refreshAfterMutation('Quotation created successfully');
      }
      setQuoteModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to save quotation');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuotationStatusChange(q: Quotation, status: QuotationStatus) {
    try {
      await api.quotations.updateStatus(q.id, status);
      await refreshAfterMutation(`${q.quotationNumber} marked as ${status.replace(/_/g, ' ')}`);
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to update quotation status');
    }
  }

  async function handleConvertQuotation(q: Quotation) {
    try {
      const order = await api.quotations.convertToOrder(q.id);
      await refreshAfterMutation(`Converted ${q.quotationNumber} into Sales Order ${order.orderNumber}`);
      setActiveTab('orders');
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to convert quotation to Sales Order');
    }
  }

  async function handleOrderStatusChange(order: SalesOrder, status: SalesOrderStatus) {
    try {
      await api.salesOrders.updateStatus(order.id, status);
      await refreshAfterMutation(`${order.orderNumber} updated to ${status.replace(/_/g, ' ')}`);
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to update Sales Order status');
    }
  }

  async function handleSaveInvoice(e: React.FormEvent) {
    e.preventDefault();
    const validItems = invoiceForm.items.filter((it) => it.description.trim() && it.quantity > 0);
    if (validItems.length === 0) {
      addToast('error', 'Please add at least one line item.');
      return;
    }
    if (!invoiceForm.customerId) {
      addToast('error', 'Please select a customer.');
      return;
    }
    setSubmitting(true);
    try {
      await api.invoices.create({
        branchId: Number(invoiceForm.branchId),
        customerId: Number(invoiceForm.customerId),
        salesOrderId: invoiceForm.salesOrderId > 0 ? Number(invoiceForm.salesOrderId) : null,
        invoiceDate: invoiceForm.invoiceDate,
        dueDate: invoiceForm.dueDate,
        items: validItems,
        discountAmount: Number(invoiceForm.discountAmount) || 0,
        taxName: invoiceForm.taxName,
        taxRate: Number(invoiceForm.taxRate) || 0,
        transportCharges: Number(invoiceForm.transportCharges) || 0,
        installationCharges: Number(invoiceForm.installationCharges) || 0,
        serviceCharges: Number(invoiceForm.serviceCharges) || 0,
        paymentTerms: invoiceForm.paymentTerms,
        notes: invoiceForm.notes,
        issueImmediately: invoiceForm.issueImmediately,
      });
      await refreshAfterMutation('Commercial invoice created');
      setInvoiceModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to create invoice');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIssueInvoice(inv: Invoice) {
    try {
      await api.invoices.issue(inv.id);
      await refreshAfterMutation(`Invoice ${inv.invoiceNumber} issued and locked`);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to issue invoice');
    }
  }

  async function handleSaveAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustInvoice) return;
    const rawAmt = Number(adjustForm.amount);
    if (!Number.isFinite(rawAmt) || rawAmt === 0) {
      addToast('error', 'Enter a non-zero adjustment amount.');
      return;
    }
    const signedAmount =
      adjustForm.type === 'CREDIT_NOTE' ? -Math.abs(rawAmt) : Math.abs(rawAmt);
    setSubmitting(true);
    try {
      await api.invoices.addAdjustment(adjustInvoice.id, {
        type: adjustForm.type,
        amount: signedAmount,
        reason: adjustForm.reason.trim() || 'Invoice commercial adjustment',
      });
      await refreshAfterMutation(`Adjustment logged on ${adjustInvoice.invoiceNumber}`);
      setAdjustInvoice(null);
      setAdjustForm({ type: 'CREDIT_NOTE', amount: '', reason: '' });
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to log invoice adjustment');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    const amountNum = Number(paymentForm.amount);
    if (!paymentForm.invoiceId || !Number.isFinite(amountNum) || amountNum <= 0) {
      addToast('error', 'Select an invoice and enter a valid payment amount.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.payments.record({
        invoiceId: Number(paymentForm.invoiceId),
        amount: amountNum,
        paymentDate: paymentForm.paymentDate,
        paymentMethod: paymentForm.paymentMethod,
        transactionRef: paymentForm.transactionRef,
        notes: paymentForm.notes,
      });
      await refreshAfterMutation(
        `Payment ${res.payment.receiptNumber} recorded (${formatPKR(amountNum, sym)})`
      );
      setPaymentModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  }

  function openQuotationPdf(q: Quotation, specificVersion?: QuotationVersion) {
    const version =
      specificVersion ||
      q.versions.find((v) => v.versionNumber === q.currentVersionNumber) ||
      q.versions[q.versions.length - 1];
    if (!version) return;
    onOpenDocument(
      buildQuotationPdf({
        quotation: q,
        version,
        customer: data.customers.find((c) => c.id === q.customerId),
        branch: data.branches.find((b) => b.id === q.branchId),
        settings: data.settings,
      })
    );
  }

  function openSalesOrderPdf(order: SalesOrder) {
    onOpenDocument(
      buildSalesOrderPdf({
        order,
        customer: data.customers.find((c) => c.id === order.customerId),
        branch: data.branches.find((b) => b.id === order.branchId),
        settings: data.settings,
      })
    );
  }

  function openInvoicePdf(inv: Invoice) {
    onOpenDocument(
      buildInvoicePdf({
        invoice: inv,
        customer: data.customers.find((c) => c.id === inv.customerId),
        branch: data.branches.find((b) => b.id === inv.branchId),
        settings: data.settings,
      })
    );
  }

  function openPaymentReceiptPdf(pay: Payment) {
    onOpenDocument(
      buildPaymentReceiptPdf({
        payment: pay,
        invoice: data.invoices.find((i) => i.id === pay.invoiceId),
        customer: data.customers.find((c) => c.id === pay.customerId),
        branch: data.branches.find((b) => b.id === pay.branchId),
        settings: data.settings,
      })
    );
  }

  // Table column definitions
  const quotationCols: DataTableColumn<Quotation>[] = [
    {
      key: 'quotationNumber',
      header: 'Quotation #',
      sortable: true,
      render: (q) => (
        <div>
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5] font-mono text-xs">
            {q.quotationNumber}
          </div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            v{q.currentVersionNumber} · {q.branchName}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      sortable: true,
      render: (q) => (
        <div>
          <div className="font-semibold text-[#14161A] dark:text-[#F2F4F5]">
            {q.customerName || 'Customer'}
          </div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            Valid until {formatDate(q.validUntil)}
          </div>
        </div>
      ),
    },
    {
      key: 'grandTotal',
      header: 'Current Value',
      align: 'right',
      render: (q) => {
        const latest =
          q.versions.find((v) => v.versionNumber === q.currentVersionNumber) ||
          q.versions[q.versions.length - 1];
        return (
          <span className="font-bold tabular-nums text-[#14161A] dark:text-[#F2F4F5]">
            {formatPKR(latest?.grandTotal || 0, sym)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (q) => (
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
            QUOTATION_STATUS_BADGE[q.status]
          }`}
        >
          {q.status.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (q) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openQuotationPdf(q)}
            title="Preview / Print Latest Quotation PDF"
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] hover:bg-[#E7EAEC] dark:hover:bg-[#2A2F35] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setVersionHistoryQuote(q)}
            title="View Version History"
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] hover:bg-[#E7EAEC] dark:hover:bg-[#2A2F35] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1 cursor-pointer"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>v{q.currentVersionNumber} ({q.versions.length})</span>
          </button>
          {canManageQuotes && q.status !== 'CONVERTED' && (
            <button
              type="button"
              onClick={() => openReviseQuotationModal(q)}
              className="px-2.5 py-1.5 rounded-full bg-[#E5EFFF] dark:bg-[#1E2E4A] text-[#1D4ED8] dark:text-[#93C5FD] text-xs font-bold cursor-pointer"
            >
              Revise
            </button>
          )}
          {canManageQuotes &&
            q.status !== 'ACCEPTED' &&
            q.status !== 'CONVERTED' &&
            canTransitionQuotation(q.status, 'ACCEPTED') && (
              <button
                type="button"
                onClick={() => handleQuotationStatusChange(q, 'ACCEPTED')}
                className="px-2.5 py-1.5 rounded-full bg-[#DCFCE7] dark:bg-[#163124] text-[#15803D] dark:text-[#6EE7B7] text-xs font-bold cursor-pointer"
              >
                Accept
              </button>
            )}
          {canManageQuotes && canManageOrders && q.status === 'ACCEPTED' && (
            <button
              type="button"
              onClick={() => handleConvertQuotation(q)}
              className="px-3 py-1.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <ArrowRightCircle className="w-3.5 h-3.5" />
              <span>Convert to Order</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const orderCols: DataTableColumn<SalesOrder>[] = [
    {
      key: 'orderNumber',
      header: 'Order #',
      sortable: true,
      render: (o) => (
        <div>
          <div className="font-bold font-mono text-xs text-[#14161A] dark:text-[#F2F4F5]">
            {o.orderNumber}
          </div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            {o.sourceQuotationNumber ? `From ${o.sourceQuotationNumber}` : 'Direct Order'} · {o.branchName}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Delivery',
      sortable: true,
      render: (o) => (
        <div>
          <div className="font-semibold text-[#14161A] dark:text-[#F2F4F5]">{o.customerName}</div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            Expected: {formatDate(o.expectedDeliveryDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'grandTotal',
      header: 'Order Value',
      align: 'right',
      sortable: true,
      render: (o) => (
        <span className="font-bold tabular-nums text-[#14161A] dark:text-[#F2F4F5]">
          {formatPKR(o.grandTotal, sym)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => {
        const nextStatuses = getAllowedSalesOrderTransitions(o.status);
        return (
          <div className="flex flex-col gap-1">
            <span
              className={`inline-flex w-fit items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                ORDER_STATUS_BADGE[o.status]
              }`}
            >
              {o.status.replace(/_/g, ' ')}
            </span>
            {canManageOrders && nextStatuses.length > 0 && (
              <select
                aria-label={`Change status for ${o.orderNumber}`}
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleOrderStatusChange(o, e.target.value as SalesOrderStatus);
                  }
                }}
                className="text-[11px] rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#1F2328] text-[#14161A] dark:text-[#F2F4F5] px-2 py-1"
              >
                <option value="">Advance status...</option>
                {nextStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (o) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openSalesOrderPdf(o)}
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] hover:bg-[#E7EAEC] dark:hover:bg-[#2A2F35] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          {canManageInvoices && o.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => openNewInvoiceModal(o)}
              className="px-3 py-1.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Invoice</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const invoiceCols: DataTableColumn<Invoice>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      sortable: true,
      render: (inv) => (
        <div>
          <div className="flex items-center gap-1.5 font-bold font-mono text-xs text-[#14161A] dark:text-[#F2F4F5]">
            <span>{inv.invoiceNumber}</span>
            {inv.status !== 'DRAFT' && (
              <span title="Issued invoice is locked; use Credit/Debit Note for adjustments">
                <Lock className="w-3 h-3 text-[#636B76]" />
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            {inv.salesOrderNumber || 'Direct'} · Due {formatDate(inv.dueDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      sortable: true,
      render: (inv) => (
        <div>
          <div className="font-semibold text-[#14161A] dark:text-[#F2F4F5]">{inv.customerName}</div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">{inv.branchName}</div>
        </div>
      ),
    },
    {
      key: 'grandTotal',
      header: 'Total / Paid / Due',
      align: 'right',
      render: (inv) => (
        <div className="text-right tabular-nums">
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">
            {formatPKR(inv.grandTotal, sym)}
          </div>
          <div className="text-[11px] text-[#15803D] dark:text-[#6EE7B7]">
            Paid: {formatPKR(inv.paidAmount, sym)}
          </div>
          {inv.remainingAmount > 0.01 && (
            <div className="text-[11px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
              Due: {formatPKR(inv.remainingAmount, sym)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (inv) => (
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
            INVOICE_STATUS_BADGE[inv.status]
          }`}
        >
          {inv.status.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (inv) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openInvoicePdf(inv)}
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] hover:bg-[#E7EAEC] dark:hover:bg-[#2A2F35] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          {canManageInvoices && inv.status === 'DRAFT' && (
            <button
              type="button"
              onClick={() => handleIssueInvoice(inv)}
              className="px-2.5 py-1.5 rounded-full bg-[#E5EFFF] dark:bg-[#1E2E4A] text-[#1D4ED8] dark:text-[#93C5FD] text-xs font-bold cursor-pointer"
            >
              Issue
            </button>
          )}
          {canManageInvoices && inv.status !== 'DRAFT' && inv.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => {
                setAdjustInvoice(inv);
                setAdjustForm({ type: 'CREDIT_NOTE', amount: '', reason: '' });
              }}
              className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1 cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Adjust</span>
            </button>
          )}
          {canManagePayments &&
            inv.status !== 'DRAFT' &&
            inv.status !== 'CANCELLED' &&
            inv.remainingAmount > 0.01 && (
              <button
                type="button"
                onClick={() => openRecordPaymentModal(inv)}
                className="px-3 py-1.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Pay</span>
              </button>
            )}
        </div>
      ),
    },
  ];

  const paymentCols: DataTableColumn<Payment>[] = [
    {
      key: 'receiptNumber',
      header: 'Receipt #',
      sortable: true,
      render: (p) => (
        <div>
          <div className="font-bold font-mono text-xs text-[#14161A] dark:text-[#F2F4F5]">
            {p.receiptNumber}
          </div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            {formatDate(p.paymentDate)} · {p.branchName}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Invoice',
      sortable: true,
      render: (p) => (
        <div>
          <div className="font-semibold text-[#14161A] dark:text-[#F2F4F5]">{p.customerName}</div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C] font-mono">
            Invoice: {p.invoiceNumber || `#${p.invoiceId}`}
          </div>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method / Ref',
      render: (p) => (
        <div>
          <div className="font-semibold text-[#14161A] dark:text-[#F2F4F5]">{p.paymentMethod}</div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            {p.transactionRef || 'No reference'}
          </div>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount Received',
      align: 'right',
      sortable: true,
      render: (p) => (
        <span
          className={`font-bold tabular-nums ${
            p.isVoided ? 'line-through text-[#636B76]' : 'text-[#15803D] dark:text-[#6EE7B7]'
          }`}
        >
          {formatPKR(p.amount, sym)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Receipt PDF',
      align: 'right',
      render: (p) => (
        <button
          type="button"
          onClick={() => openPaymentReceiptPdf(p)}
          className="px-3 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] hover:bg-[#E7EAEC] dark:hover:bg-[#2A2F35] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] inline-flex items-center gap-1 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Receipt PDF</span>
        </button>
      ),
    },
  ];

  // Summary KPIs
  const kpiPendingQuotes = data.quotations.filter(
    (q) =>
      (!selectedBranchId || q.branchId === selectedBranchId) &&
      ['DRAFT', 'SENT', 'UNDER_NEGOTIATION'].includes(q.status)
  ).length;
  const kpiActiveOrders = data.salesOrders.filter(
    (o) =>
      (!selectedBranchId || o.branchId === selectedBranchId) &&
      !['COMPLETED', 'CANCELLED'].includes(o.status)
  ).length;
  const kpiOutstanding = data.invoices
    .filter(
      (i) =>
        (!selectedBranchId || i.branchId === selectedBranchId) &&
        i.status !== 'DRAFT' &&
        i.status !== 'CANCELLED'
    )
    .reduce((sum, i) => sum + i.remainingAmount, 0);
  const kpiCollected = data.payments
    .filter((p) => !p.isVoided && (!selectedBranchId || p.branchId === selectedBranchId))
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#14161A] dark:text-[#F2F4F5]">
            Sales Pipeline &amp; Billing
          </h1>
          <p className="text-sm text-[#636B76] dark:text-[#8A929C]">
            Versioned quotations, confirmed machinery orders, locked invoices, and customer payment receipts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageQuotes && (
            <button
              type="button"
              onClick={openNewQuotationModal}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Quotation</span>
            </button>
          )}
          {canManageInvoices && (
            <button
              type="button"
              onClick={() => openNewInvoiceModal()}
              className="min-h-[40px] px-4 py-2 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-[#14161A] dark:text-[#F2F4F5] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4 text-[#17807D]" />
              <span>Direct Invoice</span>
            </button>
          )}
          {canManagePayments && (
            <button
              type="button"
              onClick={() => openRecordPaymentModal()}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#17807D] hover:bg-[#136B68] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-4 h-4" />
              <span>Record Payment</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Pastel Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[22px] p-5 bg-[#C9C3F5] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Open Quotations</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{kpiPendingQuotes}</div>
          <div className="text-xs opacity-75 mt-1">Draft, Sent &amp; Negotiation</div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#A9C8FA] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Active Sales Orders</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{kpiActiveOrders}</div>
          <div className="text-xs opacity-75 mt-1">In fulfillment pipeline</div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#F6E7A1] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Customer Receivables</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{formatPKR(kpiOutstanding, sym)}</div>
          <div className="text-xs opacity-75 mt-1">Pending invoice balance</div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#92E2B3] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Payments Collected</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{formatPKR(kpiCollected, sym)}</div>
          <div className="text-xs opacity-75 mt-1">Verified receipts issued</div>
        </div>
      </div>

      {/* Sub-Tabs & Status Filter */}
      <div className="bg-white dark:bg-[#181B1F] rounded-[24px] p-5 border border-[#E3E6E8]/70 dark:border-[#2A2F35] shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs<SalesSubTab>
            layoutId="salesSubTabs"
            ariaLabel="Sales sections"
            value={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setStatusFilter('ALL');
            }}
            items={[
              ...(canViewQuotes
                ? ([
                    {
                      key: 'quotations',
                      label: 'Quotations',
                      count: data.quotations.length,
                      icon: <FileText className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<SalesSubTab>[])
                : []),
              ...(canViewOrders
                ? ([
                    {
                      key: 'orders',
                      label: 'Sales Orders',
                      count: data.salesOrders.length,
                      icon: <ClipboardList className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<SalesSubTab>[])
                : []),
              ...(canViewInvoices
                ? ([
                    {
                      key: 'invoices',
                      label: 'Invoices',
                      count: data.invoices.length,
                      icon: <FileCheck2 className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<SalesSubTab>[])
                : []),
              ...(canViewPayments
                ? ([
                    {
                      key: 'payments',
                      label: 'Payments',
                      count: data.payments.length,
                      icon: <CreditCard className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<SalesSubTab>[])
                : []),
            ]}
          />

          {activeTab !== 'payments' && (
            <div className="w-48">
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                options={
                  activeTab === 'quotations'
                    ? [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'DRAFT', label: 'Draft' },
                        { value: 'SENT', label: 'Sent' },
                        { value: 'UNDER_NEGOTIATION', label: 'Under Negotiation' },
                        { value: 'ACCEPTED', label: 'Accepted' },
                        { value: 'CONVERTED', label: 'Converted' },
                        { value: 'REJECTED', label: 'Rejected' },
                        { value: 'EXPIRED', label: 'Expired' },
                      ]
                    : activeTab === 'orders'
                    ? [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'PENDING', label: 'Pending' },
                        { value: 'CONFIRMED', label: 'Confirmed' },
                        { value: 'PROCUREMENT_REQUIRED', label: 'Procurement Required' },
                        { value: 'IN_PROGRESS', label: 'In Progress' },
                        { value: 'READY_FOR_DELIVERY', label: 'Ready for Delivery' },
                        { value: 'PARTIALLY_DELIVERED', label: 'Partially Delivered' },
                        { value: 'DELIVERED', label: 'Delivered' },
                        { value: 'COMPLETED', label: 'Completed' },
                        { value: 'CANCELLED', label: 'Cancelled' },
                      ]
                    : [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'DRAFT', label: 'Draft' },
                        { value: 'ISSUED', label: 'Issued' },
                        { value: 'PARTIALLY_PAID', label: 'Partially Paid' },
                        { value: 'PAID', label: 'Paid' },
                        { value: 'OVERDUE', label: 'Overdue' },
                        { value: 'CANCELLED', label: 'Cancelled' },
                      ]
                }
              />
            </div>
          )}
        </div>

        {activeTab === 'quotations' && (
          <DataTable
            tableId="taiho_quotations"
            data={quotations}
            columns={quotationCols}
            keyExtractor={(q) => q.id}
            searchPlaceholder="Search quotation #, customer, branch..."
            emptyMessage="No quotations found for this branch/filter."
          />
        )}
        {activeTab === 'orders' && (
          <DataTable
            tableId="taiho_sales_orders"
            data={salesOrders}
            columns={orderCols}
            keyExtractor={(o) => o.id}
            searchPlaceholder="Search sales order #, customer, quotation..."
            emptyMessage="No sales orders found."
          />
        )}
        {activeTab === 'invoices' && (
          <DataTable
            tableId="taiho_invoices"
            data={invoices}
            columns={invoiceCols}
            keyExtractor={(i) => i.id}
            searchPlaceholder="Search invoice #, customer, sales order..."
            emptyMessage="No invoices found."
          />
        )}
        {activeTab === 'payments' && (
          <DataTable
            tableId="taiho_payments"
            data={payments}
            columns={paymentCols}
            keyExtractor={(p) => p.id}
            searchPlaceholder="Search receipt #, customer, invoice, bank reference..."
            emptyMessage="No payment receipts recorded yet."
          />
        )}
      </div>

      {/* Quotation Create / Revise Modal */}
      <Modal
        isOpen={quoteModalOpen}
        onClose={() => setQuoteModalOpen(false)}
        title={
          revisingQuotation
            ? `Revise Quotation ${revisingQuotation.quotationNumber} (New v${
                revisingQuotation.currentVersionNumber + 1
              })`
            : 'Create Commercial Quotation'
        }
        subtitle={
          revisingQuotation
            ? 'Previous versions remain permanently locked and printable.'
            : 'Internal purchase costs are hidden from customer-facing PDFs.'
        }
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveQuotation} className="space-y-4">
          {!revisingQuotation ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Branch</label>
                <select
                  value={quoteForm.branchId}
                  onChange={(e) => setQuoteForm({ ...quoteForm, branchId: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm text-[#14161A] dark:text-[#F2F4F5]"
                  required
                >
                  {visibleBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">Customer</label>
                <select
                  value={quoteForm.customerId}
                  onChange={(e) => setQuoteForm({ ...quoteForm, customerId: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm text-[#14161A] dark:text-[#F2F4F5]"
                  required
                >
                  <option value={0}>Select customer...</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.city})
                    </option>
                  ))}
                </select>
              </div>
              <DatePicker
                label="Valid Until"
                value={quoteForm.validUntil}
                onChange={(val) => setQuoteForm({ ...quoteForm, validUntil: val })}
                required
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#636B76] mb-1">
                  Revision Reason / Negotiation Note
                </label>
                <input
                  type="text"
                  value={quoteForm.revisionNote}
                  onChange={(e) => setQuoteForm({ ...quoteForm, revisionNote: e.target.value })}
                  placeholder="e.g. Updated hydraulic press price & delivery terms"
                  className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm text-[#14161A] dark:text-[#F2F4F5]"
                  required
                />
              </div>
              <DatePicker
                label="Valid Until"
                value={quoteForm.validUntil}
                onChange={(val) => setQuoteForm({ ...quoteForm, validUntil: val })}
                required
              />
            </div>
          )}

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#636B76]">
                Machinery &amp; Service Line Items
              </span>
              <button
                type="button"
                onClick={() =>
                  setQuoteForm({ ...quoteForm, items: [...quoteForm.items, makeBlankLineItem()] })
                }
                className="text-xs font-bold text-[#17807D] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {quoteForm.items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 p-2.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
                >
                  <div className="col-span-12 md:col-span-4">
                    <select
                      value={item.productId || ''}
                      onChange={(e) =>
                        handleLineItemProductChange(quoteForm.items, idx, e.target.value, (next) =>
                          setQuoteForm({ ...quoteForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs text-[#14161A] dark:text-[#F2F4F5] mb-1"
                    >
                      <option value="">Pick catalog product (or type custom)...</option>
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          quoteForm.items,
                          idx,
                          'description',
                          e.target.value,
                          (next) => setQuoteForm({ ...quoteForm, items: next })
                        )
                      }
                      placeholder="Item description"
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs text-[#14161A] dark:text-[#F2F4F5]"
                      required
                    />
                  </div>
                  <div className="col-span-3 md:col-span-2">
                    <label className="block text-[10px] font-bold text-[#636B76] mb-0.5">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          quoteForm.items,
                          idx,
                          'quantity',
                          Number(e.target.value),
                          (next) => setQuoteForm({ ...quoteForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs text-[#14161A] dark:text-[#F2F4F5]"
                    />
                  </div>
                  <div className="col-span-4 md:col-span-2">
                    <label className="block text-[10px] font-bold text-[#636B76] mb-0.5">Unit Price</label>
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          quoteForm.items,
                          idx,
                          'unitPrice',
                          Number(e.target.value),
                          (next) => setQuoteForm({ ...quoteForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs text-[#14161A] dark:text-[#F2F4F5]"
                    />
                  </div>
                  <div className="col-span-3 md:col-span-2">
                    <label className="block text-[10px] font-bold text-[#636B76] mb-0.5">Disc %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={item.discountPercent}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          quoteForm.items,
                          idx,
                          'discountPercent',
                          Number(e.target.value),
                          (next) => setQuoteForm({ ...quoteForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs text-[#14161A] dark:text-[#F2F4F5]"
                    />
                  </div>
                  <div className="col-span-2 md:col-span-2 flex flex-col items-end justify-between">
                    <span className="text-[11px] font-extrabold tabular-nums text-[#14161A] dark:text-[#F2F4F5]">
                      {formatPKR(item.lineTotal, sym)}
                    </span>
                    {quoteForm.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setQuoteForm({
                            ...quoteForm,
                            items: quoteForm.items.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-red-500 hover:text-red-600 p-1 cursor-pointer"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Commercial Charges & Totals */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#636B76] mb-1">Discount ({sym})</label>
              <input
                type="number"
                min={0}
                value={quoteForm.discountAmount}
                onChange={(e) =>
                  setQuoteForm({ ...quoteForm, discountAmount: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#636B76] mb-1">Tax Rate (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={quoteForm.taxRate}
                onChange={(e) => setQuoteForm({ ...quoteForm, taxRate: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#636B76] mb-1">Transport</label>
              <input
                type="number"
                min={0}
                value={quoteForm.transportCharges}
                onChange={(e) =>
                  setQuoteForm({ ...quoteForm, transportCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#636B76] mb-1">Installation</label>
              <input
                type="number"
                min={0}
                value={quoteForm.installationCharges}
                onChange={(e) =>
                  setQuoteForm({ ...quoteForm, installationCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#636B76] mb-1">Service Fee</label>
              <input
                type="number"
                min={0}
                value={quoteForm.serviceCharges}
                onChange={(e) =>
                  setQuoteForm({ ...quoteForm, serviceCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Delivery Timeline</label>
              <input
                type="text"
                value={quoteForm.deliveryTimeline}
                onChange={(e) => setQuoteForm({ ...quoteForm, deliveryTimeline: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Payment Terms</label>
              <input
                type="text"
                value={quoteForm.paymentTerms}
                onChange={(e) => setQuoteForm({ ...quoteForm, paymentTerms: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-[#17807D] text-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div>Subtotal: {formatPKR(quoteTotals.subtotal, sym)}</div>
              <div>
                Tax ({quoteForm.taxRate}%): {formatPKR(quoteTotals.taxAmount, sym)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wider opacity-80">Quotation Grand Total</div>
              <div className="text-xl font-extrabold tabular-nums">
                {formatPKR(quoteTotals.grandTotal, sym)}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuoteModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : revisingQuotation
                ? `Save Revision v${revisingQuotation.currentVersionNumber + 1}`
                : 'Create Quotation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quotation Version History Modal */}
      <Modal
        isOpen={Boolean(versionHistoryQuote)}
        onClose={() => setVersionHistoryQuote(null)}
        title={`Version History — ${versionHistoryQuote?.quotationNumber || ''}`}
        subtitle="Inspect or print any historical revision sent to the customer"
        maxWidth="lg"
      >
        {versionHistoryQuote && (
          <div className="space-y-3">
            {[...versionHistoryQuote.versions]
              .sort((a, b) => b.versionNumber - a.versionNumber)
              .map((ver) => (
                <div
                  key={ver.id}
                  className="p-4 rounded-2xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#17807D] text-white text-[11px] font-bold">
                        Version {ver.versionNumber}
                      </span>
                      {ver.versionNumber === versionHistoryQuote.currentVersionNumber && (
                        <span className="px-2 py-0.5 rounded-full bg-[#D4F56B] text-[#14161A] text-[10px] font-extrabold">
                          CURRENT
                        </span>
                      )}
                      <span className="text-xs text-[#636B76] dark:text-[#8A929C]">
                        {formatDate(ver.revisedAt)} by {ver.revisedByName}
                      </span>
                    </div>
                    <p className="text-xs text-[#14161A] dark:text-[#F2F4F5] mt-1.5">
                      {ver.revisionNote || 'Initial quotation'}
                    </p>
                    <p className="text-xs font-bold text-[#17807D] mt-1 tabular-nums">
                      Total: {formatPKR(ver.grandTotal, sym)} · {ver.items.length} line item(s)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openQuotationPdf(versionHistoryQuote, ver)}
                    className="px-3.5 py-2 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print v{ver.versionNumber} PDF</span>
                  </button>
                </div>
              ))}
          </div>
        )}
      </Modal>

      {/* Invoice Create Modal */}
      <Modal
        isOpen={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="Create Commercial Invoice"
        subtitle="Issued invoices lock automatically; post-issue changes use Credit/Debit Notes."
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveInvoice} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Branch</label>
              <select
                value={invoiceForm.branchId}
                onChange={(e) => setInvoiceForm({ ...invoiceForm, branchId: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                {visibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Customer</label>
              <select
                value={invoiceForm.customerId}
                onChange={(e) =>
                  setInvoiceForm({ ...invoiceForm, customerId: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              >
                <option value={0}>Select customer...</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <DatePicker
              label="Due Date"
              value={invoiceForm.dueDate}
              onChange={(val) => setInvoiceForm({ ...invoiceForm, dueDate: val })}
              required
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#636B76]">
                Invoice Items
              </span>
              <button
                type="button"
                onClick={() =>
                  setInvoiceForm({
                    ...invoiceForm,
                    items: [...invoiceForm.items, makeBlankLineItem()],
                  })
                }
                className="text-xs font-bold text-[#17807D] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {invoiceForm.items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 p-2.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
                >
                  <div className="col-span-12 md:col-span-5">
                    <select
                      value={item.productId || ''}
                      onChange={(e) =>
                        handleLineItemProductChange(invoiceForm.items, idx, e.target.value, (next) =>
                          setInvoiceForm({ ...invoiceForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs mb-1"
                    >
                      <option value="">Select catalog product...</option>
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          invoiceForm.items,
                          idx,
                          'description',
                          e.target.value,
                          (next) => setInvoiceForm({ ...invoiceForm, items: next })
                        )
                      }
                      placeholder="Item description"
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                      required
                    />
                  </div>
                  <div className="col-span-4 md:col-span-2">
                    <label className="block text-[10px] font-bold text-[#636B76]">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          invoiceForm.items,
                          idx,
                          'quantity',
                          Number(e.target.value),
                          (next) => setInvoiceForm({ ...invoiceForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div className="col-span-4 md:col-span-3">
                    <label className="block text-[10px] font-bold text-[#636B76]">Unit Price</label>
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) =>
                        handleLineItemFieldChange(
                          invoiceForm.items,
                          idx,
                          'unitPrice',
                          Number(e.target.value),
                          (next) => setInvoiceForm({ ...invoiceForm, items: next })
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div className="col-span-4 md:col-span-2 flex flex-col items-end justify-between">
                    <span className="text-xs font-bold tabular-nums">
                      {formatPKR(item.lineTotal, sym)}
                    </span>
                    {invoiceForm.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setInvoiceForm({
                            ...invoiceForm,
                            items: invoiceForm.items.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-red-500 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#17807D] text-white p-4">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={invoiceForm.issueImmediately}
                onChange={(e) =>
                  setInvoiceForm({ ...invoiceForm, issueImmediately: e.target.checked })
                }
                className="rounded"
              />
              <span>Issue immediately &amp; lock invoice</span>
            </label>
            <div className="text-right">
              <div className="text-[11px] uppercase opacity-80">Invoice Total</div>
              <div className="text-xl font-extrabold tabular-nums">
                {formatPKR(invoiceTotals.grandTotal, sym)}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setInvoiceModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Credit / Debit Note Adjustment Modal */}
      <Modal
        isOpen={Boolean(adjustInvoice)}
        onClose={() => setAdjustInvoice(null)}
        title={`Log Adjustment — ${adjustInvoice?.invoiceNumber || ''}`}
        subtitle="Issued invoices are immutable; log a Credit Note or Debit Note for audit traceability."
        maxWidth="md"
      >
        <form onSubmit={handleSaveAdjustment} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Adjustment Type</label>
            <select
              value={adjustForm.type}
              onChange={(e) =>
                setAdjustForm({
                  ...adjustForm,
                  type: e.target.value as 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'CORRECTION',
                })
              }
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            >
              <option value="CREDIT_NOTE">Credit Note (Reduces Invoice Total)</option>
              <option value="DEBIT_NOTE">Debit Note (Increases Invoice Total)</option>
              <option value="CORRECTION">Commercial Correction (Positive)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Amount ({sym})</label>
            <input
              type="number"
              min={1}
              step="0.01"
              value={adjustForm.amount}
              onChange={(e) => setAdjustForm({ ...adjustForm, amount: e.target.value })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Reason / Audit Note</label>
            <textarea
              rows={2}
              value={adjustForm.reason}
              onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
              placeholder="e.g. Discount negotiated after commissioning"
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdjustInvoice(null)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title="Record Customer Payment"
        subtitle="Generates an official sequential Payment Receipt and updates invoice balance automatically"
        maxWidth="md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Invoice</label>
            <select
              value={paymentForm.invoiceId}
              onChange={(e) => {
                const invId = Number(e.target.value);
                const found = openInvoicesForPayment.find((i) => i.id === invId);
                setPaymentForm({
                  ...paymentForm,
                  invoiceId: invId,
                  amount: found ? String(found.remainingAmount) : '',
                });
              }}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            >
              <option value={0}>Select outstanding invoice...</option>
              {openInvoicesForPayment.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.customerName} (Due: {formatPKR(inv.remainingAmount, sym)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Amount ({sym})</label>
              <input
                type="number"
                min={1}
                step="0.01"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <DatePicker
              label="Payment Date"
              value={paymentForm.paymentDate}
              onChange={(val) => setPaymentForm({ ...paymentForm, paymentDate: val })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Payment Method</label>
              <select
                value={paymentForm.paymentMethod}
                onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                {data.settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Transaction / Cheque Ref</label>
              <input
                type="text"
                value={paymentForm.transactionRef}
                onChange={(e) => setPaymentForm({ ...paymentForm, transactionRef: e.target.value })}
                placeholder="e.g. IBFT-88241"
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Notes</label>
            <input
              type="text"
              value={paymentForm.notes}
              onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
              placeholder="Optional remarks"
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Recording...' : 'Record Payment'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

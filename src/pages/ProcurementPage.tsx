import React, { useMemo, useState } from 'react';
import {
  Building2,
  CreditCard,
  PackageCheck,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { api } from '../services/api.ts';
import {
  AuthUser,
  GoodsReceipt,
  PurchaseOrder,
  PurchaseOrderStatus,
  Supplier,
  SupplierPayment,
} from '../types/index.ts';
import { DataTable, DataTableColumn } from '../components/common/DataTable.tsx';
import { Modal } from '../components/common/Modal.tsx';
import { SegmentedTabs, SegmentedTabItem } from '../components/common/DesignSystem.tsx';
import { DatePicker } from '../components/common/DatePicker.tsx';
import { formatDate, formatPKR } from '../utils/formatters.ts';
import {
  getAllowedPurchaseOrderTransitions,
  getLocalPakistanDate,
  roundMoney,
  shiftPakistanDate,
} from '../utils/taihoMath.ts';
import { filterByAllowedBranches, hasPermission } from '../utils/rbac.ts';
import { buildPurchaseOrderPdf, PrintableDocument } from '../utils/documentPdf.ts';

interface ProcurementPageProps {
  currentUser: AuthUser;
  onOpenDocument: (doc: PrintableDocument) => void;
}

type ProcurementTab = 'pos' | 'suppliers' | 'receipts' | 'payments';

const PO_STATUS_BADGE: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'bg-[#F3F5F6] text-[#636B76] dark:bg-[#1F2328] dark:text-[#8A929C]',
  SENT: 'bg-[#E5EFFF] text-[#1D4ED8] dark:bg-[#1E2E4A] dark:text-[#93C5FD]',
  CONFIRMED: 'bg-[#CCFBF1] text-[#0F766E] dark:bg-[#133330] dark:text-[#5EEAD4]',
  PARTIALLY_RECEIVED: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3A2B14] dark:text-[#FCD34D]',
  RECEIVED: 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]',
  CANCELLED: 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#3A1C1E] dark:text-[#FCA5A5]',
};

interface DraftPoLine {
  productId: number | null;
  sku: string;
  description: string;
  unit: string;
  quantity: number;
  unitCost: number;
}

export const ProcurementPage: React.FC<ProcurementPageProps> = ({
  currentUser,
  onOpenDocument,
}) => {
  const { data, selectedBranchId, refreshAfterMutation, addToast } = useAppStore();
  const sym = data.settings.currencySymbol || 'Rs.';

  const canManageSuppliers = hasPermission(currentUser, 'suppliers.manage');
  const canManagePurchases = hasPermission(currentUser, 'purchases.manage');

  const [activeTab, setActiveTab] = useState<ProcurementTab>('pos');
  const [submitting, setSubmitting] = useState(false);

  const defaultBranchId = useMemo(() => {
    if (selectedBranchId > 0) return selectedBranchId;
    if (currentUser.allowedBranchIds.length > 0) return currentUser.allowedBranchIds[0];
    return data.branches[0]?.id || 1;
  }, [selectedBranchId, currentUser.allowedBranchIds, data.branches]);

  const visibleBranches = useMemo(() => {
    if (currentUser.roles.includes('admin') || currentUser.allowedBranchIds.length === 0) {
      return data.branches;
    }
    return data.branches.filter((b) => currentUser.allowedBranchIds.includes(b.id));
  }, [data.branches, currentUser]);

  // Supplier modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    city: 'Lahore',
    address: '',
    openingBalance: '0',
    notes: '',
  });

  // Purchase Order modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poForm, setPoForm] = useState({
    branchId: defaultBranchId,
    supplierId: 0,
    relatedSalesOrderId: 0,
    purchaseDate: getLocalPakistanDate(),
    expectedDeliveryDate: shiftPakistanDate(14),
    paymentTerms: '30% Advance, 70% on Inspection',
    taxAmount: 0,
    freightCharges: 0,
    notes: '',
    status: 'CONFIRMED' as PurchaseOrderStatus,
    items: [
      { productId: null, sku: '', description: '', unit: 'Unit', quantity: 1, unitCost: 0 },
    ] as DraftPoLine[],
  });

  // Goods Receipt modal
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [grnDate, setGrnDate] = useState(getLocalPakistanDate());
  const [grnNotes, setGrnNotes] = useState('');
  const [grnItems, setGrnItems] = useState<
    Array<{
      productId: number | null;
      description: string;
      remaining: number;
      receivedQuantity: number;
      serialsText: string;
    }>
  >([]);

  // Supplier Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    supplierId: 0,
    purchaseOrderId: 0,
    branchId: defaultBranchId,
    paymentDate: getLocalPakistanDate(),
    amount: '',
    paymentMethod: data.settings.paymentMethods[0] || 'Bank Transfer',
    transactionRef: '',
    notes: '',
  });

  const purchaseOrders = useMemo(
    () => filterByAllowedBranches(data.purchaseOrders, currentUser, selectedBranchId),
    [data.purchaseOrders, currentUser, selectedBranchId]
  );

  const goodsReceipts = useMemo(
    () => filterByAllowedBranches(data.goodsReceipts, currentUser, selectedBranchId),
    [data.goodsReceipts, currentUser, selectedBranchId]
  );

  const supplierPayments = useMemo(
    () => filterByAllowedBranches(data.supplierPayments, currentUser, selectedBranchId),
    [data.supplierPayments, currentUser, selectedBranchId]
  );

  const poDraftSubtotal = useMemo(
    () =>
      roundMoney(
        poForm.items.reduce(
          (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitCost) || 0),
          0
        )
      ),
    [poForm.items]
  );

  const poDraftGrandTotal = roundMoney(
    poDraftSubtotal + (Number(poForm.taxAmount) || 0) + (Number(poForm.freightCharges) || 0)
  );

  function openNewPoModal() {
    setPoForm({
      branchId: defaultBranchId,
      supplierId: data.suppliers[0]?.id || 0,
      relatedSalesOrderId: 0,
      purchaseDate: getLocalPakistanDate(),
      expectedDeliveryDate: shiftPakistanDate(14),
      paymentTerms: '30% Advance, 70% on Inspection',
      taxAmount: 0,
      freightCharges: 0,
      notes: '',
      status: 'CONFIRMED',
      items: [{ productId: null, sku: '', description: '', unit: 'Unit', quantity: 1, unitCost: 0 }],
    });
    setPoModalOpen(true);
  }

  function openReceiveGoodsModal(po: PurchaseOrder) {
    setReceivingPo(po);
    setGrnDate(getLocalPakistanDate());
    setGrnNotes('');
    setGrnItems(
      po.items.map((it) => {
        const remaining = Math.max(0, it.quantity - (it.receivedQuantity || 0));
        return {
          productId: it.productId,
          description: it.description,
          remaining,
          receivedQuantity: remaining,
          serialsText: '',
        };
      })
    );
  }

  async function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierForm.name.trim()) return;
    setSubmitting(true);
    try {
      await api.suppliers.create({
        name: supplierForm.name.trim(),
        contactPerson: supplierForm.contactPerson.trim(),
        phone: supplierForm.phone.trim(),
        email: supplierForm.email.trim(),
        city: supplierForm.city.trim(),
        address: supplierForm.address.trim(),
        openingBalance: Number(supplierForm.openingBalance) || 0,
        notes: supplierForm.notes.trim(),
      });
      await refreshAfterMutation(`Supplier "${supplierForm.name}" added`);
      setSupplierModalOpen(false);
      setSupplierForm({
        name: '',
        contactPerson: '',
        phone: '',
        email: '',
        city: 'Lahore',
        address: '',
        openingBalance: '0',
        notes: '',
      });
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to add supplier');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    const validItems = poForm.items.filter((i) => i.description.trim() && i.quantity > 0);
    if (!poForm.supplierId || validItems.length === 0) {
      addToast('error', 'Select a supplier and add at least one machinery/part line.');
      return;
    }
    setSubmitting(true);
    try {
      await api.purchaseOrders.create({
        branchId: Number(poForm.branchId),
        supplierId: Number(poForm.supplierId),
        relatedSalesOrderId:
          poForm.relatedSalesOrderId > 0 ? Number(poForm.relatedSalesOrderId) : null,
        purchaseDate: poForm.purchaseDate,
        expectedDeliveryDate: poForm.expectedDeliveryDate,
        paymentTerms: poForm.paymentTerms,
        items: validItems,
        taxAmount: Number(poForm.taxAmount) || 0,
        freightCharges: Number(poForm.freightCharges) || 0,
        notes: poForm.notes,
        status: poForm.status,
      });
      await refreshAfterMutation('Purchase Order created');
      setPoModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to create Purchase Order');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdatePoStatus(po: PurchaseOrder, status: PurchaseOrderStatus) {
    try {
      await api.purchaseOrders.updateStatus(po.id, status);
      await refreshAfterMutation(`${po.poNumber} updated to ${status.replace(/_/g, ' ')}`);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to update Purchase Order');
    }
  }

  async function handleRecordGoodsReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!receivingPo) return;
    const valid = grnItems.filter((it) => it.receivedQuantity > 0);
    if (valid.length === 0) {
      addToast('error', 'Enter a received quantity for at least one item.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.purchaseOrders.receiveGoods({
        purchaseOrderId: receivingPo.id,
        receiptDate: grnDate,
        items: valid.map((it) => ({
          productId: it.productId,
          description: it.description,
          receivedQuantity: Number(it.receivedQuantity),
          serialNumbers: it.serialsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        })),
        notes: grnNotes,
      });
      await refreshAfterMutation(
        `Goods Receipt ${res.receipt.receiptNumber} recorded${
          res.receipt.inventoryApplied ? ' & stock updated' : ''
        }`
      );
      setReceivingPo(null);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to record goods receipt');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordSupplierPayment(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(payForm.amount);
    if (!payForm.supplierId || !Number.isFinite(amt) || amt <= 0) {
      addToast('error', 'Select a supplier and enter a valid payment amount.');
      return;
    }
    setSubmitting(true);
    try {
      await api.suppliers.recordPayment({
        supplierId: Number(payForm.supplierId),
        purchaseOrderId: payForm.purchaseOrderId > 0 ? Number(payForm.purchaseOrderId) : null,
        branchId: Number(payForm.branchId),
        paymentDate: payForm.paymentDate,
        amount: amt,
        paymentMethod: payForm.paymentMethod,
        transactionRef: payForm.transactionRef,
        notes: payForm.notes,
      });
      await refreshAfterMutation(`Supplier payment of ${formatPKR(amt, sym)} logged`);
      setPayModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to log supplier payment');
    } finally {
      setSubmitting(false);
    }
  }

  // Table columns
  const poCols: DataTableColumn<PurchaseOrder>[] = [
    {
      key: 'poNumber',
      header: 'PO #',
      sortable: true,
      render: (po) => (
        <div>
          <div className="font-bold font-mono text-xs text-[#14161A] dark:text-[#F2F4F5]">
            {po.poNumber}
          </div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            {po.branchName} {po.relatedSalesOrderNumber ? `· For ${po.relatedSalesOrderNumber}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'supplierName',
      header: 'Supplier',
      sortable: true,
      render: (po) => (
        <div>
          <div className="font-semibold text-[#14161A] dark:text-[#F2F4F5]">{po.supplierName}</div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            Expected: {formatDate(po.expectedDeliveryDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'grandTotal',
      header: 'PO Value',
      align: 'right',
      sortable: true,
      render: (po) => (
        <span className="font-bold tabular-nums text-[#14161A] dark:text-[#F2F4F5]">
          {formatPKR(po.grandTotal, sym)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (po) => {
        const nextList = getAllowedPurchaseOrderTransitions(po.status);
        return (
          <div className="flex flex-col gap-1">
            <span
              className={`inline-flex w-fit items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                PO_STATUS_BADGE[po.status]
              }`}
            >
              {po.status.replace(/_/g, ' ')}
            </span>
            {canManagePurchases && nextList.length > 0 && (
              <select
                aria-label={`Advance status for ${po.poNumber}`}
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleUpdatePoStatus(po, e.target.value as PurchaseOrderStatus);
                  }
                }}
                className="text-[11px] rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#1F2328] px-2 py-1"
              >
                <option value="">Update status...</option>
                {nextList.map((st) => (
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
      render: (po) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() =>
              onOpenDocument(
                buildPurchaseOrderPdf({
                  po,
                  supplier: data.suppliers.find((s) => s.id === po.supplierId),
                  branch: data.branches.find((b) => b.id === po.branchId),
                  settings: data.settings,
                })
              )
            }
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PO PDF</span>
          </button>
          {canManagePurchases &&
            ['SENT', 'CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status) && (
              <button
                type="button"
                onClick={() => openReceiveGoodsModal(po)}
                className="px-3 py-1.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Receive Goods</span>
              </button>
            )}
        </div>
      ),
    },
  ];

  const supplierCols: DataTableColumn<Supplier>[] = [
    {
      key: 'name',
      header: 'Supplier / OEM',
      sortable: true,
      render: (s) => (
        <div>
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{s.name}</div>
          <div className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
            {s.contactPerson} · {s.city}
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Contact',
      render: (s) => (
        <div className="text-xs">
          <div>{s.phone}</div>
          <div className="text-[#636B76] dark:text-[#8A929C]">{s.email}</div>
        </div>
      ),
    },
    {
      key: 'totalPurchases',
      header: 'Total Purchases',
      align: 'right',
      render: (s) => (
        <span className="font-semibold tabular-nums">{formatPKR(s.totalPurchases || 0, sym)}</span>
      ),
    },
    {
      key: 'outstandingBalance',
      header: 'Payable Balance',
      align: 'right',
      render: (s) => (
        <span
          className={`font-bold tabular-nums ${
            (s.outstandingBalance || 0) > 0
              ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
              : 'text-[#15803D] dark:text-[#6EE7B7]'
          }`}
        >
          {formatPKR(s.outstandingBalance || 0, sym)}
        </span>
      ),
    },
  ];

  const grnCols: DataTableColumn<GoodsReceipt>[] = [
    {
      key: 'receiptNumber',
      header: 'GRN #',
      sortable: true,
      render: (g) => (
        <div>
          <div className="font-bold font-mono text-xs">{g.receiptNumber}</div>
          <div className="text-[11px] text-[#636B76]">{formatDate(g.receiptDate)}</div>
        </div>
      ),
    },
    {
      key: 'poNumber',
      header: 'PO & Supplier',
      render: (g) => (
        <div>
          <div className="font-semibold text-xs font-mono">{g.poNumber}</div>
          <div className="text-[11px] text-[#636B76]">{g.supplierName}</div>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Received Items',
      render: (g) => (
        <div className="text-xs">
          {g.items.map((it, i) => (
            <div key={i}>
              {it.description} — <strong>x{it.receivedQuantity}</strong>
            </div>
          ))}
        </div>
      ),
    },
    {
      key: 'inventoryApplied',
      header: 'Inventory Sync',
      render: (g) => (
        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
            g.inventoryApplied
              ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]'
              : 'bg-[#F3F5F6] text-[#636B76] dark:bg-[#1F2328] dark:text-[#8A929C]'
          }`}
        >
          {g.inventoryApplied ? 'Stock Added' : 'Direct / Non-Stock'}
        </span>
      ),
    },
  ];

  const supplierPayCols: DataTableColumn<SupplierPayment>[] = [
    {
      key: 'paymentDate',
      header: 'Date',
      sortable: true,
      render: (sp) => formatDate(sp.paymentDate),
    },
    {
      key: 'supplierName',
      header: 'Supplier',
      sortable: true,
      render: (sp) => (
        <div>
          <div className="font-semibold">{sp.supplierName}</div>
          <div className="text-[11px] text-[#636B76] font-mono">
            {sp.poNumber || 'Account Payment'} · {sp.branchName}
          </div>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method / Ref',
      render: (sp) => (
        <div className="text-xs">
          <div className="font-semibold">{sp.paymentMethod}</div>
          <div className="text-[#636B76]">{sp.transactionRef || '-'}</div>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Paid Amount',
      align: 'right',
      sortable: true,
      render: (sp) => (
        <span className="font-bold tabular-nums text-[#17807D]">{formatPKR(sp.amount, sym)}</span>
      ),
    },
  ];

  const totalPayables = data.suppliers.reduce((s, sup) => s + (sup.outstandingBalance || 0), 0);
  const totalPoValue = purchaseOrders
    .filter((p) => p.status !== 'CANCELLED')
    .reduce((s, p) => s + p.grandTotal, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#14161A] dark:text-[#F2F4F5]">
            Suppliers &amp; Procurement
          </h1>
          <p className="text-sm text-[#636B76] dark:text-[#8A929C]">
            OEM machinery vendors, purchase orders, goods receipts, and supplier payable tracking
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManagePurchases && (
            <button
              type="button"
              onClick={openNewPoModal}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Purchase Order</span>
            </button>
          )}
          {canManageSuppliers && (
            <button
              type="button"
              onClick={() => setSupplierModalOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-[#17807D]" />
              <span>Add Supplier</span>
            </button>
          )}
          {canManagePurchases && (
            <button
              type="button"
              onClick={() => {
                setPayForm({
                  ...payForm,
                  supplierId: data.suppliers[0]?.id || 0,
                  branchId: defaultBranchId,
                });
                setPayModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#17807D] hover:bg-[#136B68] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>Supplier Payment</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[22px] p-5 bg-[#A9C8FA] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Total Purchase Orders</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{purchaseOrders.length}</div>
          <div className="text-xs opacity-75 mt-1">{formatPKR(totalPoValue, sym)}</div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#C9C3F5] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Approved Suppliers</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{data.suppliers.length}</div>
          <div className="text-xs opacity-75 mt-1">OEM &amp; local distributors</div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#92E2B3] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Goods Receipts</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{goodsReceipts.length}</div>
          <div className="text-xs opacity-75 mt-1">
            Inventory sync: {data.settings.inventoryEnabled ? 'Enabled' : 'Direct Mode'}
          </div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#F6E7A1] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Supplier Payables</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{formatPKR(totalPayables, sym)}</div>
          <div className="text-xs opacity-75 mt-1">Outstanding vendor balance</div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#181B1F] rounded-[24px] p-5 border border-[#E3E6E8]/70 dark:border-[#2A2F35] shadow-sm space-y-4">
        <SegmentedTabs<ProcurementTab>
          layoutId="procurementSubTabs"
          ariaLabel="Procurement sections"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'pos',
              label: 'Purchase Orders',
              count: purchaseOrders.length,
              icon: <ShoppingCart className="w-3.5 h-3.5" />,
            },
            {
              key: 'suppliers',
              label: 'Suppliers',
              count: data.suppliers.length,
              icon: <Building2 className="w-3.5 h-3.5" />,
            },
            {
              key: 'receipts',
              label: 'Goods Receipts',
              count: goodsReceipts.length,
              icon: <PackageCheck className="w-3.5 h-3.5" />,
            },
            {
              key: 'payments',
              label: 'Payments',
              count: supplierPayments.length,
              icon: <CreditCard className="w-3.5 h-3.5" />,
            },
          ] satisfies SegmentedTabItem<ProcurementTab>[]}
        />

        {activeTab === 'pos' && (
          <DataTable
            tableId="taiho_pos"
            data={purchaseOrders}
            columns={poCols}
            keyExtractor={(po) => po.id}
            searchPlaceholder="Search PO #, supplier, sales order..."
            emptyMessage="No purchase orders recorded."
          />
        )}
        {activeTab === 'suppliers' && (
          <DataTable
            tableId="taiho_suppliers"
            data={data.suppliers}
            columns={supplierCols}
            keyExtractor={(s) => s.id}
            searchPlaceholder="Search supplier name, city, phone..."
            emptyMessage="No suppliers found."
          />
        )}
        {activeTab === 'receipts' && (
          <DataTable
            tableId="taiho_grns"
            data={goodsReceipts}
            columns={grnCols}
            keyExtractor={(g) => g.id}
            searchPlaceholder="Search GRN #, PO #, supplier..."
            emptyMessage="No goods receipts logged yet."
          />
        )}
        {activeTab === 'payments' && (
          <DataTable
            tableId="taiho_supplier_payments"
            data={supplierPayments}
            columns={supplierPayCols}
            keyExtractor={(sp) => sp.id}
            searchPlaceholder="Search supplier, PO #, payment method..."
            emptyMessage="No supplier payments recorded."
          />
        )}
      </div>

      {/* Add Supplier Modal */}
      <Modal
        isOpen={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title="Add Industrial Machinery Supplier"
        maxWidth="lg"
      >
        <form onSubmit={handleCreateSupplier} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Supplier Name *</label>
              <input
                type="text"
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Contact Person</label>
              <input
                type="text"
                value={supplierForm.contactPerson}
                onChange={(e) => setSupplierForm({ ...supplierForm, contactPerson: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Phone</label>
              <input
                type="text"
                value={supplierForm.phone}
                onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Email</label>
              <input
                type="email"
                value={supplierForm.email}
                onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">City</label>
              <input
                type="text"
                value={supplierForm.city}
                onChange={(e) => setSupplierForm({ ...supplierForm, city: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Opening Balance ({sym})</label>
              <input
                type="number"
                value={supplierForm.openingBalance}
                onChange={(e) => setSupplierForm({ ...supplierForm, openingBalance: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Address</label>
            <input
              type="text"
              value={supplierForm.address}
              onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSupplierModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* New Purchase Order Modal */}
      <Modal
        isOpen={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        title="Create Purchase Order"
        subtitle="Optionally link to a Sales Order for direct procurement workflow"
        maxWidth="2xl"
      >
        <form onSubmit={handleCreatePo} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Branch</label>
              <select
                value={poForm.branchId}
                onChange={(e) => setPoForm({ ...poForm, branchId: Number(e.target.value) })}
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
              <label className="block text-xs font-bold text-[#636B76] mb-1">Supplier</label>
              <select
                value={poForm.supplierId}
                onChange={(e) => setPoForm({ ...poForm, supplierId: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              >
                <option value={0}>Select supplier...</option>
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                Linked Sales Order (Optional)
              </label>
              <select
                value={poForm.relatedSalesOrderId}
                onChange={(e) =>
                  setPoForm({ ...poForm, relatedSalesOrderId: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                <option value={0}>Stock Replenishment (None)</option>
                {data.salesOrders
                  .filter((o) => o.status !== 'CANCELLED')
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase text-[#636B76]">PO Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setPoForm({
                    ...poForm,
                    items: [
                      ...poForm.items,
                      { productId: null, sku: '', description: '', unit: 'Unit', quantity: 1, unitCost: 0 },
                    ],
                  })
                }
                className="text-xs font-bold text-[#17807D] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>
            {poForm.items.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 p-2.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              >
                <div className="col-span-12 md:col-span-5">
                  <select
                    value={it.productId || ''}
                    onChange={(e) => {
                      const prod = data.products.find((p) => p.id === Number(e.target.value));
                      const next = poForm.items.map((row, i) =>
                        i === idx
                          ? prod
                            ? {
                                ...row,
                                productId: prod.id,
                                sku: prod.sku,
                                description: prod.name,
                                unit: prod.unit,
                                unitCost: prod.purchasePrice,
                              }
                            : { ...row, productId: null }
                          : row
                      );
                      setPoForm({ ...poForm, items: next });
                    }}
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
                    value={it.description}
                    onChange={(e) =>
                      setPoForm({
                        ...poForm,
                        items: poForm.items.map((r, i) =>
                          i === idx ? { ...r, description: e.target.value } : r
                        ),
                      })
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
                    value={it.quantity}
                    onChange={(e) =>
                      setPoForm({
                        ...poForm,
                        items: poForm.items.map((r, i) =>
                          i === idx ? { ...r, quantity: Number(e.target.value) } : r
                        ),
                      })
                    }
                    className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                  />
                </div>
                <div className="col-span-5 md:col-span-3">
                  <label className="block text-[10px] font-bold text-[#636B76]">Unit Cost</label>
                  <input
                    type="number"
                    min={0}
                    value={it.unitCost}
                    onChange={(e) =>
                      setPoForm({
                        ...poForm,
                        items: poForm.items.map((r, i) =>
                          i === idx ? { ...r, unitCost: Number(e.target.value) } : r
                        ),
                      })
                    }
                    className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                  />
                </div>
                <div className="col-span-3 md:col-span-2 flex flex-col items-end justify-between">
                  <span className="text-xs font-bold tabular-nums">
                    {formatPKR(it.quantity * it.unitCost, sym)}
                  </span>
                  {poForm.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPoForm({
                          ...poForm,
                          items: poForm.items.filter((_, i) => i !== idx),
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

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Tax ({sym})</label>
              <input
                type="number"
                min={0}
                value={poForm.taxAmount}
                onChange={(e) => setPoForm({ ...poForm, taxAmount: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Freight / Port ({sym})</label>
              <input
                type="number"
                min={0}
                value={poForm.freightCharges}
                onChange={(e) => setPoForm({ ...poForm, freightCharges: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-xs"
              />
            </div>
            <DatePicker
              label="Expected Delivery"
              value={poForm.expectedDeliveryDate}
              onChange={(val) => setPoForm({ ...poForm, expectedDeliveryDate: val })}
            />
          </div>

          <div className="rounded-2xl bg-[#17807D] text-white p-4 flex items-center justify-between">
            <span className="text-xs font-semibold">Purchase Order Grand Total</span>
            <span className="text-xl font-extrabold tabular-nums">
              {formatPKR(poDraftGrandTotal, sym)}
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPoModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Goods Receipt Modal */}
      <Modal
        isOpen={Boolean(receivingPo)}
        onClose={() => setReceivingPo(null)}
        title={`Record Goods Receipt — ${receivingPo?.poNumber || ''}`}
        subtitle={
          data.settings.inventoryEnabled
            ? 'Inventory tracking is ON — received quantities & serial numbers will update branch stock automatically.'
            : 'Inventory tracking is OFF — receipt is logged for procurement verification without modifying warehouse stock.'
        }
        maxWidth="lg"
      >
        <form onSubmit={handleRecordGoodsReceipt} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <DatePicker
              label="Receipt Date"
              value={grnDate}
              onChange={setGrnDate}
              required
            />
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Inspection Notes</label>
              <input
                type="text"
                value={grnNotes}
                onChange={(e) => setGrnNotes(e.target.value)}
                placeholder="Condition verified at warehouse"
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="space-y-2">
            {grnItems.map((it, idx) => (
              <div
                key={idx}
                className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35] space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{it.description}</span>
                  <span className="text-[#636B76]">Pending: {it.remaining}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[#636B76]">Receive Qty</label>
                    <input
                      type="number"
                      min={0}
                      max={it.remaining}
                      value={it.receivedQuantity}
                      onChange={(e) =>
                        setGrnItems(
                          grnItems.map((row, i) =>
                            i === idx ? { ...row, receivedQuantity: Number(e.target.value) } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-[#636B76]">
                      Machine Serial Numbers (comma separated)
                    </label>
                    <input
                      type="text"
                      value={it.serialsText}
                      onChange={(e) =>
                        setGrnItems(
                          grnItems.map((row, i) =>
                            i === idx ? { ...row, serialsText: e.target.value } : row
                          )
                        )
                      }
                      placeholder="e.g. SN-2026-101, SN-2026-102"
                      className="w-full rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReceivingPo(null)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Recording...' : 'Confirm Goods Receipt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Payment Modal */}
      <Modal
        isOpen={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Record Supplier Payment"
        maxWidth="md"
      >
        <form onSubmit={handleRecordSupplierPayment} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Supplier</label>
            <select
              value={payForm.supplierId}
              onChange={(e) => setPayForm({ ...payForm, supplierId: Number(e.target.value) })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            >
              <option value={0}>Select supplier...</option>
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (Payable: {formatPKR(s.outstandingBalance || 0, sym)})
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
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <DatePicker
              label="Payment Date"
              value={payForm.paymentDate}
              onChange={(val) => setPayForm({ ...payForm, paymentDate: val })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Method</label>
              <select
                value={payForm.paymentMethod}
                onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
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
              <label className="block text-xs font-bold text-[#636B76] mb-1">Reference #</label>
              <input
                type="text"
                value={payForm.transactionRef}
                onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

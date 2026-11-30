import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCheck,
  Package,
  Plus,
  Printer,
  Settings,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { api } from '../services/api.ts';
import {
  AuthUser,
  Delivery,
  DeliveryStatus,
  InventoryMovement,
  InventoryRecord,
  ServiceRequest,
  ServiceStatus,
  ServiceType,
  Warranty,
} from '../types/index.ts';
import { NavItemKey } from '../components/shell/FloatingIslandShell.tsx';
import { DataTable, DataTableColumn } from '../components/common/DataTable.tsx';
import { Modal } from '../components/common/Modal.tsx';
import { SegmentedTabs, SegmentedTabItem } from '../components/common/DesignSystem.tsx';
import { DatePicker } from '../components/common/DatePicker.tsx';
import { formatDate } from '../utils/formatters.ts';
import {
  getAllowedServiceTransitions,
  getLocalPakistanDate,
  shiftPakistanDate,
} from '../utils/taihoMath.ts';
import { filterByAllowedBranches, hasPermission } from '../utils/rbac.ts';
import {
  buildDeliveryChallanPdf,
  buildServiceReportPdf,
  PrintableDocument,
} from '../utils/documentPdf.ts';

interface OperationsPageProps {
  currentUser: AuthUser;
  onOpenDocument: (doc: PrintableDocument) => void;
  onNavigate: (tab: NavItemKey) => void;
  quickServiceSignal?: number;
}

type OpsTab = 'inventory' | 'deliveries' | 'services' | 'warranties';

const DELIVERY_STATUS_BADGE: Record<DeliveryStatus, string> = {
  SCHEDULED: 'bg-[#F3F5F6] text-[#636B76] dark:bg-[#1F2328] dark:text-[#8A929C]',
  DISPATCHED: 'bg-[#E5EFFF] text-[#1D4ED8] dark:bg-[#1E2E4A] dark:text-[#93C5FD]',
  DELIVERED: 'bg-[#CCFBF1] text-[#0F766E] dark:bg-[#133330] dark:text-[#5EEAD4]',
  INSTALLATION_IN_PROGRESS: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3A2B14] dark:text-[#FCD34D]',
  COMPLETED: 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]',
};

const SERVICE_STATUS_BADGE: Record<ServiceStatus, string> = {
  NEW: 'bg-[#E5EFFF] text-[#1D4ED8] dark:bg-[#1E2E4A] dark:text-[#93C5FD]',
  ASSIGNED: 'bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#2B204A] dark:text-[#C4B5FD]',
  SCHEDULED: 'bg-[#E0F2FE] text-[#0369A1] dark:bg-[#132E40] dark:text-[#7DD3FC]',
  IN_PROGRESS: 'bg-[#FEF3C7] text-[#B45309] dark:bg-[#3A2B14] dark:text-[#FCD34D]',
  COMPLETED: 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#163124] dark:text-[#6EE7B7]',
  CANCELLED: 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#3A1C1E] dark:text-[#FCA5A5]',
};

export const OperationsPage: React.FC<OperationsPageProps> = ({
  currentUser,
  onOpenDocument,
  onNavigate,
  quickServiceSignal,
}) => {
  const { data, selectedBranchId, refreshAfterMutation, addToast } = useAppStore();
  const sym = data.settings.currencySymbol || 'Rs.';

  const canViewInventory = hasPermission(currentUser, 'inventory.view');
  const canManageInventory = hasPermission(currentUser, 'inventory.manage');
  const canViewDeliveries = hasPermission(currentUser, 'deliveries.view');
  const canManageDeliveries = hasPermission(currentUser, 'deliveries.manage');
  const canViewServices = hasPermission(currentUser, 'services.view');
  const canManageServices = hasPermission(currentUser, 'services.manage');
  const canManageSettings = hasPermission(currentUser, 'settings.manage');

  const inventoryEnabled = data.settings.inventoryEnabled;
  const initialTab: OpsTab =
    inventoryEnabled && canViewInventory
      ? 'inventory'
      : canViewDeliveries
      ? 'deliveries'
      : 'services';

  const [activeTab, setActiveTab] = useState<OpsTab>(initialTab);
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

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockForm, setStockForm] = useState({
    productId: 0,
    branchId: defaultBranchId,
    targetBranchId: 0,
    action: 'STOCK_IN' as
      | 'STOCK_IN'
      | 'STOCK_OUT'
      | 'ADJUSTMENT'
      | 'TRANSFER'
      | 'RESERVATION'
      | 'RELEASE_RESERVATION',
    quantity: 1,
    serialNumbers: '',
    notes: '',
  });

  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [deliveryForm, setDeliveryForm] = useState({
    salesOrderId: 0,
    dispatchDate: getLocalPakistanDate(),
    vehicleInfo: '',
    transportDetails: '',
    deliveryCharges: 0,
    deliveryAddress: '',
    installationProgress: 'PENDING' as Delivery['installationProgress'],
    notes: '',
  });

  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceForm, setServiceForm] = useState({
    branchId: defaultBranchId,
    customerId: 0,
    contactPerson: '',
    customerLocation: '',
    productId: 0,
    productName: '',
    serialNumber: '',
    serviceType: 'MAINTENANCE' as ServiceType,
    priority: 'MEDIUM' as ServiceRequest['priority'],
    requestDate: getLocalPakistanDate(),
    problemDescription: '',
    assignedTechnicianName: '',
    warrantyId: 0,
  });

  const [visitTicket, setVisitTicket] = useState<ServiceRequest | null>(null);
  const [visitForm, setVisitForm] = useState({
    technicianName: currentUser.name || '',
    visitDate: getLocalPakistanDate(),
    workPerformed: '',
    sparePartName: '',
    sparePartQty: 1,
    sparePartCost: 0,
    labourCharges: 0,
    transportCharges: 0,
    serviceCharges: 0,
    isWarrantyCovered: false,
    customerRemarks: '',
    nextMaintenanceDate: shiftPakistanDate(90),
  });

  const [warrantyModalOpen, setWarrantyModalOpen] = useState(false);
  const [warrantyForm, setWarrantyForm] = useState({
    customerId: 0,
    productId: 0,
    productName: '',
    salesOrderId: 0,
    serialNumber: '',
    startDate: getLocalPakistanDate(),
    endDate: shiftPakistanDate(365),
    notes: '12-month OEM parts & service warranty',
  });

  useEffect(() => {
    if (quickServiceSignal && quickServiceSignal > 0 && canManageServices) {
      setActiveTab('services');
      openNewServiceModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickServiceSignal]);

  const inventoryRecords = useMemo(
    () => filterByAllowedBranches(data.inventory, currentUser, selectedBranchId),
    [data.inventory, currentUser, selectedBranchId]
  );

  const inventoryMovements = useMemo(
    () => filterByAllowedBranches(data.inventoryMovements, currentUser, selectedBranchId),
    [data.inventoryMovements, currentUser, selectedBranchId]
  );

  const deliveries = useMemo(
    () => filterByAllowedBranches(data.deliveries, currentUser, selectedBranchId),
    [data.deliveries, currentUser, selectedBranchId]
  );

  const serviceRequests = useMemo(
    () => filterByAllowedBranches(data.serviceRequests, currentUser, selectedBranchId),
    [data.serviceRequests, currentUser, selectedBranchId]
  );

  const lowStockCount = inventoryRecords.filter(
    (inv) => inv.availableQuantity <= inv.lowStockLevel
  ).length;

  const technicians = useMemo(
    () => data.users.filter((u) => u.roles.includes('technician') || u.roles.includes('admin')),
    [data.users]
  );

  function openNewServiceModal() {
    const firstCust = data.customers[0];
    setServiceForm({
      branchId: defaultBranchId,
      customerId: firstCust?.id || 0,
      contactPerson: firstCust?.contactPerson || '',
      customerLocation: firstCust?.deliveryAddress || firstCust?.city || '',
      productId: data.products[0]?.id || 0,
      productName: data.products[0]?.name || '',
      serialNumber: '',
      serviceType: 'MAINTENANCE',
      priority: 'MEDIUM',
      requestDate: getLocalPakistanDate(),
      problemDescription: '',
      assignedTechnicianName: technicians[0]?.name || '',
      warrantyId: 0,
    });
    setServiceModalOpen(true);
  }

  async function handleStockAction(e: React.FormEvent) {
    e.preventDefault();
    if (!stockForm.productId || stockForm.quantity <= 0) {
      addToast('error', 'Select a product and enter a valid quantity.');
      return;
    }
    if (stockForm.action === 'TRANSFER' && (!stockForm.targetBranchId || stockForm.targetBranchId === stockForm.branchId)) {
      addToast('error', 'Select a different destination branch for stock transfer.');
      return;
    }
    setSubmitting(true);
    try {
      await api.inventory.recordAction({
        productId: Number(stockForm.productId),
        branchId: Number(stockForm.branchId),
        targetBranchId:
          stockForm.action === 'TRANSFER' ? Number(stockForm.targetBranchId) : undefined,
        action: stockForm.action,
        quantity: Number(stockForm.quantity),
        serialNumbers: stockForm.serialNumbers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        notes: stockForm.notes,
      });
      await refreshAfterMutation('Inventory updated successfully');
      setStockModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to update stock');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateDelivery(e: React.FormEvent) {
    e.preventDefault();
    const order = data.salesOrders.find((o) => o.id === Number(deliveryForm.salesOrderId));
    if (!order) {
      addToast('error', 'Please select a Sales Order to dispatch.');
      return;
    }
    setSubmitting(true);
    try {
      await api.deliveries.create({
        salesOrderId: order.id,
        dispatchDate: deliveryForm.dispatchDate,
        vehicleInfo: deliveryForm.vehicleInfo,
        transportDetails: deliveryForm.transportDetails,
        deliveryCharges: Number(deliveryForm.deliveryCharges) || 0,
        deliveryAddress: deliveryForm.deliveryAddress || order.deliveryLocation,
        installationProgress: deliveryForm.installationProgress,
        notes: deliveryForm.notes,
        items: order.items.map((it) => ({
          productId: it.productId,
          description: it.description,
          deliveredQuantity: it.quantity,
          serialNumbers: [],
        })),
      });
      await refreshAfterMutation('Delivery Challan dispatched');
      setDeliveryModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to create delivery');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateDelivery(
    delivery: Delivery,
    patch: Partial<Pick<Delivery, 'status' | 'installationProgress' | 'customerConfirmed'>>
  ) {
    try {
      await api.deliveries.update(delivery.id, patch);
      await refreshAfterMutation(`Updated ${delivery.challanNumber}`);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to update delivery');
    }
  }

  async function handleCreateService(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceForm.customerId || !serviceForm.problemDescription.trim()) {
      addToast('error', 'Select a customer and describe the service request.');
      return;
    }
    setSubmitting(true);
    try {
      await api.services.create({
        branchId: Number(serviceForm.branchId),
        customerId: Number(serviceForm.customerId),
        contactPerson: serviceForm.contactPerson,
        customerLocation: serviceForm.customerLocation,
        productId: serviceForm.productId > 0 ? Number(serviceForm.productId) : null,
        productName: serviceForm.productName,
        serialNumber: serviceForm.serialNumber,
        serviceType: serviceForm.serviceType,
        priority: serviceForm.priority,
        requestDate: serviceForm.requestDate,
        problemDescription: serviceForm.problemDescription,
        assignedTechnicianName: serviceForm.assignedTechnicianName,
        warrantyId: serviceForm.warrantyId > 0 ? Number(serviceForm.warrantyId) : null,
      });
      await refreshAfterMutation('Service ticket created');
      setServiceModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to create service ticket');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleServiceStatusChange(sr: ServiceRequest, status: ServiceStatus) {
    try {
      await api.services.updateStatus(sr.id, status);
      await refreshAfterMutation(`${sr.ticketNumber} updated to ${status.replace(/_/g, ' ')}`);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to update service status');
    }
  }

  async function handleAddServiceVisit(e: React.FormEvent) {
    e.preventDefault();
    if (!visitTicket || !visitForm.workPerformed.trim()) {
      addToast('error', 'Describe the work performed during the technician visit.');
      return;
    }
    setSubmitting(true);
    try {
      await api.services.addVisit(visitTicket.id, {
        technicianName: visitForm.technicianName || currentUser.name || 'Field Engineer',
        visitDate: visitForm.visitDate,
        workPerformed: visitForm.workPerformed,
        sparePartsUsed: visitForm.sparePartName.trim()
          ? [
              {
                name: visitForm.sparePartName.trim(),
                quantity: Number(visitForm.sparePartQty) || 1,
                cost: Number(visitForm.sparePartCost) || 0,
              },
            ]
          : [],
        labourCharges: Number(visitForm.labourCharges) || 0,
        transportCharges: Number(visitForm.transportCharges) || 0,
        serviceCharges: Number(visitForm.serviceCharges) || 0,
        isWarrantyCovered: visitForm.isWarrantyCovered,
        customerRemarks: visitForm.customerRemarks,
        nextMaintenanceDate: visitForm.nextMaintenanceDate,
      });
      await refreshAfterMutation(`Visit logged on ${visitTicket.ticketNumber}`);
      setVisitTicket(null);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to record technician visit');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWarranty(e: React.FormEvent) {
    e.preventDefault();
    if (!warrantyForm.customerId || !warrantyForm.productName.trim()) {
      addToast('error', 'Select customer and machinery name.');
      return;
    }
    setSubmitting(true);
    try {
      await api.services.createWarranty({
        customerId: Number(warrantyForm.customerId),
        productId: warrantyForm.productId > 0 ? Number(warrantyForm.productId) : null,
        productName: warrantyForm.productName,
        salesOrderId: warrantyForm.salesOrderId > 0 ? Number(warrantyForm.salesOrderId) : null,
        serialNumber: warrantyForm.serialNumber,
        startDate: warrantyForm.startDate,
        endDate: warrantyForm.endDate,
        status: 'ACTIVE',
        notes: warrantyForm.notes,
      });
      await refreshAfterMutation('Equipment warranty registered');
      setWarrantyModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to register warranty');
    } finally {
      setSubmitting(false);
    }
  }

  const inventoryCols: DataTableColumn<InventoryRecord>[] = [
    {
      key: 'productName',
      header: 'Machinery / Spare Part',
      sortable: true,
      render: (inv) => (
        <div>
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{inv.productName}</div>
          <div className="text-[11px] font-mono text-[#636B76]">{inv.productSku}</div>
        </div>
      ),
    },
    {
      key: 'branchName',
      header: 'Branch Warehouse',
      sortable: true,
      render: (inv) => inv.branchName || '-',
    },
    {
      key: 'quantityOnHand',
      header: 'On Hand / Reserved / Avail',
      align: 'right',
      render: (inv) => (
        <div className="tabular-nums text-xs">
          <span className="font-bold">{inv.quantityOnHand}</span> on hand ·{' '}
          <span className="text-[#B45309]">{inv.reservedQuantity}</span> res ·{' '}
          <span
            className={`font-extrabold ${
              inv.availableQuantity <= inv.lowStockLevel ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {inv.availableQuantity} avail
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Stock Health',
      render: (inv) =>
        inv.availableQuantity <= inv.lowStockLevel ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[11px] font-bold">
            <AlertTriangle className="w-3 h-3" /> Low Stock (≤ {inv.lowStockLevel})
          </span>
        ) : (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold">
            Healthy
          </span>
        ),
    },
  ];

  const movementCols: DataTableColumn<InventoryMovement>[] = [
    { key: 'createdAt', header: 'Date', render: (m) => formatDate(m.createdAt) },
    {
      key: 'productName',
      header: 'Item & Branch',
      render: (m) => (
        <div>
          <div className="font-semibold text-xs">{m.productName}</div>
          <div className="text-[11px] text-[#636B76]">{m.branchName}</div>
        </div>
      ),
    },
    {
      key: 'movementType',
      header: 'Movement',
      render: (m) => (
        <span className="px-2 py-0.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] text-[11px] font-bold">
          {m.movementType.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty / Balance',
      align: 'right',
      render: (m) => (
        <span className="font-mono text-xs font-bold">
          {m.quantity} → Bal {m.balanceAfter}
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      render: (m) => <span className="text-xs text-[#636B76]">{m.notes || m.referenceType}</span>,
    },
  ];

  const deliveryCols: DataTableColumn<Delivery>[] = [
    {
      key: 'challanNumber',
      header: 'Challan #',
      sortable: true,
      render: (d) => (
        <div>
          <div className="font-bold font-mono text-xs">{d.challanNumber}</div>
          <div className="text-[11px] text-[#636B76]">
            {d.salesOrderNumber} · {formatDate(d.dispatchDate)}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Vehicle',
      render: (d) => (
        <div>
          <div className="font-semibold">{d.customerName}</div>
          <div className="text-[11px] text-[#636B76]">
            {d.vehicleInfo || 'Standard Carrier'} · {d.branchName}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Dispatch & Install',
      render: (d) => (
        <div className="space-y-1">
          <span
            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
              DELIVERY_STATUS_BADGE[d.status]
            }`}
          >
            {d.status.replace(/_/g, ' ')}
          </span>
          <div className="text-[11px] text-[#636B76]">
            Install: <strong>{d.installationProgress.replace(/_/g, ' ')}</strong>
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (d) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() =>
              onOpenDocument(
                buildDeliveryChallanPdf({
                  delivery: d,
                  customer: data.customers.find((c) => c.id === d.customerId),
                  branch: data.branches.find((b) => b.id === d.branchId),
                  settings: data.settings,
                })
              )
            }
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Challan PDF</span>
          </button>
          {canManageDeliveries && d.status !== 'COMPLETED' && (
            <button
              type="button"
              onClick={() =>
                handleUpdateDelivery(d, {
                  status: 'COMPLETED',
                  installationProgress: 'COMPLETED',
                  customerConfirmed: true,
                })
              }
              className="px-2.5 py-1.5 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Complete</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const serviceCols: DataTableColumn<ServiceRequest>[] = [
    {
      key: 'ticketNumber',
      header: 'Ticket #',
      sortable: true,
      render: (s) => (
        <div>
          <div className="font-bold font-mono text-xs">{s.ticketNumber}</div>
          <div className="text-[11px] text-[#636B76]">
            {s.serviceType} · {s.priority}
          </div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Equipment',
      render: (s) => (
        <div>
          <div className="font-semibold">{s.customerName}</div>
          <div className="text-[11px] text-[#636B76]">
            {s.productName} {s.serialNumber ? `(${s.serialNumber})` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'assignedTechnicianName',
      header: 'Technician & Visits',
      render: (s) => (
        <div className="text-xs">
          <div className="font-semibold">{s.assignedTechnicianName || 'Unassigned'}</div>
          <div className="text-[11px] text-[#636B76]">{s.visits.length} visit(s) logged</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => {
        const nextList = getAllowedServiceTransitions(s.status);
        return (
          <div className="flex flex-col gap-1">
            <span
              className={`inline-flex w-fit px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                SERVICE_STATUS_BADGE[s.status]
              }`}
            >
              {s.status.replace(/_/g, ' ')}
            </span>
            {canManageServices && nextList.length > 0 && (
              <select
                aria-label={`Advance status for ${s.ticketNumber}`}
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleServiceStatusChange(s, e.target.value as ServiceStatus);
                  }
                }}
                className="text-[11px] rounded-lg border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#1F2328] px-2 py-1"
              >
                <option value="">Advance...</option>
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
      render: (s) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() =>
              onOpenDocument(
                buildServiceReportPdf({
                  service: s,
                  customer: data.customers.find((c) => c.id === s.customerId),
                  branch: data.branches.find((b) => b.id === s.branchId),
                  settings: data.settings,
                })
              )
            }
            className="px-2.5 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Report PDF</span>
          </button>
          {canManageServices && s.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => {
                setVisitTicket(s);
                setVisitForm({
                  technicianName: s.assignedTechnicianName || currentUser.name || '',
                  visitDate: getLocalPakistanDate(),
                  workPerformed: '',
                  sparePartName: '',
                  sparePartQty: 1,
                  sparePartCost: 0,
                  labourCharges: 0,
                  transportCharges: 0,
                  serviceCharges: 0,
                  isWarrantyCovered: Boolean(s.warrantyId),
                  customerRemarks: '',
                  nextMaintenanceDate: shiftPakistanDate(90),
                });
              }}
              className="px-3 py-1.5 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Log Visit</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const warrantyCols: DataTableColumn<Warranty>[] = [
    {
      key: 'warrantyNumber',
      header: 'Warranty #',
      sortable: true,
      render: (w) => <span className="font-mono font-bold text-xs">{w.warrantyNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer & Equipment',
      render: (w) => (
        <div>
          <div className="font-semibold">{w.customerName}</div>
          <div className="text-[11px] text-[#636B76]">
            {w.productName} · SN: {w.serialNumber || '-'}
          </div>
        </div>
      ),
    },
    {
      key: 'endDate',
      header: 'Coverage Period',
      render: (w) => (
        <span className="text-xs">
          {formatDate(w.startDate)} → <strong>{formatDate(w.endDate)}</strong>
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (w) => (
        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
            w.status === 'ACTIVE'
              ? 'bg-[#DCFCE7] text-[#15803D]'
              : w.status === 'EXPIRED'
              ? 'bg-[#FEF3C7] text-[#B45309]'
              : 'bg-[#FEE2E2] text-[#B91C1C]'
          }`}
        >
          {w.status}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#14161A] dark:text-[#F2F4F5]">
            Operations, Dispatch &amp; Field Services
          </h1>
          <p className="text-sm text-[#636B76] dark:text-[#8A929C]">
            Optional warehouse stock control, machinery delivery challans, technician visits, and OEM warranties
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {inventoryEnabled && canManageInventory && (
            <button
              type="button"
              onClick={() => {
                setStockForm({
                  ...stockForm,
                  productId: data.products[0]?.id || 0,
                  branchId: defaultBranchId,
                });
                setStockModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4 text-[#17807D]" />
              <span>Stock Movement</span>
            </button>
          )}
          {canManageDeliveries && (
            <button
              type="button"
              onClick={() => {
                const firstOrder = data.salesOrders.find((o) => o.status !== 'CANCELLED');
                setDeliveryForm({
                  ...deliveryForm,
                  salesOrderId: firstOrder?.id || 0,
                  deliveryAddress: firstOrder?.deliveryLocation || '',
                });
                setDeliveryModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#17807D] hover:bg-[#136B68] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Truck className="w-4 h-4" />
              <span>Dispatch Challan</span>
            </button>
          )}
          {canManageServices && (
            <button
              type="button"
              onClick={openNewServiceModal}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Service Ticket</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[22px] p-5 bg-[#A9C8FA] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Warehouse Module</div>
          <div className="text-2xl font-extrabold mt-1">
            {inventoryEnabled ? `${inventoryRecords.length} SKUs` : 'Optional / OFF'}
          </div>
          <div className="text-xs opacity-75 mt-1">
            {inventoryEnabled ? `${lowStockCount} low-stock alert(s)` : 'Direct order-to-dispatch mode'}
          </div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#92E2B3] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Deliveries &amp; Installs</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">{deliveries.length}</div>
          <div className="text-xs opacity-75 mt-1">
            {deliveries.filter((d) => d.status !== 'COMPLETED').length} active dispatches
          </div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#F6E7A1] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Service Tickets</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">
            {serviceRequests.filter((s) => !['COMPLETED', 'CANCELLED'].includes(s.status)).length}
          </div>
          <div className="text-xs opacity-75 mt-1">Open field engineering jobs</div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#C9C3F5] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Active Warranties</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">
            {data.warranties.filter((w) => w.status === 'ACTIVE').length}
          </div>
          <div className="text-xs opacity-75 mt-1">Machines under OEM coverage</div>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white dark:bg-[#181B1F] rounded-[24px] p-5 border border-[#E3E6E8]/70 dark:border-[#2A2F35] shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs<OpsTab>
            layoutId="operationsSubTabs"
            ariaLabel="Operations sections"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              ...(canViewInventory
                ? ([
                    {
                      key: 'inventory',
                      label: `Inventory${!inventoryEnabled ? ' (Off)' : ''}`,
                      icon: <Package className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<OpsTab>[])
                : []),
              ...(canViewDeliveries
                ? ([
                    {
                      key: 'deliveries',
                      label: 'Deliveries',
                      count: deliveries.length,
                      icon: <Truck className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<OpsTab>[])
                : []),
              ...(canViewServices
                ? ([
                    {
                      key: 'services',
                      label: 'Services',
                      count: serviceRequests.length,
                      icon: <Wrench className="w-3.5 h-3.5" />,
                    },
                    {
                      key: 'warranties',
                      label: 'Warranties',
                      count: data.warranties.length,
                      icon: <ShieldCheck className="w-3.5 h-3.5" />,
                    },
                  ] as SegmentedTabItem<OpsTab>[])
                : []),
            ]}
          />

          {activeTab === 'warranties' && canManageServices && (
            <button
              type="button"
              onClick={() => {
                setWarrantyForm({
                  ...warrantyForm,
                  customerId: data.customers[0]?.id || 0,
                  productId: data.products[0]?.id || 0,
                  productName: data.products[0]?.name || '',
                });
                setWarrantyModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Register Warranty
            </button>
          )}
        </div>

        {activeTab === 'inventory' &&
          (!inventoryEnabled ? (
            <div className="rounded-[20px] border border-dashed border-[#CBD2D9] dark:border-[#2A2F35] p-8 text-center space-y-3">
              <Package className="w-10 h-10 mx-auto text-[#17807D]" />
              <h3 className="text-base font-extrabold text-[#14161A] dark:text-[#F2F4F5]">
                Inventory Tracking is Currently Disabled
              </h3>
              <p className="text-xs text-[#636B76] dark:text-[#8A929C] max-w-md mx-auto">
                Taiho Trader is operating in Direct Trading Mode (Quotation → Sales Order → Purchase Order → Delivery) without blocking sales on warehouse stock. You can enable full multi-branch inventory tracking anytime in System Settings.
              </p>
              {canManageSettings && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Open Settings to Enable Inventory</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <DataTable
                tableId="taiho_inventory"
                data={inventoryRecords}
                columns={inventoryCols}
                keyExtractor={(inv) => inv.id}
                searchPlaceholder="Search product name, SKU, branch..."
                emptyMessage="No inventory records yet."
              />
              <div>
                <h3 className="text-sm font-extrabold text-[#14161A] dark:text-[#F2F4F5] mb-3">
                  Recent Stock Movements &amp; Transfers
                </h3>
                <DataTable
                  tableId="taiho_inventory_movements"
                  data={inventoryMovements}
                  columns={movementCols}
                  keyExtractor={(m) => m.id}
                  searchPlaceholder="Search item, branch, movement type..."
                  emptyMessage="No stock movements logged."
                />
              </div>
            </div>
          ))}

        {activeTab === 'deliveries' && (
          <DataTable
            tableId="taiho_deliveries"
            data={deliveries}
            columns={deliveryCols}
            keyExtractor={(d) => d.id}
            searchPlaceholder="Search challan #, order #, customer, vehicle..."
            emptyMessage="No delivery challans created yet."
          />
        )}

        {activeTab === 'services' && (
          <DataTable
            tableId="taiho_services"
            data={serviceRequests}
            columns={serviceCols}
            keyExtractor={(s) => s.id}
            searchPlaceholder="Search ticket #, customer, machine, technician..."
            emptyMessage="No service tickets found."
          />
        )}

        {activeTab === 'warranties' && (
          <DataTable
            tableId="taiho_warranties"
            data={data.warranties}
            columns={warrantyCols}
            keyExtractor={(w) => w.id}
            searchPlaceholder="Search warranty #, customer, serial number..."
            emptyMessage="No warranties registered."
          />
        )}
      </div>

      {/* Stock Action Modal */}
      <Modal
        isOpen={stockModalOpen}
        onClose={() => setStockModalOpen(false)}
        title="Record Stock Movement / Branch Transfer"
        maxWidth="md"
      >
        <form onSubmit={handleStockAction} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Action Type</label>
            <select
              value={stockForm.action}
              onChange={(e) => setStockForm({ ...stockForm, action: e.target.value as any })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            >
              <option value="STOCK_IN">Stock In (Manual Receipt)</option>
              <option value="STOCK_OUT">Stock Out (Dispatch / Consumption)</option>
              <option value="TRANSFER">Inter-Branch Transfer</option>
              <option value="RESERVATION">Reserve for Sales Order</option>
              <option value="RELEASE_RESERVATION">Release Reservation</option>
              <option value="ADJUSTMENT">Stock Count Adjustment</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Product</label>
            <select
              value={stockForm.productId}
              onChange={(e) => setStockForm({ ...stockForm, productId: Number(e.target.value) })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                {stockForm.action === 'TRANSFER' ? 'Source Branch' : 'Branch'}
              </label>
              <select
                value={stockForm.branchId}
                onChange={(e) => setStockForm({ ...stockForm, branchId: Number(e.target.value) })}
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
              <label className="block text-xs font-bold text-[#636B76] mb-1">Quantity</label>
              <input
                type="number"
                min={1}
                value={stockForm.quantity}
                onChange={(e) => setStockForm({ ...stockForm, quantity: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
          </div>
          {stockForm.action === 'TRANSFER' && (
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Destination Branch</label>
              <select
                value={stockForm.targetBranchId}
                onChange={(e) =>
                  setStockForm({ ...stockForm, targetBranchId: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              >
                <option value={0}>Select destination branch...</option>
                {data.branches
                  .filter((b) => b.id !== stockForm.branchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Notes</label>
            <input
              type="text"
              value={stockForm.notes}
              onChange={(e) => setStockForm({ ...stockForm, notes: e.target.value })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStockModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Apply Movement'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Dispatch Delivery Challan Modal */}
      <Modal
        isOpen={deliveryModalOpen}
        onClose={() => setDeliveryModalOpen(false)}
        title="Dispatch Delivery Challan"
        maxWidth="lg"
      >
        <form onSubmit={handleCreateDelivery} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Sales Order *</label>
            <select
              value={deliveryForm.salesOrderId}
              onChange={(e) => {
                const ord = data.salesOrders.find((o) => o.id === Number(e.target.value));
                setDeliveryForm({
                  ...deliveryForm,
                  salesOrderId: Number(e.target.value),
                  deliveryAddress: ord?.deliveryLocation || '',
                });
              }}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            >
              <option value={0}>Select Sales Order...</option>
              {data.salesOrders
                .filter((o) => o.status !== 'CANCELLED')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} — {o.customerName} ({o.branchName})
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DatePicker
              label="Dispatch Date"
              value={deliveryForm.dispatchDate}
              onChange={(val) => setDeliveryForm({ ...deliveryForm, dispatchDate: val })}
            />
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Vehicle / Truck #</label>
              <input
                type="text"
                value={deliveryForm.vehicleInfo}
                onChange={(e) => setDeliveryForm({ ...deliveryForm, vehicleInfo: e.target.value })}
                placeholder="e.g. Bedford Crane Truck LEA-4410"
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Installation Status</label>
              <select
                value={deliveryForm.installationProgress}
                onChange={(e) =>
                  setDeliveryForm({
                    ...deliveryForm,
                    installationProgress: e.target.value as Delivery['installationProgress'],
                  })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                <option value="NOT_REQUIRED">Not Required</option>
                <option value="PENDING">Pending Commissioning</option>
                <option value="IN_PROGRESS">Installation In Progress</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Delivery Charges ({sym})</label>
              <input
                type="number"
                min={0}
                value={deliveryForm.deliveryCharges}
                onChange={(e) =>
                  setDeliveryForm({ ...deliveryForm, deliveryCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Delivery Address</label>
            <input
              type="text"
              value={deliveryForm.deliveryAddress}
              onChange={(e) =>
                setDeliveryForm({ ...deliveryForm, deliveryAddress: e.target.value })
              }
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDeliveryModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Dispatching...' : 'Create Challan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* New Service Ticket Modal */}
      <Modal
        isOpen={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title="Log Field Service / Maintenance Ticket"
        maxWidth="lg"
      >
        <form onSubmit={handleCreateService} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Branch</label>
              <select
                value={serviceForm.branchId}
                onChange={(e) => setServiceForm({ ...serviceForm, branchId: Number(e.target.value) })}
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
              <label className="block text-xs font-bold text-[#636B76] mb-1">Customer *</label>
              <select
                value={serviceForm.customerId}
                onChange={(e) => {
                  const cust = data.customers.find((c) => c.id === Number(e.target.value));
                  setServiceForm({
                    ...serviceForm,
                    customerId: Number(e.target.value),
                    contactPerson: cust?.contactPerson || '',
                    customerLocation: cust?.deliveryAddress || cust?.city || '',
                  });
                }}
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
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Machinery</label>
              <select
                value={serviceForm.productId}
                onChange={(e) => {
                  const prod = data.products.find((p) => p.id === Number(e.target.value));
                  setServiceForm({
                    ...serviceForm,
                    productId: Number(e.target.value),
                    productName: prod?.name || '',
                  });
                }}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                <option value={0}>Custom Equipment...</option>
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Serial Number</label>
              <input
                type="text"
                value={serviceForm.serialNumber}
                onChange={(e) => setServiceForm({ ...serviceForm, serialNumber: e.target.value })}
                placeholder="e.g. TH-CNC-2025-88"
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Service Type</label>
              <select
                value={serviceForm.serviceType}
                onChange={(e) =>
                  setServiceForm({ ...serviceForm, serviceType: e.target.value as ServiceType })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                <option value="INSTALLATION">Installation</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="REPAIR">Repair</option>
                <option value="INSPECTION">Inspection</option>
                <option value="TROUBLESHOOTING">Troubleshooting</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Assigned Technician</label>
              <input
                type="text"
                value={serviceForm.assignedTechnicianName}
                onChange={(e) =>
                  setServiceForm({ ...serviceForm, assignedTechnicianName: e.target.value })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Problem / Job Description *</label>
            <textarea
              rows={3}
              value={serviceForm.problemDescription}
              onChange={(e) =>
                setServiceForm({ ...serviceForm, problemDescription: e.target.value })
              }
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setServiceModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Technician Visit Modal */}
      <Modal
        isOpen={Boolean(visitTicket)}
        onClose={() => setVisitTicket(null)}
        title={`Log Field Visit — ${visitTicket?.ticketNumber || ''}`}
        maxWidth="lg"
      >
        <form onSubmit={handleAddServiceVisit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Technician</label>
              <input
                type="text"
                value={visitForm.technicianName}
                onChange={(e) => setVisitForm({ ...visitForm, technicianName: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <DatePicker
              label="Visit Date"
              value={visitForm.visitDate}
              onChange={(val) => setVisitForm({ ...visitForm, visitDate: val })}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Work Performed *</label>
            <textarea
              rows={2}
              value={visitForm.workPerformed}
              onChange={(e) => setVisitForm({ ...visitForm, workPerformed: e.target.value })}
              placeholder="Diagnostic findings, calibration, parts replaced..."
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Labour ({sym})</label>
              <input
                type="number"
                min={0}
                value={visitForm.labourCharges}
                onChange={(e) =>
                  setVisitForm({ ...visitForm, labourCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Transport ({sym})</label>
              <input
                type="number"
                min={0}
                value={visitForm.transportCharges}
                onChange={(e) =>
                  setVisitForm({ ...visitForm, transportCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Service Fee ({sym})</label>
              <input
                type="number"
                min={0}
                value={visitForm.serviceCharges}
                onChange={(e) =>
                  setVisitForm({ ...visitForm, serviceCharges: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={visitForm.isWarrantyCovered}
                onChange={(e) =>
                  setVisitForm({ ...visitForm, isWarrantyCovered: e.target.checked })
                }
              />
              <span>Covered under active OEM warranty</span>
            </label>
            <DatePicker
              label="Next Maintenance"
              value={visitForm.nextMaintenanceDate}
              onChange={(val) =>
                setVisitForm({ ...visitForm, nextMaintenanceDate: val })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setVisitTicket(null)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Visit Log'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Register Warranty Modal */}
      <Modal
        isOpen={warrantyModalOpen}
        onClose={() => setWarrantyModalOpen(false)}
        title="Register Machine Warranty"
        maxWidth="md"
      >
        <form onSubmit={handleCreateWarranty} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Customer</label>
            <select
              value={warrantyForm.customerId}
              onChange={(e) =>
                setWarrantyForm({ ...warrantyForm, customerId: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            >
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Machinery</label>
            <select
              value={warrantyForm.productId}
              onChange={(e) => {
                const prod = data.products.find((p) => p.id === Number(e.target.value));
                setWarrantyForm({
                  ...warrantyForm,
                  productId: Number(e.target.value),
                  productName: prod?.name || '',
                });
              }}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Serial Number</label>
            <input
              type="text"
              value={warrantyForm.serialNumber}
              onChange={(e) => setWarrantyForm({ ...warrantyForm, serialNumber: e.target.value })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DatePicker
              label="Start Date"
              value={warrantyForm.startDate}
              onChange={(val) => setWarrantyForm({ ...warrantyForm, startDate: val })}
            />
            <DatePicker
              label="Expiry Date"
              value={warrantyForm.endDate}
              min={warrantyForm.startDate || undefined}
              onChange={(val) => setWarrantyForm({ ...warrantyForm, endDate: val })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWarrantyModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Register Warranty'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Plus,
  ReceiptText,
  TrendingUp,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAppStore } from '../store/useAppStore.ts';
import { api } from '../services/api.ts';
import { AuthUser, Expense } from '../types/index.ts';
import { DataTable, DataTableColumn } from '../components/common/DataTable.tsx';
import { Modal } from '../components/common/Modal.tsx';
import { ConfirmDeleteButton } from '../components/common/ConfirmDeleteButton.tsx';
import {
  ALL_TIME_DATE_PRESETS,
  DateFilterBar,
  DatePicker,
  DatePreset,
  getDatePresetRange,
} from '../components/common/DatePicker.tsx';
import { formatDate, formatPKR } from '../utils/formatters.ts';
import {
  computeFinancialSummary,
  getLocalPakistanDate,
} from '../utils/taihoMath.ts';
import { filterByAllowedBranches, hasPermission } from '../utils/rbac.ts';

interface FinancePageProps {
  currentUser: AuthUser;
  quickExpenseSignal?: number;
}

type FinanceTab = 'expenses' | 'reports' | 'pnl';
type ReportKey =
  | 'sales'
  | 'quotations'
  | 'invoices'
  | 'payments'
  | 'customer_balances'
  | 'purchases'
  | 'supplier_balances'
  | 'expenses'
  | 'pnl'
  | 'branch_performance'
  | 'services'
  | 'inventory';

export const FinancePage: React.FC<FinancePageProps> = ({
  currentUser,
  quickExpenseSignal,
}) => {
  const { data, selectedBranchId, refreshAfterMutation, addToast } = useAppStore();
  const sym = data.settings.currencySymbol || 'Rs.';

  const canViewExpenses = hasPermission(currentUser, 'expenses.view');
  const canManageExpenses = hasPermission(currentUser, 'expenses.manage');
  const canViewReports = hasPermission(currentUser, 'reports.view');

  const [activeTab, setActiveTab] = useState<FinanceTab>(
    canViewExpenses ? 'expenses' : 'reports'
  );
  const [datePreset, setDatePreset] = useState<DatePreset | undefined>('all');
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [selectedReport, setSelectedReport] = useState<ReportKey>('sales');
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

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    category: data.settings.expenseCategories[0] || 'Transportation & Logistics',
    amount: '',
    expenseDate: getLocalPakistanDate(),
    branchId: defaultBranchId,
    paymentMethod: data.settings.paymentMethods[0] || 'Bank Transfer',
    paidBy: currentUser.name || '',
    relatedSalesOrderId: 0,
    description: '',
  });

  useEffect(() => {
    if (quickExpenseSignal && quickExpenseSignal > 0 && canManageExpenses) {
      setActiveTab('expenses');
      setExpenseModalOpen(true);
    }
  }, [quickExpenseSignal, canManageExpenses]);

  const handlePresetChange = (next: DatePreset) => {
    setDatePreset(next);
    setDateRange(getDatePresetRange(next));
  };

  const handleDateRangeChange = (next: { from: string; to: string }) => {
    setDateRange(next);
    setDatePreset(!next.from && !next.to ? 'all' : undefined);
  };

  const handleClearDates = () => {
    setDatePreset('all');
    setDateRange({ from: '', to: '' });
  };

  const { startDate, endDate } = useMemo(() => {
    const start = dateRange.from || '2000-01-01';
    const end = dateRange.to || '2099-12-31';
    return start <= end ? { startDate: start, endDate: end } : { startDate: end, endDate: start };
  }, [dateRange]);

  const financial = useMemo(
    () =>
      computeFinancialSummary({
        data,
        startDate,
        endDate,
        branchId: selectedBranchId || null,
      }),
    [data, startDate, endDate, selectedBranchId]
  );

  const expenses = useMemo(
    () =>
      filterByAllowedBranches(data.expenses, currentUser, selectedBranchId).filter(
        (e) => e.expenseDate >= startDate && e.expenseDate <= endDate
      ),
    [data.expenses, currentUser, selectedBranchId, startDate, endDate]
  );

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(expenseForm.amount);
    if (!expenseForm.title.trim() || !Number.isFinite(amt) || amt <= 0) {
      addToast('error', 'Enter an expense title and positive amount.');
      return;
    }
    setSubmitting(true);
    try {
      await api.expenses.create({
        title: expenseForm.title.trim(),
        category: expenseForm.category,
        amount: amt,
        expenseDate: expenseForm.expenseDate,
        branchId: Number(expenseForm.branchId),
        paymentMethod: expenseForm.paymentMethod,
        paidBy: expenseForm.paidBy,
        relatedSalesOrderId:
          expenseForm.relatedSalesOrderId > 0 ? Number(expenseForm.relatedSalesOrderId) : null,
        description: expenseForm.description.trim(),
      });
      await refreshAfterMutation('Expense logged successfully');
      setExpenseModalOpen(false);
      setExpenseForm({
        ...expenseForm,
        title: '',
        amount: '',
        relatedSalesOrderId: 0,
        description: '',
      });
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to save expense');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteExpense(id: number) {
    try {
      await api.expenses.delete(id);
      await refreshAfterMutation('Expense removed');
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to delete expense');
    }
  }

  const reportPayload = useMemo(() => {
    const inRange = (d: string) => d >= startDate && d <= endDate;
    const fOrders = filterByAllowedBranches(data.salesOrders, currentUser, selectedBranchId).filter(
      (o) => inRange(o.orderDate)
    );
    const fQuotes = filterByAllowedBranches(data.quotations, currentUser, selectedBranchId).filter(
      (q) => inRange(q.quotationDate)
    );
    const fInvoices = filterByAllowedBranches(data.invoices, currentUser, selectedBranchId).filter(
      (i) => inRange(i.invoiceDate)
    );
    const fPayments = filterByAllowedBranches(data.payments, currentUser, selectedBranchId).filter(
      (p) => !p.isVoided && inRange(p.paymentDate)
    );
    const fPOs = filterByAllowedBranches(data.purchaseOrders, currentUser, selectedBranchId).filter(
      (po) => inRange(po.purchaseDate)
    );
    const fServices = filterByAllowedBranches(
      data.serviceRequests,
      currentUser,
      selectedBranchId
    ).filter((s) => inRange(s.requestDate));
    const fInv = filterByAllowedBranches(data.inventory, currentUser, selectedBranchId);

    switch (selectedReport) {
      case 'sales':
        return {
          title: 'Sales Orders Report',
          rows: fOrders.map((o) => ({
            'Order #': o.orderNumber,
            Date: o.orderDate,
            Branch: o.branchName || '',
            Customer: o.customerName || '',
            Status: o.status,
            'Order Total': o.grandTotal,
          })),
        };
      case 'quotations':
        return {
          title: 'Quotations & Conversion Report',
          rows: fQuotes.map((q) => {
            const latest =
              q.versions.find((v) => v.versionNumber === q.currentVersionNumber) ||
              q.versions[q.versions.length - 1];
            return {
              'Quotation #': q.quotationNumber,
              Version: `v${q.currentVersionNumber}`,
              Date: q.quotationDate,
              Branch: q.branchName || '',
              Customer: q.customerName || '',
              Status: q.status,
              Value: latest?.grandTotal || 0,
            };
          }),
        };
      case 'invoices':
        return {
          title: 'Commercial Invoices Report',
          rows: fInvoices.map((i) => ({
            'Invoice #': i.invoiceNumber,
            Date: i.invoiceDate,
            'Due Date': i.dueDate,
            Branch: i.branchName || '',
            Customer: i.customerName || '',
            Status: i.status,
            Total: i.grandTotal,
            Paid: i.paidAmount,
            Remaining: i.remainingAmount,
          })),
        };
      case 'payments':
        return {
          title: 'Customer Payments & Receipts Report',
          rows: fPayments.map((p) => ({
            'Receipt #': p.receiptNumber,
            Date: p.paymentDate,
            Branch: p.branchName || '',
            Customer: p.customerName || '',
            'Invoice #': p.invoiceNumber || '',
            Method: p.paymentMethod,
            Reference: p.transactionRef,
            Amount: p.amount,
          })),
        };
      case 'customer_balances':
        return {
          title: 'Customer Outstanding Balances Report',
          rows: data.customers.map((c) => ({
            Customer: c.name,
            City: c.city,
            Phone: c.phone,
            'Total Invoiced': c.totalInvoiced || 0,
            'Total Paid': c.totalPaid || 0,
            'Outstanding Balance': c.outstandingBalance || 0,
          })),
        };
      case 'purchases':
        return {
          title: 'Purchase Orders Report',
          rows: fPOs.map((po) => ({
            'PO #': po.poNumber,
            Date: po.purchaseDate,
            Branch: po.branchName || '',
            Supplier: po.supplierName || '',
            Status: po.status,
            'Total Value': po.grandTotal,
          })),
        };
      case 'supplier_balances':
        return {
          title: 'Supplier Payables Report',
          rows: data.suppliers.map((s) => ({
            Supplier: s.name,
            City: s.city,
            Phone: s.phone,
            'Total Purchases': s.totalPurchases || 0,
            'Total Paid': s.totalPaid || 0,
            'Payable Balance': s.outstandingBalance || 0,
          })),
        };
      case 'expenses':
        return {
          title: 'Operating & Project Expenses Report',
          rows: expenses.map((e) => ({
            Date: e.expenseDate,
            Title: e.title,
            Category: e.category,
            Branch: e.branchName || '',
            'Linked Order': e.relatedSalesOrderNumber || 'General',
            Method: e.paymentMethod,
            Amount: e.amount,
          })),
        };
      case 'pnl':
        return {
          title: 'Profit & Loss Statement',
          rows: [
            { Metric: 'Invoiced Revenue', Amount: financial.summary.invoicedRevenue },
            { Metric: 'Cost of Goods Sold (COGS)', Amount: financial.summary.cogs },
            { Metric: 'Gross Profit', Amount: financial.summary.grossProfit },
            { Metric: 'Direct Project Expenses', Amount: financial.summary.directProjectExpenses },
            { Metric: 'General Operating Expenses', Amount: financial.summary.operatingExpenses },
            { Metric: 'Project Profit', Amount: financial.summary.projectProfit },
            { Metric: 'Net Profit', Amount: financial.summary.netProfit },
          ],
        };
      case 'branch_performance':
        return {
          title: 'Branch Performance Comparison (Faisalabad / Lahore / Karachi)',
          rows: financial.branchBreakdown.map((b) => ({
            Branch: b.branchName,
            Orders: b.ordersCount,
            'Invoiced Revenue': b.invoicedRevenue,
            'Payments Received': b.paymentsReceived,
            COGS: b.cogs,
            Expenses: b.expenses,
            'Gross Profit': b.grossProfit,
            'Net Profit': b.netProfit,
          })),
        };
      case 'services':
        return {
          title: 'Field Services & Maintenance Report',
          rows: fServices.map((s) => ({
            'Ticket #': s.ticketNumber,
            Date: s.requestDate,
            Branch: s.branchName || '',
            Customer: s.customerName || '',
            Equipment: s.productName,
            Type: s.serviceType,
            Status: s.status,
            Visits: s.visits.length,
          })),
        };
      case 'inventory':
        return {
          title: 'Multi-Branch Inventory Valuation & Stock Levels',
          rows: fInv.map((inv) => ({
            SKU: inv.productSku || '',
            Product: inv.productName || '',
            Branch: inv.branchName || '',
            'On Hand': inv.quantityOnHand,
            Reserved: inv.reservedQuantity,
            Available: inv.availableQuantity,
            'Low Stock Alert': inv.lowStockLevel,
          })),
        };
    }
  }, [
    selectedReport,
    data,
    currentUser,
    selectedBranchId,
    startDate,
    endDate,
    expenses,
    financial,
  ]);

  function handleExportExcel() {
    if (!reportPayload.rows.length) {
      addToast('info', 'No rows to export for this filter.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(reportPayload.rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `Taiho_${selectedReport}_${startDate}_to_${endDate}.xlsx`);
    addToast('success', `Exported ${reportPayload.title} (.xlsx)`);
  }

  const expenseCols: DataTableColumn<Expense>[] = [
    {
      key: 'expenseDate',
      header: 'Date',
      sortable: true,
      render: (e) => formatDate(e.expenseDate),
    },
    {
      key: 'title',
      header: 'Expense Title & Scope',
      sortable: true,
      render: (e) => (
        <div>
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{e.title}</div>
          <div className="text-[11px] text-[#636B76]">
            {e.branchName} · {e.relatedSalesOrderNumber ? `Project: ${e.relatedSalesOrderNumber}` : 'General Operating'}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (e) => (
        <span className="px-2.5 py-1 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] text-[11px] font-bold">
          {e.category}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Paid Via',
      render: (e) => (
        <div className="text-xs">
          <div className="font-semibold">{e.paymentMethod}</div>
          <div className="text-[#636B76]">{e.paidBy || '-'}</div>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortable: true,
      render: (e) => (
        <span className="font-bold tabular-nums text-[#B91C1C] dark:text-[#FCA5A5]">
          {formatPKR(e.amount, sym)}
        </span>
      ),
    },
    ...(canManageExpenses
      ? [
          {
            key: 'actions',
            header: '',
            align: 'right' as const,
            render: (e: Expense) => (
              <ConfirmDeleteButton
                ariaLabel={`Delete expense ${e.title}`}
                onConfirm={() => handleDeleteExpense(e.id)}
              />
            ),
          },
        ]
      : []),
  ];

  const reportOptions: Array<{ key: ReportKey; label: string }> = [
    { key: 'sales', label: '1. Sales Orders' },
    { key: 'quotations', label: '2. Quotations' },
    { key: 'invoices', label: '3. Invoices' },
    { key: 'payments', label: '4. Payments' },
    { key: 'customer_balances', label: '5. Customer Balances' },
    { key: 'purchases', label: '6. Purchases' },
    { key: 'supplier_balances', label: '7. Supplier Payables' },
    { key: 'expenses', label: '8. Expenses' },
    { key: 'pnl', label: '9. Profit & Loss' },
    { key: 'branch_performance', label: '10. Branch Comparison' },
    { key: 'services', label: '11. Field Services' },
    { key: 'inventory', label: '12. Inventory Stock' },
  ];

  const previewKeys = reportPayload.rows.length > 0 ? Object.keys(reportPayload.rows[0]) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#14161A] dark:text-[#F2F4F5]">
            Finance, Expenses &amp; Management Reports
          </h1>
          <p className="text-sm text-[#636B76] dark:text-[#8A929C]">
            Strict Revenue vs. Cash separation, COGS-backed Profit &amp; Loss, and 12 Excel-ready business reports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateFilterBar
            layoutId="financeDateFilterPill"
            presets={ALL_TIME_DATE_PRESETS}
            from={dateRange.from}
            to={dateRange.to}
            onChange={handleDateRangeChange}
            preset={datePreset}
            onPresetChange={handlePresetChange}
            onClear={handleClearDates}
          />
          {canManageExpenses && (
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record Expense</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Financial KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[22px] p-5 bg-[#A9C8FA] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Invoiced Revenue</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">
            {formatPKR(financial.summary.invoicedRevenue, sym)}
          </div>
          <div className="text-xs opacity-75 mt-1">
            Cash Collected: {formatPKR(financial.summary.paymentsReceived, sym)}
          </div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#C9C3F5] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Gross Profit</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">
            {formatPKR(financial.summary.grossProfit, sym)}
          </div>
          <div className="text-xs opacity-75 mt-1">
            COGS: {formatPKR(financial.summary.cogs, sym)}
          </div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#F6E7A1] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Total Expenses</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">
            {formatPKR(financial.summary.totalExpenses, sym)}
          </div>
          <div className="text-xs opacity-75 mt-1">
            Project: {formatPKR(financial.summary.directProjectExpenses, sym)}
          </div>
        </div>
        <div className="rounded-[22px] p-5 bg-[#92E2B3] text-[#14161A]">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">Net Profit</div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums">
            {formatPKR(financial.summary.netProfit, sym)}
          </div>
          <div className="text-xs opacity-75 mt-1">
            Project Profit: {formatPKR(financial.summary.projectProfit, sym)}
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="bg-white dark:bg-[#181B1F] rounded-[24px] p-5 border border-[#E3E6E8]/70 dark:border-[#2A2F35] shadow-sm space-y-5">
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328]">
          {canViewExpenses && (
            <button
              type="button"
              onClick={() => setActiveTab('expenses')}
              className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'expenses'
                  ? 'bg-[#14161A] text-white dark:bg-[#D4F56B] dark:text-[#14161A]'
                  : 'text-[#636B76] dark:text-[#8A929C]'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>Expenses ({expenses.length})</span>
            </button>
          )}
          {canViewReports && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('pnl')}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'pnl'
                    ? 'bg-[#14161A] text-white dark:bg-[#D4F56B] dark:text-[#14161A]'
                    : 'text-[#636B76] dark:text-[#8A929C]'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Profit &amp; Loss Statement</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'reports'
                    ? 'bg-[#14161A] text-white dark:bg-[#D4F56B] dark:text-[#14161A]'
                    : 'text-[#636B76] dark:text-[#8A929C]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>12 Exportable Reports</span>
              </button>
            </>
          )}
        </div>

        {activeTab === 'expenses' && (
          <DataTable
            tableId="taiho_expenses"
            data={expenses}
            columns={expenseCols}
            keyExtractor={(e) => e.id}
            searchPlaceholder="Search expense title, category, branch, sales order..."
            emptyMessage="No expenses logged in this period."
          />
        )}

        {activeTab === 'pnl' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-[20px] border border-[#E3E6E8] dark:border-[#2A2F35] p-5 space-y-3">
              <div className="flex items-center gap-2 font-extrabold text-sm text-[#14161A] dark:text-[#F2F4F5]">
                <BarChart3 className="w-4 h-4 text-[#17807D]" />
                <span>Statement of Profitability (No Purchase Double-Counting)</span>
              </div>
              <div className="divide-y divide-[#E3E6E8] dark:divide-[#2A2F35] text-sm">
                {[
                  { label: 'Invoiced Revenue (Issued / Paid)', value: financial.summary.invoicedRevenue, bold: true },
                  { label: 'Less: Cost of Goods Sold (COGS)', value: -financial.summary.cogs },
                  { label: 'Gross Profit', value: financial.summary.grossProfit, bold: true, accent: 'text-[#17807D]' },
                  { label: 'Less: Direct Project Expenses', value: -financial.summary.directProjectExpenses },
                  { label: 'Less: Operating Expenses (Rent, Salaries, Utilities)', value: -financial.summary.operatingExpenses },
                  { label: 'Net Operating Profit', value: financial.summary.netProfit, bold: true, accent: 'text-[#15803D]' },
                ].map((row) => (
                  <div key={row.label} className="py-2.5 flex items-center justify-between gap-2">
                    <span className={row.bold ? 'font-bold' : 'text-[#636B76] dark:text-[#8A929C]'}>
                      {row.label}
                    </span>
                    <span className={`tabular-nums ${row.bold ? 'font-extrabold' : 'font-semibold'} ${row.accent || ''}`}>
                      {formatPKR(row.value, sym)}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#636B76] dark:text-[#8A929C]">
                Note: Supplier Purchase Orders ({formatPKR(financial.summary.totalPurchaseCosts, sym)}) are tracked in Procurement &amp; COGS — never double-counted as operating expenses.
              </p>
            </div>

            <div className="rounded-[20px] border border-[#E3E6E8] dark:border-[#2A2F35] p-5 space-y-3">
              <h3 className="font-extrabold text-sm text-[#14161A] dark:text-[#F2F4F5]">
                Branch Profitability Comparison
              </h3>
              <div className="space-y-2.5">
                {financial.branchBreakdown.map((b) => (
                  <div
                    key={b.branchId}
                    className="p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#1F2328] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-sm">{b.branchName}</div>
                      <div className="text-xs text-[#636B76]">
                        {b.ordersCount} order(s) · Cash Collected {formatPKR(b.paymentsReceived, sym)}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-xs font-bold text-[#14161A] dark:text-[#F2F4F5]">
                        Rev: {formatPKR(b.invoicedRevenue, sym)}
                      </div>
                      <div className="text-xs font-extrabold text-[#17807D]">
                        Net: {formatPKR(b.netProfit, sym)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {reportOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSelectedReport(opt.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                      selectedReport === opt.key
                        ? 'bg-[#17807D] text-white'
                        : 'bg-[#F3F5F6] dark:bg-[#1F2328] text-[#636B76] dark:text-[#8A929C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleExportExcel}
                className="min-h-[38px] px-4 py-2 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>

            <div className="rounded-[18px] border border-[#E3E6E8] dark:border-[#2A2F35] overflow-x-auto">
              <div className="px-4 py-3 bg-[#F8F9FA] dark:bg-[#1F2328] border-b border-[#E3E6E8] dark:border-[#2A2F35] flex items-center justify-between">
                <span className="text-xs font-extrabold">{reportPayload.title}</span>
                <span className="text-[11px] text-[#636B76]">{reportPayload.rows.length} row(s)</span>
              </div>
              {reportPayload.rows.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#636B76]">
                  No records match the selected date window and branch.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E3E6E8] dark:border-[#2A2F35] text-left text-[#636B76]">
                      {previewKeys.map((k) => (
                        <th key={k} className="px-4 py-2.5 font-bold whitespace-nowrap">
                          {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E6E8]/60 dark:divide-[#2A2F35]">
                    {reportPayload.rows.slice(0, 50).map((row, idx) => (
                      <tr key={idx}>
                        {previewKeys.map((k) => {
                          const val = (row as Record<string, unknown>)[k];
                          const isMoney =
                            typeof val === 'number' &&
                            !['Orders', 'Visits', 'On Hand', 'Reserved', 'Available', 'Low Stock Alert'].includes(k);
                          return (
                            <td key={k} className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                              {isMoney ? formatPKR(val, sym) : String(val ?? '-')}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Record Expense Modal */}
      <Modal
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Record Operating or Project Expense"
        maxWidth="lg"
      >
        <form onSubmit={handleCreateExpense} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Expense Title *</label>
              <input
                type="text"
                value={expenseForm.title}
                onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                placeholder="e.g. Crane rental for Faisalabad installation"
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Category</label>
              <select
                value={expenseForm.category}
                onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                {data.settings.expenseCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Amount ({sym}) *</label>
              <input
                type="number"
                min={1}
                step="0.01"
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
                required
              />
            </div>
            <DatePicker
              label="Date"
              value={expenseForm.expenseDate}
              onChange={(val) => setExpenseForm({ ...expenseForm, expenseDate: val })}
              required
            />
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Branch</label>
              <select
                value={expenseForm.branchId}
                onChange={(e) => setExpenseForm({ ...expenseForm, branchId: Number(e.target.value) })}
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
              <label className="block text-xs font-bold text-[#636B76] mb-1">
                Link to Sales Order (Optional Project Cost)
              </label>
              <select
                value={expenseForm.relatedSalesOrderId}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, relatedSalesOrderId: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              >
                <option value={0}>General Operating Expense</option>
                {data.salesOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} — {o.customerName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#636B76] mb-1">Payment Method</label>
              <select
                value={expenseForm.paymentMethod}
                onChange={(e) => setExpenseForm({ ...expenseForm, paymentMethod: e.target.value })}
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
              <label className="block text-xs font-bold text-[#636B76] mb-1">Paid By</label>
              <input
                type="text"
                value={expenseForm.paidBy}
                onChange={(e) => setExpenseForm({ ...expenseForm, paidBy: e.target.value })}
                className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#636B76] mb-1">Description</label>
            <textarea
              rows={2}
              value={expenseForm.description}
              onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
              className="w-full rounded-xl border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#1F2328] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] text-xs font-extrabold cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

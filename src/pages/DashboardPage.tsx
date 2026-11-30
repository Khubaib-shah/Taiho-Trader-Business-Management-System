import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Wallet,
  FileSpreadsheet,
  Wrench,
  ArrowUpRight,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { AuthUser } from '../types/index.ts';
import { NavItemKey } from '../components/shell/FloatingIslandShell.tsx';
import { AppleBubbleButton } from '../components/common/AppleBubbleButton.tsx';
import {
  InteractiveBarChart,
  PageHeader,
  StatCard,
  StatusBadge,
  inferStatusTone,
} from '../components/common/DesignSystem.tsx';
import {
  ALL_TIME_DATE_PRESETS,
  DateFilterBar,
  DatePreset,
  getDatePresetRange,
} from '../components/common/DatePicker.tsx';
import { formatPKR } from '../utils/formatters.ts';
import {
  computeFinancialSummary,
  getLocalPakistanDate,
  roundMoney,
} from '../utils/taihoMath.ts';

interface DashboardPageProps {
  currentUser: AuthUser;
  onNavigate: (tab: NavItemKey) => void;
  onQuickAction: (action: 'new-quotation' | 'new-service' | 'new-expense') => void;
}

type ChartRangeKey = '7d' | '14d' | '30d';

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  onQuickAction,
}) => {
  const { data, selectedBranchId } = useAppStore();
  const [datePreset, setDatePreset] = useState<DatePreset | undefined>('all');
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [chartRange, setChartRange] = useState<ChartRangeKey>('14d');

  const currency = data.settings.currencySymbol || 'Rs.';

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

  const range = useMemo(() => {
    const start = dateRange.from || '2000-01-01';
    const end = dateRange.to || '2099-12-31';
    return start <= end ? { startDate: start, endDate: end } : { startDate: end, endDate: start };
  }, [dateRange]);

  const report = useMemo(
    () =>
      computeFinancialSummary({
        data,
        startDate: range.startDate,
        endDate: range.endDate,
        branchId: selectedBranchId || null,
      }),
    [data, selectedBranchId, range]
  );

  const { summary, dailySeries, branchBreakdown } = report;

  const monthlyRevenue = useMemo(() => {
    const currentMonthPrefix = getLocalPakistanDate().slice(0, 7);
    return roundMoney(
      data.invoices
        .filter(
          (inv) =>
            inv.status !== 'DRAFT' &&
            inv.status !== 'CANCELLED' &&
            (!selectedBranchId || inv.branchId === selectedBranchId) &&
            inv.invoiceDate.startsWith(currentMonthPrefix)
        )
        .reduce((acc, inv) => acc + inv.grandTotal, 0)
    );
  }, [data.invoices, selectedBranchId]);

  const lowStockCount = useMemo(() => {
    if (!data.settings.inventoryEnabled) return 0;
    return data.inventory.filter(
      (i) =>
        (!selectedBranchId || i.branchId === selectedBranchId) &&
        i.quantityOnHand <= i.lowStockLevel
    ).length;
  }, [data.inventory, data.settings.inventoryEnabled, selectedBranchId]);

  const chartData = useMemo(() => {
    const sliceCount = chartRange === '7d' ? 7 : chartRange === '14d' ? 14 : 30;
    return dailySeries.slice(-sliceCount).map((d) => ({
      key: d.date,
      label: d.date.slice(5),
      fullLabel: d.date,
      primary: d.invoicedRevenue,
      secondary: d.paymentsReceived,
      tertiary: d.expenses,
    }));
  }, [dailySeries, chartRange]);

  const recentQuotations = useMemo(
    () =>
      data.quotations
        .filter((q) => !selectedBranchId || q.branchId === selectedBranchId)
        .slice()
        .sort((a, b) => b.quotationDate.localeCompare(a.quotationDate))
        .slice(0, 5),
    [data.quotations, selectedBranchId]
  );

  const recentServices = useMemo(
    () =>
      data.serviceRequests
        .filter((s) => !selectedBranchId || s.branchId === selectedBranchId)
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 4),
    [data.serviceRequests, selectedBranchId]
  );

  return (
    <div className="space-y-5">
      {/* HEADER BAR + DATE FILTER BAR */}
      <PageHeader
        breadcrumb="Taiho Trader · Operations Desk"
        title={`${data.settings.companyName} — Overview`}
        subtitle="Invoiced revenue vs received cash, branch P&L, sales pipeline, and after-sales service health"
        secondaryActions={
          <DateFilterBar
            layoutId="dashboardDateFilterPill"
            presets={ALL_TIME_DATE_PRESETS}
            from={dateRange.from}
            to={dateRange.to}
            onChange={handleDateRangeChange}
            preset={datePreset}
            onPresetChange={handlePresetChange}
            onClear={handleClearDates}
          />
        }
      />

      {/* 4 SIGNATURE PASTEL KPI CARDS (Invariant #14161A ink in Light & Dark) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          tone="lavender"
          label="Invoiced Revenue"
          value={summary.invoicedRevenue}
          prefix={`${currency} `}
          icon={<TrendingUp className="w-4 h-4" />}
          subtext={`Cash Received: ${formatPKR(summary.paymentsReceived, currency)}`}
          onClick={() => onNavigate('sales')}
        />

        <StatCard
          tone="sky"
          label="Outstanding Invoices"
          value={summary.outstandingCustomerBalance}
          prefix={`${currency} `}
          icon={<Wallet className="w-4 h-4" />}
          subtext={`This Month: ${formatPKR(monthlyRevenue, currency)}`}
          badge={`${summary.outstandingInvoicesCount} open`}
          onClick={() => onNavigate('sales')}
        />

        <StatCard
          tone="mint"
          label="Net Profit"
          value={summary.netProfit}
          prefix={`${currency} `}
          icon={<CheckCircle2 className="w-4 h-4" />}
          subtext={`Gross: ${formatPKR(summary.grossProfit, currency)}`}
          onClick={() => onNavigate('finance')}
        />

        <StatCard
          tone="butter"
          label="Pending Orders"
          value={summary.pendingOrders}
          icon={<FileSpreadsheet className="w-4 h-4" />}
          subtext={`${summary.acceptedQuotations} accepted quotes`}
          badge={`${summary.quotationConversionRate}% conv`}
          onClick={() => onNavigate('sales')}
        />
      </div>

      {/* SECONDARY OPERATIONAL METRICS STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Customers', value: summary.totalCustomers.toString(), tab: 'crm' as NavItemKey },
          { label: 'Active Leads', value: summary.newLeads.toString(), tab: 'crm' as NavItemKey },
          { label: 'Pending Quotations', value: summary.pendingQuotations.toString(), tab: 'sales' as NavItemKey },
          { label: 'Sales Orders Value', value: formatPKR(summary.totalSalesOrdersValue, currency), tab: 'sales' as NavItemKey },
          { label: 'Total Expenses', value: formatPKR(summary.totalExpenses, currency), tab: 'finance' as NavItemKey },
          { label: 'Active Services', value: summary.activeServiceRequests.toString(), tab: 'operations' as NavItemKey },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.tab)}
            className="text-left rounded-[20px] p-4 bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] hover:border-[#17807D] dark:hover:border-[#D4F56B] transition cursor-pointer"
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#636B76] dark:text-[#8A929C] truncate">
              {item.label}
            </div>
            <div className="mt-1.5 text-base font-extrabold tabular-nums tracking-[-0.01em] text-[#14161A] dark:text-[#F2F4F5] truncate">
              {item.value}
            </div>
          </button>
        ))}
      </div>

      {lowStockCount > 0 && (
        <div className="rounded-[20px] bg-[#F6E7A1]/45 dark:bg-[#F5B544]/15 border border-[#F5B544]/50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[#7A5400] dark:text-[#F6E7A1] font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{lowStockCount} inventory item(s) are at or below low-stock threshold.</span>
          </div>
          <AppleBubbleButton
            type="button"
            onClick={() => onNavigate('operations')}
            className="h-8 px-3.5 rounded-full bg-[#D4F56B] text-[#14161A] font-extrabold text-[11px] cursor-pointer"
          >
            <span className="relative z-10">Review Inventory</span>
          </AppleBubbleButton>
        </div>
      )}

      {/* PRIMARY BENTO ROW: TAP-TO-INSPECT BAR CHART + DEEP TEAL BRANCH HERO CARD */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <InteractiveBarChart
            title="Invoiced Revenue vs Cash Received"
            subtitle="Accrual revenue kept strictly separate from cash collections"
            data={chartData}
            primaryLabel="Invoiced"
            secondaryLabel="Cash Received"
            tertiaryLabel="Expenses"
            formatValue={(v) => formatPKR(v, currency)}
            rangeOptions={[
              { key: '7d', label: '7D' },
              { key: '14d', label: '14D' },
              { key: '30d', label: '30D' },
            ]}
            activeRange={chartRange}
            onRangeChange={(k) => setChartRange(k as ChartRangeKey)}
            onFullReport={() => onNavigate('finance')}
            fullReportLabel="Full P&L"
            emptyMessage="No financial transactions recorded for this date range."
          />
        </div>

        {/* Deep Teal Branch Performance & Quick Desk Actions Card (§8.10) */}
        <div className="lg:col-span-4 rounded-[20px] p-5 bg-[#17807D] dark:bg-[#146B69] text-white shadow-[0_8px_24px_rgba(23,128,125,0.22)] flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-extrabold tracking-[0.08em] uppercase text-[#D4F56B]">
                  Multi-Branch Desk
                </div>
                <h2 className="text-lg font-extrabold leading-tight mt-0.5">
                  Branch Performance
                </h2>
                <p className="text-xs text-white/75 mt-0.5">Faisalabad · Lahore · Karachi</p>
              </div>
              <span className="w-9 h-9 rounded-[12px] bg-white/12 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4 text-[#D4F56B]" />
              </span>
            </div>

            <div className="space-y-2.5">
              {branchBreakdown.map((b) => (
                <div
                  key={b.branchId}
                  className="rounded-[16px] bg-white/10 border border-white/15 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">{b.branchName}</span>
                    <span className="text-xs tabular-nums font-bold text-[#D4F56B]">
                      Net {formatPKR(b.netProfit, currency)}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-white/80">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider opacity-70">Invoiced</div>
                      <div className="tabular-nums font-bold text-white">
                        {formatPKR(b.invoicedRevenue, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider opacity-70">Received</div>
                      <div className="tabular-nums font-bold text-white">
                        {formatPKR(b.paymentsReceived, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider opacity-70">Orders</div>
                      <div className="tabular-nums font-bold text-white">{b.ordersCount}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/15">
            <AppleBubbleButton
              type="button"
              onClick={() => onQuickAction('new-quotation')}
              hoverScale={1.02}
              tapScale={0.93}
              rippleClassName="bg-white/35"
              className="w-full py-2.5 px-4 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="relative z-10 w-3.5 h-3.5 stroke-[2.5]" />
              <span className="relative z-10">New Quotation</span>
            </AppleBubbleButton>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onQuickAction('new-service')}
                className="py-2 px-3 rounded-full bg-white/12 hover:bg-white/20 text-white font-bold text-[11px] transition-colors cursor-pointer whitespace-nowrap"
              >
                + Service Ticket
              </button>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="py-2 px-3 rounded-full bg-white/12 hover:bg-white/20 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>P&amp;L Reports</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECONDARY ROW: RECENT QUOTATIONS & SERVICE QUEUE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] rounded-[20px] p-5 shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm sm:text-base font-bold text-[#14161A] dark:text-[#F2F4F5]">
              Recent Quotations
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-bold text-[#17807D] dark:text-[#D4F56B] hover:underline cursor-pointer"
            >
              Manage All
            </button>
          </div>
          <div className="divide-y divide-[#E3E6E8] dark:divide-[#2A2F35]">
            {recentQuotations.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#636B76]">No quotations found.</p>
            ) : (
              recentQuotations.map((q) => {
                const cust = data.customers.find((c) => c.id === q.customerId);
                const latest =
                  q.versions.find((v) => v.versionNumber === q.currentVersionNumber) ||
                  q.versions[q.versions.length - 1];
                return (
                  <div key={q.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-2">
                        <span className="font-mono tabular-nums">{q.quotationNumber}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#EDEEEF] dark:bg-[#272C33] text-[10px] font-mono font-bold">
                          v{q.currentVersionNumber}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#636B76] dark:text-[#8A929C] truncate mt-0.5">
                        {cust?.name || q.customerName || 'Customer'} · {q.quotationDate}
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <div className="font-mono tabular-nums font-extrabold text-[#14161A] dark:text-[#F2F4F5]">
                        {formatPKR(latest?.grandTotal || 0, currency)}
                      </div>
                      <StatusBadge
                        label={q.status.replace(/_/g, ' ')}
                        tone={inferStatusTone(q.status)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] rounded-[20px] p-5 shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm sm:text-base font-bold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1.5">
              <Wrench className="w-4 h-4 text-[#17807D] dark:text-[#D4F56B]" />
              Service &amp; Maintenance Queue
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="text-xs font-bold text-[#17807D] dark:text-[#D4F56B] hover:underline cursor-pointer"
            >
              View Queue
            </button>
          </div>
          <div className="space-y-2.5">
            {recentServices.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#636B76]">No service requests logged.</p>
            ) : (
              recentServices.map((s) => {
                const cust = data.customers.find((c) => c.id === s.customerId);
                return (
                  <div
                    key={s.id}
                    className="rounded-[16px] p-3.5 bg-[#F8F9FA] dark:bg-[#20242A] border border-[#E3E6E8] dark:border-[#2A2F35] text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono tabular-nums font-bold text-[#14161A] dark:text-[#F2F4F5]">
                        {s.ticketNumber}
                      </span>
                      <StatusBadge
                        label={s.status.replace(/_/g, ' ')}
                        tone={inferStatusTone(s.status)}
                      />
                    </div>
                    <div className="mt-1.5 font-bold text-[#14161A] dark:text-[#F2F4F5] truncate">
                      {s.productName}
                    </div>
                    <div className="mt-1 text-[11px] text-[#636B76] dark:text-[#8A929C] flex items-center justify-between gap-2">
                      <span className="truncate">{cust?.name || s.customerName || 'Customer'}</span>
                      <span className="flex items-center gap-1 font-mono tabular-nums shrink-0">
                        <Clock className="w-3 h-3" /> {s.visits.length} visit(s)
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

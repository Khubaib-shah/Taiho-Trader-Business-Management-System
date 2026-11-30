import React, { useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { AnimatedNumber } from './AnimatedNumber.tsx';
import { AppleBubbleButton } from './AppleBubbleButton.tsx';
import { Modal } from './Modal.tsx';
import { Select } from './Select.tsx';

/* -------------------------------------------------------------------------- */
/* 1. FORM FIELD & STANDARD INPUT CLASS (DESIGN.md §8.3)                      */
/* -------------------------------------------------------------------------- */

export const INPUT_CLASS =
  'w-full min-h-[42px] px-3.5 py-2 rounded-[14px] border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F3F5F6]/70 dark:bg-[#1F2328]/80 text-xs font-medium text-[#14161A] dark:text-[#F2F4F5] placeholder:text-[#636B76] dark:placeholder:text-[#8A929C] focus:outline-none focus:ring-2 focus:ring-[#D4F56B] focus:border-[#D4F56B] disabled:opacity-50';

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  helper?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  required,
  error,
  helper,
  children,
  className = '',
}) => (
  <div className={`space-y-1.5 ${className}`}>
    <label
      htmlFor={htmlFor}
      className="block text-[11px] font-bold uppercase tracking-[0.05em] text-[#4A515B] dark:text-[#A3AAB3]"
    >
      {label}
      {required && <span className="text-rose-500 ml-0.5">*</span>}
    </label>
    {children}
    {error ? (
      <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{error}</p>
    ) : helper ? (
      <p className="text-[11px] text-[#636B76] dark:text-[#8A929C]">{helper}</p>
    ) : null}
  </div>
);

/* -------------------------------------------------------------------------- */
/* 2. STATUS BADGE (DESIGN.md §3.3 & §8.7)                                    */
/* -------------------------------------------------------------------------- */

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'teal';

export const STATUS_TONE_STYLES: Record<StatusTone, string> = {
  neutral:
    'bg-[#EDEEEF] text-[#4A515B] border-[#E3E6E8] dark:bg-[#272C33] dark:text-[#A3AAB3] dark:border-[#373E47]',
  success:
    'bg-[#92E2B3]/35 text-[#0E5A36] border-[#92E2B3] dark:bg-[#2FB67C]/20 dark:text-[#92E2B3] dark:border-[#2FB67C]/40',
  warning:
    'bg-[#F6E7A1]/60 text-[#7A5400] border-[#F5B544]/60 dark:bg-[#F5B544]/15 dark:text-[#F6E7A1] dark:border-[#F5B544]/40',
  danger:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  info: 'bg-[#A9C8FA]/40 text-[#19407A] border-[#A9C8FA] dark:bg-[#A9C8FA]/15 dark:text-[#A9C8FA] dark:border-[#A9C8FA]/35',
  teal: 'bg-[#17807D]/12 text-[#126260] border-[#17807D]/30 dark:bg-[#17807D]/25 dark:text-[#7CE0DC] dark:border-[#17807D]/45',
};

const BADGE_ICONS = {
  check: CheckCircle2,
  clock: Clock,
  warn: AlertTriangle,
  error: XCircle,
  lock: Lock,
  live: Radio,
  alert: AlertCircle,
};

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  icon?: keyof typeof BADGE_ICONS;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = 'neutral',
  icon,
  className = '',
}) => {
  const IconComp = icon ? BADGE_ICONS[icon] : null;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${STATUS_TONE_STYLES[tone]} ${className}`}
    >
      {IconComp && <IconComp className="w-3 h-3 shrink-0" />}
      <span>{label}</span>
    </span>
  );
};

export function inferStatusTone(status: string): StatusTone {
  const s = (status || '').toUpperCase();
  if (
    s.includes('PAID') ||
    s.includes('ACCEPTED') ||
    s.includes('COMPLETED') ||
    s.includes('DELIVERED') ||
    s.includes('CONVERTED') ||
    s.includes('ACTIVE') ||
    s.includes('RECEIVED')
  ) {
    return 'success';
  }
  if (s.includes('CANCEL') || s.includes('REJECT') || s.includes('OVERDUE') || s.includes('VOID') || s.includes('EXPIRED')) {
    return 'danger';
  }
  if (s.includes('PARTIAL') || s.includes('PENDING') || s.includes('PROGRESS') || s.includes('SCHEDULED') || s.includes('OPEN')) {
    return 'warning';
  }
  if (s.includes('SENT') || s.includes('CONFIRMED') || s.includes('DISPATCH')) {
    return 'info';
  }
  return 'neutral';
}

/* -------------------------------------------------------------------------- */
/* 3. PASTEL STAT CARD (DESIGN.md §3.2 & §8.1)                                */
/* -------------------------------------------------------------------------- */

export type StatCardTone = 'lavender' | 'sky' | 'mint' | 'butter';

const STAT_TONE_BG: Record<StatCardTone, string> = {
  lavender: 'bg-[#C9C3F5]',
  sky: 'bg-[#A9C8FA]',
  mint: 'bg-[#92E2B3]',
  butter: 'bg-[#F6E7A1]',
};

export interface StatCardProps {
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  formatter?: (val: number) => string;
  decimals?: number;
  subtext?: React.ReactNode;
  badge?: string;
  tone: StatCardTone;
  icon: React.ReactNode;
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  prefix,
  suffix,
  formatter,
  decimals = 0,
  subtext,
  badge,
  tone,
  icon,
  onClick,
}) => {
  const interactive = Boolean(onClick);
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#14161A]/75 truncate">
          {label}
        </span>
        <span className="w-8 h-8 rounded-full bg-white/60 text-[#14161A] flex items-center justify-center shrink-0">
          {icon}
        </span>
      </div>

      <div className="text-[24px] sm:text-[26px] font-extrabold tracking-[-0.02em] leading-none tabular-nums text-[#14161A]">
        <AnimatedNumber
          value={value}
          prefix={prefix}
          suffix={suffix}
          formatter={formatter}
          decimals={decimals}
        />
      </div>

      {(subtext || badge) && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/8">
          <span className="text-xs font-medium text-[#14161A]/70 truncate">{subtext}</span>
          {badge && (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums bg-white/75 text-[#14161A] shrink-0">
              {badge}
            </span>
          )}
        </div>
      )}
    </>
  );

  const classes = `${STAT_TONE_BG[tone]} rounded-[20px] p-5 border border-black/5 shadow-[0_1px_2px_rgba(20,22,26,0.04),0_6px_18px_rgba(20,22,26,0.05)] flex flex-col justify-between gap-3 text-left ${
    interactive ? 'cursor-pointer hover:-translate-y-0.5 transition-transform duration-150' : ''
  }`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
};

/* -------------------------------------------------------------------------- */
/* 4. PAGE HEADER & SEGMENTED TABS (DESIGN.md §8.2)                           */
/* -------------------------------------------------------------------------- */

export interface WorkspaceHeaderMeta {
  dateLabel: string;
  branchName: string;
}

const WorkspaceHeaderContext = React.createContext<WorkspaceHeaderMeta | null>(null);

export const WorkspaceHeaderProvider: React.FC<{
  value: WorkspaceHeaderMeta;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <WorkspaceHeaderContext.Provider value={value}>{children}</WorkspaceHeaderContext.Provider>
);

export function useWorkspaceHeaderMeta(): WorkspaceHeaderMeta | null {
  return React.useContext(WorkspaceHeaderContext);
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  toolbar?: React.ReactNode;
  secondaryActions?: React.ReactNode;
  primaryAction?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  toolbar,
  secondaryActions,
  primaryAction,
  className = '',
}) => {
  const workspaceMeta = useWorkspaceHeaderMeta();
  const metaLine =
    subtitle ??
    (workspaceMeta ? `${workspaceMeta.dateLabel} · ${workspaceMeta.branchName}` : undefined);

  return (
    <div
      className={`flex flex-wrap xl:flex-nowrap items-center justify-between gap-x-4 gap-y-3 ${className}`}
    >
      <div className="min-w-0 mr-auto">
        <h1 className="text-[22px] sm:text-[26px] leading-tight font-extrabold tracking-[-0.02em] text-[#14161A] dark:text-[#F2F4F5] truncate">
          {title}
        </h1>
        {metaLine && (
          <p className="text-xs font-medium text-[#636B76] dark:text-[#8A929C] mt-0.5 truncate">
            {metaLine}
          </p>
        )}
      </div>

      {toolbar && (
        <div className="order-3 xl:order-2 w-full xl:w-auto shrink-0">{toolbar}</div>
      )}

      {(secondaryActions || primaryAction) && (
        <div className="order-2 xl:order-3 flex flex-wrap items-center gap-2 shrink-0">
          {secondaryActions}
          {primaryAction}
        </div>
      )}
    </div>
  );
};

export interface SegmentedTabItem<T extends string = string> {
  key: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface SegmentedTabsProps<T extends string = string> {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId?: string;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedTabs<T extends string = string>({
  items,
  value,
  onChange,
  layoutId,
  ariaLabel = 'Section tabs',
  className = '',
}: SegmentedTabsProps<T>) {
  const autoId = useId();
  const pillLayoutId = layoutId || `contextualSubTabPill-${autoId}`;
  const collapseOnMobile = items.length > 3;

  return (
    <div className={`${collapseOnMobile ? 'w-full sm:w-auto' : ''} ${className}`}>
      {collapseOnMobile && (
        <div className="sm:hidden w-full">
          <Select
            size="sm"
            value={value}
            onChange={(val) => onChange(val as T)}
            options={items.map((item) => ({
              value: item.key,
              label: item.count !== undefined ? `${item.label} (${item.count})` : item.label,
            }))}
            ariaLabel={ariaLabel}
          />
        </div>
      )}

      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`${
          collapseOnMobile ? 'hidden sm:inline-flex' : 'inline-flex'
        } items-center gap-1 p-1 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04)] max-w-full overflow-x-auto no-scrollbar`}
      >
        {items.map((item) => {
          const isActive = item.key === value;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(item.key)}
              className={`relative px-3.5 h-8 rounded-full text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                isActive
                  ? 'text-[#14161A]'
                  : 'text-[#4A515B] dark:text-[#A3AAB3] hover:text-[#14161A] dark:hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={pillLayoutId}
                  transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                  className="absolute inset-0 rounded-full bg-[#D4F56B] z-0"
                />
              )}
              {item.icon && <span className="relative z-10 flex items-center">{item.icon}</span>}
              <span className="relative z-10">{item.label}</span>
              {item.count !== undefined && (
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold leading-none ${
                    isActive
                      ? 'bg-[#14161A]/12 text-[#14161A]'
                      : 'bg-[#EDEEEF] dark:bg-[#272C33] text-[#4A515B] dark:text-[#A3AAB3]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. INTERACTIVE TAP-TO-INSPECT BAR CHART (DESIGN.md §8.8)                   */
/* -------------------------------------------------------------------------- */

export interface InteractiveBarDatum {
  key: string;
  label: string;
  fullLabel?: string;
  primary: number;
  secondary: number;
  tertiary?: number;
}

interface InteractiveBarChartProps {
  title: string;
  subtitle?: string;
  data: InteractiveBarDatum[];
  primaryLabel: string;
  secondaryLabel: string;
  tertiaryLabel?: string;
  formatValue: (val: number) => string;
  rangeOptions?: Array<{ key: string; label: string }>;
  activeRange?: string;
  onRangeChange?: (key: string) => void;
  onFullReport?: () => void;
  fullReportLabel?: string;
  emptyMessage?: string;
  className?: string;
}

export const InteractiveBarChart: React.FC<InteractiveBarChartProps> = ({
  title,
  subtitle,
  data,
  primaryLabel,
  secondaryLabel,
  tertiaryLabel,
  formatValue,
  rangeOptions,
  activeRange,
  onRangeChange,
  onFullReport,
  fullReportLabel = 'Full Report',
  emptyMessage = 'No data available for this range.',
  className = '',
}) => {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const visibleData = useMemo(() => data.slice(-14), [data]);

  const maxValue = useMemo(
    () =>
      Math.max(
        1,
        ...visibleData.map((d) => Math.max(d.primary, d.secondary, d.tertiary || 0))
      ),
    [visibleData]
  );

  const inspected = useMemo(() => {
    if (visibleData.length === 0) return null;
    return visibleData.find((d) => d.key === selectedKey) || visibleData[visibleData.length - 1];
  }, [visibleData, selectedKey]);

  return (
    <div
      className={`h-full rounded-[20px] p-5 bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_1px_2px_rgba(20,22,26,0.04),0_8px_24px_rgba(20,22,26,0.05)] flex flex-col gap-4 ${className}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#14161A] dark:text-[#F2F4F5]">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-0.5">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {rangeOptions && rangeOptions.length > 0 && onRangeChange && (
            <div className="inline-flex items-center p-0.5 rounded-full bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]">
              {rangeOptions.map((opt) => {
                const isActive = opt.key === activeRange;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onRangeChange(opt.key)}
                    className={`relative px-2.5 h-7 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      isActive
                        ? 'text-[#14161A]'
                        : 'text-[#636B76] dark:text-[#8A929C] hover:text-[#14161A] dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="chartRangePill"
                        transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                        className="absolute inset-0 rounded-full bg-[#EDEEEF] dark:bg-[#D4F56B] z-0"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {onFullReport && (
            <AppleBubbleButton
              type="button"
              onClick={onFullReport}
              hoverScale={1.03}
              tapScale={0.92}
              className="h-8 px-3.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-xs font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span className="relative z-10">{fullReportLabel}</span>
              <ArrowUpRight className="relative z-10 w-3.5 h-3.5" />
            </AppleBubbleButton>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-[#4A515B] dark:text-[#A3AAB3] shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#C9C3F5]" />
          {primaryLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#92E2B3]" />
          {secondaryLabel}
        </span>
        {tertiaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F6E7A1]" />
            {tertiaryLabel}
          </span>
        )}
        <span className="text-[11px] font-medium text-[#636B76] dark:text-[#8A929C] ml-auto">
          Tap any column to inspect
        </span>
      </div>

      {/* Paired Bars */}
      {visibleData.length === 0 ? (
        <div className="flex-1 min-h-[240px] flex items-center justify-center text-xs text-[#636B76] dark:text-[#8A929C] rounded-[14px] bg-[#F8F9FA] dark:bg-[#20242A]">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative flex-1 min-h-[240px] flex items-stretch gap-1.5 sm:gap-2 pt-2 overflow-x-auto no-scrollbar">
          {/* Subtle Horizontal Plot Guides */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1 top-3 bottom-8 flex flex-col justify-between z-0"
          >
            <div className="border-t border-dashed border-[#E3E6E8]/75 dark:border-[#2A2F35]/75" />
            <div className="border-t border-dashed border-[#E3E6E8]/75 dark:border-[#2A2F35]/75" />
            <div className="border-t border-dashed border-[#E3E6E8]/75 dark:border-[#2A2F35]/75" />
            <div className="border-t border-[#E3E6E8] dark:border-[#2A2F35]" />
          </div>

          {visibleData.map((d) => {
            const isSelected = inspected?.key === d.key;
            const pPct = d.primary > 0 ? Math.max(6, Math.round((d.primary / maxValue) * 100)) : 3;
            const sPct = d.secondary > 0 ? Math.max(6, Math.round((d.secondary / maxValue) * 100)) : 3;

            return (
              <button
                key={d.key}
                type="button"
                onClick={() => setSelectedKey(d.key)}
                aria-label={`Inspect ${d.fullLabel || d.label}`}
                aria-pressed={isSelected}
                className={`relative z-10 flex-1 min-w-[44px] flex flex-col items-center justify-end gap-2 p-1.5 rounded-xl transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#F3F5F6]/90 dark:bg-[#20242A]/90'
                    : 'hover:bg-[#F8F9FA]/80 dark:hover:bg-[#1F2328]/60'
                }`}
              >
                <div className="flex-1 w-full min-h-[190px] flex items-end justify-center gap-1.5 pt-1">
                  <div
                    style={{ height: `${pPct}%` }}
                    className={`w-full max-w-[20px] rounded-t-[6px] transition-all duration-300 ${
                      d.primary > 0 ? 'bg-[#C9C3F5]' : 'bg-[#E3E6E8] dark:bg-[#2A2F35]'
                    }`}
                  />
                  <div
                    style={{ height: `${sPct}%` }}
                    className={`w-full max-w-[20px] rounded-t-[6px] transition-all duration-300 ${
                      d.secondary > 0 ? 'bg-[#92E2B3]' : 'bg-[#E3E6E8] dark:bg-[#2A2F35]'
                    }`}
                  />
                </div>
                <span
                  className={`text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'font-extrabold text-[#14161A] dark:text-[#D4F56B]'
                      : 'text-[#636B76] dark:text-[#8A929C]'
                  }`}
                >
                  {d.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Recessed Live Bottom Readout Strip */}
      {inspected && (
        <div
          data-testid="chart-readout-strip"
          className="rounded-[14px] bg-[#F8F9FA] dark:bg-[#20242A] border border-[#E3E6E8] dark:border-[#2A2F35] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#636B76] dark:text-[#8A929C]">
              Selected Period
            </div>
            <div className="font-bold tabular-nums text-[#14161A] dark:text-[#F2F4F5] mt-0.5">
              {inspected.fullLabel || inspected.label}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#636B76] dark:text-[#8A929C]">
                {primaryLabel}
              </div>
              <div className="tabular-nums font-extrabold text-[#14161A] dark:text-[#F2F4F5] mt-0.5">
                {formatValue(inspected.primary)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#636B76] dark:text-[#8A929C]">
                {secondaryLabel}
              </div>
              <div className="tabular-nums font-extrabold text-[#17807D] dark:text-[#92E2B3] mt-0.5">
                {formatValue(inspected.secondary)}
              </div>
            </div>
            {tertiaryLabel && inspected.tertiary !== undefined && (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#636B76] dark:text-[#8A929C]">
                  {tertiaryLabel}
                </div>
                <div className="tabular-nums font-extrabold text-[#4A515B] dark:text-[#F6E7A1] mt-0.5">
                  {formatValue(inspected.tertiary)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. CONFIRM DIALOG (DESIGN.md §8.6)                                         */
/* -------------------------------------------------------------------------- */

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
}) => (
  <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="sm">
    <div className="space-y-5">
      <div className="flex items-start gap-3.5">
        <div
          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
            danger
              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
              : 'bg-[#F6E7A1]/60 text-[#7A5400]'
          }`}
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-xs leading-relaxed text-[#4A515B] dark:text-[#A3AAB3] pt-0.5">
          {description}
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="h-10 px-4 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] text-xs font-bold text-[#14161A] dark:text-[#F2F4F5] hover:bg-[#F3F5F6] dark:hover:bg-[#1F2328] cursor-pointer"
        >
          {cancelLabel}
        </button>
        <AppleBubbleButton
          type="button"
          onClick={onConfirm}
          disabled={loading}
          hoverScale={1.02}
          tapScale={0.93}
          className={`h-10 px-5 rounded-full text-xs font-extrabold cursor-pointer ${
            danger
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A]'
          }`}
        >
          <span className="relative z-10">{loading ? 'Please wait...' : confirmLabel}</span>
        </AppleBubbleButton>
      </div>
    </div>
  </Modal>
);

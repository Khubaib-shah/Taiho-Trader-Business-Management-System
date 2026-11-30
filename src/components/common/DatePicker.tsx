import React from 'react';
import { Calendar, X } from 'lucide-react';
import { motion } from 'motion/react';
import { getLocalPakistanDate, shiftPakistanDate } from '../../utils/taihoMath.ts';

/* ── 1) Single Date Select (Forms / Modals) ── */
export interface DatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  label?: string;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  label,
  min,
  max,
  required,
  disabled,
  ariaLabel,
  className = '',
}) => (
  <div className={`space-y-1.5 min-w-0 ${className}`}>
    {label && (
      <label className="block text-[11px] font-bold uppercase tracking-[0.05em] text-[#4A515B] dark:text-[#A3AAB3]">
        {label}
        {required && <span className="text-rose-600 ml-0.5">*</span>}
      </label>
    )}
    <div className="relative">
      <Calendar className="w-3.5 h-3.5 text-[#636B76] dark:text-[#8A929C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="date"
        aria-label={ariaLabel || label || 'Select date'}
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 min-h-[42px] pl-9 pr-3.5 py-2 rounded-[14px] border border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F3F5F6]/70 dark:bg-[#1F2328]/80 text-xs font-mono tabular-nums font-medium text-[#14161A] dark:text-[#F2F4F5] hover:border-[#D7DBDF] dark:hover:border-[#373E47] focus:outline-none focus:ring-2 focus:ring-[#D4F56B] focus:border-[#D4F56B] disabled:opacity-50"
      />
    </div>
  </div>
);

/* ── 2) Date Filter Bar (Quick Presets + From/To Range) ── */
export type DatePreset = 'today' | '7d' | '14d' | '30d' | 'all';

export function getDatePresetRange(
  preset: DatePreset,
  now: Date = new Date()
): { from: string; to: string } {
  const today = getLocalPakistanDate(now);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case '7d':
      return { from: shiftPakistanDate(-6, now), to: today };
    case '14d':
      return { from: shiftPakistanDate(-13, now), to: today };
    case '30d':
      return { from: shiftPakistanDate(-29, now), to: today };
    case 'all':
    default:
      return { from: '', to: '' };
  }
}

export interface DateFilterBarProps {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  preset?: DatePreset;
  onPresetChange?: (preset: DatePreset) => void;
  onClear?: () => void;
  presets?: { value: DatePreset; label: string }[];
  layoutId?: string;
  className?: string;
}

export const DEFAULT_DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7D' },
  { value: '14d', label: '14D' },
  { value: '30d', label: '30D' },
];

export const ALL_TIME_DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7D' },
  { value: '14d', label: '14D' },
  { value: '30d', label: '30D' },
  { value: 'all', label: 'All' },
];

export const DateFilterBar: React.FC<DateFilterBarProps> = ({
  from,
  to,
  onChange,
  preset,
  onPresetChange,
  onClear,
  presets = DEFAULT_DATE_PRESETS,
  layoutId = 'dateFilterPresetPill',
  className = '',
}) => (
  <div className={`flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto ${className}`}>
    {onPresetChange && (
      <div className="flex sm:inline-flex items-center gap-0.5 p-1 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] w-full sm:w-auto shrink-0">
        {presets.map((opt) => {
          const active = preset === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onPresetChange(opt.value)}
              className={`relative flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold uppercase whitespace-nowrap text-center cursor-pointer transition-colors ${
                active
                  ? 'text-[#14161A]'
                  : 'text-[#636B76] dark:text-[#8A929C] hover:text-[#14161A] dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  className="absolute inset-0 rounded-full bg-[#D4F56B]"
                  transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                />
              )}
              <span className="relative z-10">{opt.label}</span>
            </button>
          );
        })}
      </div>
    )}

    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:flex sm:items-center items-center gap-1.5 sm:gap-2 w-full sm:w-auto text-xs shrink-0">
      <input
        type="date"
        aria-label="From date"
        value={from}
        max={to || undefined}
        onChange={(e) => onChange({ from: e.target.value, to })}
        className="w-full min-w-0 sm:w-[132px] h-9 px-2.5 sm:px-3 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] text-[#14161A] dark:text-[#F2F4F5] font-mono tabular-nums text-[11px] focus:outline-none focus:ring-2 focus:ring-[#D4F56B]"
      />
      <span className="text-[#636B76] dark:text-[#8A929C] text-center font-semibold text-[11px] whitespace-nowrap">
        to
      </span>
      <input
        type="date"
        aria-label="To date"
        value={to}
        min={from || undefined}
        onChange={(e) => onChange({ from, to: e.target.value })}
        className="w-full min-w-0 sm:w-[132px] h-9 px-2.5 sm:px-3 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] text-[#14161A] dark:text-[#F2F4F5] font-mono tabular-nums text-[11px] focus:outline-none focus:ring-2 focus:ring-[#D4F56B]"
      />
      {onClear && (from || to) && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear dates"
          className="col-span-3 sm:col-span-1 h-9 px-3 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] text-[11px] font-bold text-[#636B76] hover:text-[#14161A] dark:hover:text-white inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      )}
    </div>
  </div>
);

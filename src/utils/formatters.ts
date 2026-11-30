/**
 * Formatting utilities for Taiho Trader Business Management System
 */

export function formatPKR(
  val: number | string | null | undefined,
  symbol: string = 'Rs.'
): string {
  if (val === null || val === undefined || isNaN(Number(val))) return `${symbol} 0`;
  const num = Number(val);
  const absFormatted = Math.abs(num).toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-${symbol} ${absFormatted}` : `${symbol} ${absFormatted}`;
}

export const formatCurrency = formatPKR;

export function formatSignedPKR(
  val: number | string | null | undefined,
  symbol: string = 'Rs.'
): string {
  const num = Number(val ?? 0);
  if (isNaN(num) || num === 0) return `${symbol} 0`;
  const absFormatted = Math.abs(num).toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return num > 0 ? `+${symbol} ${absFormatted}` : `-${symbol} ${absFormatted}`;
}

export function formatNumber(val: number | string | null | undefined): string {
  if (val === null || val === undefined || isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-PK');
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  try {
    const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
    const d = new Date(clean + 'T00:00:00');
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function formatDateTime(isoStr: string | null | undefined): string {
  if (!isoStr) return '-';
  try {
    const d = new Date(isoStr);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoStr;
  }
}

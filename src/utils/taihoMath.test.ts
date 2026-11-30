import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDocumentTotals,
  calculateInvoiceOutstanding,
  calculateLineTotal,
  canTransitionPurchaseOrder,
  canTransitionQuotation,
  canTransitionSalesOrder,
  canTransitionService,
  computeFinancialSummary,
  deriveInvoiceStatus,
  generateSequentialDocNumber,
  roundMoney,
  sanitizeItemsForCustomerDocument,
} from './taihoMath.ts';
import { buildDemoBootstrapData } from './taihoSeedData.ts';

test('calculateLineTotal computes percentage discount accurately', () => {
  assert.equal(calculateLineTotal(2, 1_500_000, 10), 2_700_000);
  assert.equal(calculateLineTotal(3, 50_000, 0), 150_000);
  assert.equal(calculateLineTotal(-5, 1000, 0), 0);
});

test('calculateDocumentTotals computes subtotal, discount, tax, charges, and grandTotal', () => {
  const result = calculateDocumentTotals({
    items: [
      { quantity: 2, unitPrice: 1_000_000, discountPercent: 5 }, // 1,900,000
      { quantity: 1, unitPrice: 200_000, discountPercent: 0 }, // 200,000
    ],
    discountAmount: 100_000,
    taxRate: 18,
    transportCharges: 25_000,
    installationCharges: 50_000,
    serviceCharges: 10_000,
  });
  assert.equal(result.subtotal, 2_100_000);
  assert.equal(result.taxableAmount, 2_000_000);
  assert.equal(result.taxAmount, 360_000);
  assert.equal(result.grandTotal, 2_445_000);
});

test('calculateInvoiceOutstanding ignores voided payments and derives accurate invoice status', () => {
  const res = calculateInvoiceOutstanding(500_000, [
    { amount: 200_000, isVoided: false },
    { amount: 150_000, isVoided: true },
  ]);
  assert.equal(res.paidAmount, 200_000);
  assert.equal(res.remainingAmount, 300_000);
  assert.equal(deriveInvoiceStatus('ISSUED', 500_000, 200_000, '2026-12-31', '2026-11-29'), 'PARTIALLY_PAID');
  assert.equal(deriveInvoiceStatus('ISSUED', 500_000, 500_000, '2026-12-31', '2026-11-29'), 'PAID');
  assert.equal(deriveInvoiceStatus('ISSUED', 500_000, 0, '2026-10-01', '2026-11-29'), 'OVERDUE');
  assert.equal(deriveInvoiceStatus('DRAFT', 500_000, 0, '2026-10-01', '2026-11-29'), 'DRAFT');
});

test('generateSequentialDocNumber increments max sequence safely', () => {
  assert.equal(
    generateSequentialDocNumber('QT', ['QT-2026-001', 'QT-2026-009', 'QT-2025-999'], 2026),
    'QT-2026-010'
  );
  assert.equal(generateSequentialDocNumber('INV', [], 2026), 'INV-2026-001');
});

test('workflow status transitions enforce valid business progression', () => {
  assert.equal(canTransitionQuotation('DRAFT', 'SENT'), true);
  assert.equal(canTransitionQuotation('CONVERTED', 'DRAFT'), false);
  assert.equal(canTransitionSalesOrder('CONFIRMED', 'READY_FOR_DELIVERY'), true);
  assert.equal(canTransitionSalesOrder('COMPLETED', 'PENDING'), false);
  assert.equal(canTransitionPurchaseOrder('CONFIRMED', 'RECEIVED'), true);
  assert.equal(canTransitionPurchaseOrder('CANCELLED', 'SENT'), false);
  assert.equal(canTransitionService('NEW', 'ASSIGNED'), true);
  assert.equal(canTransitionService('COMPLETED', 'NEW'), false);
});

test('sanitizeItemsForCustomerDocument strips internal unitCost', () => {
  const safe = sanitizeItemsForCustomerDocument([
    {
      productId: 1,
      sku: 'TH-CNC-01',
      description: 'CNC Lathe',
      unit: 'Unit',
      quantity: 1,
      unitPrice: 4_500_000,
      unitCost: 3_100_000,
      discountPercent: 0,
      lineTotal: 4_500_000,
    },
  ]);
  assert.equal('unitCost' in safe[0], false);
  assert.equal(safe[0].unitPrice, 4_500_000);
});

test('computeFinancialSummary separates revenue vs cash and avoids double-counting POs as expenses', () => {
  const seed = buildDemoBootstrapData();
  const { summary, branchBreakdown } = computeFinancialSummary({
    data: seed,
    startDate: '2020-01-01',
    endDate: '2030-12-31',
  });
  assert.equal(branchBreakdown.length, 3);
  assert.equal(roundMoney(summary.invoicedRevenue - summary.cogs), summary.grossProfit);
  assert.equal(roundMoney(summary.grossProfit - summary.totalExpenses), summary.netProfit);
  assert.ok(summary.invoicedRevenue > 0);
  assert.ok(summary.paymentsReceived > 0);
});

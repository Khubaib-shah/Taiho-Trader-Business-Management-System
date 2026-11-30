import test from 'node:test';
import assert from 'node:assert/strict';
import { demoLocalStore } from './demoLocalStore.ts';

test('demoLocalStore activates cleanly with 3 Pakistan branches and supports quotation revision + conversion', () => {
  const { user } = demoLocalStore.activateSession({ resetToFresh: true });
  assert.equal(user.workspace, 'demo');
  assert.ok(user.roles.includes('admin'));

  const initial = demoLocalStore.getBootstrap();
  assert.equal(initial.branches.length, 3);
  const cities = initial.branches.map((b) => b.city).sort();
  assert.deepEqual(cities, ['Faisalabad', 'Karachi', 'Lahore']);

  // Create a new quotation, revise it, accept it, and convert it to a Sales Order
  const q = demoLocalStore.createQuotation({
    branchId: initial.branches[0].id,
    customerId: initial.customers[0].id,
    validUntil: '2026-12-31',
    items: [
      {
        productId: initial.products[0].id,
        sku: initial.products[0].sku,
        description: initial.products[0].name,
        unit: initial.products[0].unit,
        quantity: 1,
        unitPrice: 2_000_000,
        unitCost: 1_500_000,
        discountPercent: 0,
        lineTotal: 2_000_000,
      },
    ],
    taxRate: 18,
  });
  assert.equal(q.currentVersionNumber, 1);
  assert.equal(q.versions.length, 1);

  const revised = demoLocalStore.reviseQuotation(q.id, {
    revisionNote: 'Applied negotiated 5% discount',
    items: [
      {
        ...q.versions[0].items[0],
        discountPercent: 5,
        lineTotal: 1_900_000,
      },
    ],
    taxRate: 18,
  });
  assert.equal(revised.currentVersionNumber, 2);
  assert.equal(revised.versions.length, 2);
  assert.equal(revised.versions[0].isLocked, true);

  demoLocalStore.updateQuotationStatus(q.id, 'ACCEPTED');
  const order = demoLocalStore.convertQuotationToOrder(q.id);
  assert.equal(order.sourceQuotationId, q.id);

  // Create issued invoice & record partial payment
  const inv = demoLocalStore.createInvoice({
    branchId: order.branchId,
    customerId: order.customerId,
    salesOrderId: order.id,
    dueDate: '2026-12-31',
    items: order.items,
    taxRate: order.taxRate,
    issueImmediately: true,
  });
  assert.equal(inv.status, 'ISSUED');

  const payRes = demoLocalStore.recordPayment({
    invoiceId: inv.id,
    amount: 500_000,
    paymentMethod: 'Bank Transfer',
    transactionRef: 'IBFT-TEST-01',
  });
  assert.equal(payRes.invoice.status, 'PARTIALLY_PAID');
  assert.equal(payRes.invoice.paidAmount, 500_000);

  // Toggle optional Inventory OFF and ensure settings persist
  const updatedSettings = demoLocalStore.updateSettings({ inventoryEnabled: false });
  assert.equal(updatedSettings.inventoryEnabled, false);

  demoLocalStore.clearSession();
});

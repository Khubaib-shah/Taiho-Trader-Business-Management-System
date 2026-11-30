import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_SESSION_TTL_MS,
  demoLocalStore,
  isStorageEntryExpired,
} from './demoLocalStore.ts';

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

test('isStorageEntryExpired strictly enforces finite expiry timestamps', () => {
  const t0 = 1_700_000_000_000;
  assert.equal(isStorageEntryExpired(undefined, t0), true);
  assert.equal(isStorageEntryExpired(null, t0), true);
  assert.equal(isStorageEntryExpired(NaN, t0), true);
  assert.equal(isStorageEntryExpired(t0 + 1, t0), false);
  assert.equal(isStorageEntryExpired(t0, t0), true);
  assert.equal(isStorageEntryExpired(t0 - 1, t0), true);
});

test('1-hour session preserves created data before expiry, wipes all local data at 1 hour, and reloads fresh mock DB on next login', () => {
  assert.equal(DEMO_SESSION_TTL_MS, 60 * 60 * 1000);
  const start = Date.now();
  const session = demoLocalStore.activateSession({ resetToFresh: true, nowMs: start });
  assert.equal(session.expiresAt, start + DEMO_SESSION_TTL_MS);

  // Create a custom customer inside the active 1-hour session
  const baseCount = demoLocalStore.getBootstrap().customers.length;
  const created = demoLocalStore.createCustomer({
    name: 'Temp 1-Hour Expiry Mills',
    phone: '+92 300 0001122',
    city: 'Lahore',
  });
  assert.equal(created.name, 'Temp 1-Hour Expiry Mills');

  // 59 minutes and 59 seconds later: still active & created data still preserved
  const almostExpired = start + DEMO_SESSION_TTL_MS - 1_000;
  assert.equal(demoLocalStore.isSessionActive(almostExpired), true);
  assert.equal(demoLocalStore.getSessionRemainingMs(almostExpired), 1_000);
  assert.equal(
    demoLocalStore.getBootstrap().customers.some((c) => c.name === 'Temp 1-Hour Expiry Mills'),
    true
  );

  // Switching demo roles must preserve the original 1-hour expiry deadline (not extend it)
  const users = demoLocalStore.getBootstrap().users;
  if (users.length > 1) {
    demoLocalStore.switchDemoRole(users[1].id, almostExpired);
    assert.equal(demoLocalStore.getSessionExpiry(almostExpired), start + DEMO_SESSION_TTL_MS);
  }

  // Exactly 1 hour later: session expires and purges stored session + created data
  const expiredAt = start + DEMO_SESSION_TTL_MS;
  const check = demoLocalStore.getSessionUser(expiredAt);
  assert.equal(check.authenticated, false);
  assert.equal(check.user, null);
  assert.equal(check.expired, true);
  assert.equal(demoLocalStore.isSessionActive(expiredAt), false);
  assert.equal(demoLocalStore.getSessionRemainingMs(expiredAt), 0);

  // Re-logging in starts a brand-new 1-hour session with fresh mock seed data (no Temp customer)
  const nextLogin = demoLocalStore.activateSession({ resetToFresh: true, nowMs: expiredAt + 5_000 });
  assert.equal(nextLogin.expiresAt, expiredAt + 5_000 + DEMO_SESSION_TTL_MS);
  const reloaded = demoLocalStore.getBootstrap();
  assert.equal(reloaded.customers.length, baseCount);
  assert.equal(
    reloaded.customers.some((c) => c.name === 'Temp 1-Hour Expiry Mills'),
    false
  );

  demoLocalStore.clearSession();
});

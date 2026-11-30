import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users (supports multi-role + branch access)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  role: text('role').default('sales_manager').notNull(),
  roles: jsonb('roles').$type<string[]>().default(['sales_manager']).notNull(),
  allowedBranchIds: jsonb('allowed_branch_ids').$type<number[]>().default([]).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Branches (Faisalabad, Lahore, Karachi)
export const branches = pgTable(
  'branches',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    city: text('city').notNull(),
    address: text('address').default('').notNull(),
    phone: text('phone').default('').notNull(),
    email: text('email').default('').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsCodeIdx: uniqueIndex('branches_workspace_code_idx').on(table.workspace, table.code),
  })
);

// 3. Customers (Centralized across branches)
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  customerType: text('customer_type').default('COMPANY').notNull(),
  name: text('name').notNull(),
  contactPerson: text('contact_person').default('').notNull(),
  phone: text('phone').default('').notNull(),
  whatsapp: text('whatsapp').default('').notNull(),
  email: text('email').default('').notNull(),
  ntn: text('ntn').default('').notNull(),
  strn: text('strn').default('').notNull(),
  billingAddress: text('billing_address').default('').notNull(),
  deliveryAddress: text('delivery_address').default('').notNull(),
  city: text('city').default('').notNull(),
  category: text('category').default('General').notNull(),
  assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes').default('').notNull(),
  attachments: jsonb('attachments').$type<unknown[]>().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 4. Leads
export const leads = pgTable('leads', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id)
    .notNull(),
  title: text('title').notNull(),
  companyName: text('company_name').default('').notNull(),
  contactPerson: text('contact_person').default('').notNull(),
  phone: text('phone').default('').notNull(),
  whatsapp: text('whatsapp').default('').notNull(),
  email: text('email').default('').notNull(),
  city: text('city').default('').notNull(),
  source: text('source').default('Direct').notNull(),
  requirementDetails: text('requirement_details').default('').notNull(),
  assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
  followUpDate: date('follow_up_date').notNull(),
  status: text('status').default('NEW').notNull(),
  notes: text('notes').default('').notNull(),
  convertedCustomerId: integer('converted_customer_id').references(() => customers.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 5. Product Categories & Brands
export const productCategories = pgTable('product_categories', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  defaultSpecKeys: jsonb('default_spec_keys').$type<string[]>().default([]).notNull(),
});

export const productBrands = pgTable('product_brands', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  name: text('name').notNull(),
  manufacturer: text('manufacturer').default('').notNull(),
  country: text('country').default('').notNull(),
});

// 6. Products / Industrial Machinery Catalog
export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    modelNumber: text('model_number').default('').notNull(),
    categoryId: integer('category_id').references(() => productCategories.id, {
      onDelete: 'set null',
    }),
    categoryName: text('category_name').default('').notNull(),
    brandId: integer('brand_id').references(() => productBrands.id, { onDelete: 'set null' }),
    brandName: text('brand_name').default('').notNull(),
    manufacturer: text('manufacturer').default('').notNull(),
    description: text('description').default('').notNull(),
    specifications: jsonb('specifications')
      .$type<Array<{ key: string; value: string }>>()
      .default([])
      .notNull(),
    images: jsonb('images').$type<unknown[]>().default([]).notNull(),
    documents: jsonb('documents').$type<unknown[]>().default([]).notNull(),
    purchasePrice: numeric('purchase_price', { precision: 14, scale: 2 }).default('0.00').notNull(),
    sellingPrice: numeric('selling_price', { precision: 14, scale: 2 }).default('0.00').notNull(),
    warrantyMonths: integer('warranty_months').default(12).notNull(),
    unit: text('unit').default('Unit').notNull(),
    isService: boolean('is_service').default(false).notNull(),
    trackInventory: boolean('track_inventory').default(true).notNull(),
    lowStockLevel: integer('low_stock_level').default(2).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsSkuIdx: uniqueIndex('products_workspace_sku_idx').on(table.workspace, table.sku),
  })
);

// 7. Quotations & Version History
export const quotations = pgTable(
  'quotations',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    quotationNumber: text('quotation_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    leadId: integer('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
    quotationDate: date('quotation_date').notNull(),
    validUntil: date('valid_until').notNull(),
    status: text('status').default('DRAFT').notNull(),
    currentVersionNumber: integer('current_version_number').default(1).notNull(),
    convertedOrderId: integer('converted_order_id'),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsQuoteNumIdx: uniqueIndex('quotations_workspace_number_idx').on(
      table.workspace,
      table.quotationNumber
    ),
  })
);

export const quotationVersions = pgTable(
  'quotation_versions',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    quotationId: integer('quotation_id')
      .references(() => quotations.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    revisionNote: text('revision_note').default('').notNull(),
    revisedByUserId: integer('revised_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    revisedByName: text('revised_by_name').default('').notNull(),
    revisedAt: date('revised_at').notNull(),
    items: jsonb('items').$type<unknown[]>().default([]).notNull(),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).default('0.00').notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    taxName: text('tax_name').default('GST').notNull(),
    taxRate: numeric('tax_rate', { precision: 6, scale: 2 }).default('0.00').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    transportCharges: numeric('transport_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    installationCharges: numeric('installation_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    serviceCharges: numeric('service_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).default('0.00').notNull(),
    deliveryTimeline: text('delivery_timeline').default('').notNull(),
    paymentTerms: text('payment_terms').default('').notNull(),
    validUntil: date('valid_until').notNull(),
    termsAndConditions: text('terms_and_conditions').default('').notNull(),
    isLocked: boolean('is_locked').default(false).notNull(),
  },
  (table) => ({
    quoteVerIdx: uniqueIndex('quotation_versions_quote_ver_idx').on(
      table.quotationId,
      table.versionNumber
    ),
  })
);

// 8. Sales Orders
export const salesOrders = pgTable(
  'sales_orders',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    orderNumber: text('order_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    sourceQuotationId: integer('source_quotation_id').references(() => quotations.id, {
      onDelete: 'set null',
    }),
    sourceQuotationVersion: integer('source_quotation_version'),
    orderDate: date('order_date').notNull(),
    expectedDeliveryDate: date('expected_delivery_date').notNull(),
    deliveryLocation: text('delivery_location').default('').notNull(),
    paymentTerms: text('payment_terms').default('').notNull(),
    assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
    status: text('status').default('CONFIRMED').notNull(),
    items: jsonb('items').$type<unknown[]>().default([]).notNull(),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).default('0.00').notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    taxName: text('tax_name').default('GST').notNull(),
    taxRate: numeric('tax_rate', { precision: 6, scale: 2 }).default('0.00').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    transportCharges: numeric('transport_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    installationCharges: numeric('installation_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    serviceCharges: numeric('service_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).default('0.00').notNull(),
    notes: text('notes').default('').notNull(),
    attachments: jsonb('attachments').$type<unknown[]>().default([]).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsOrderNumIdx: uniqueIndex('sales_orders_workspace_number_idx').on(
      table.workspace,
      table.orderNumber
    ),
  })
);

// 9. Invoices
export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    invoiceNumber: text('invoice_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    salesOrderId: integer('sales_order_id').references(() => salesOrders.id, {
      onDelete: 'set null',
    }),
    invoiceDate: date('invoice_date').notNull(),
    dueDate: date('due_date').notNull(),
    status: text('status').default('ISSUED').notNull(),
    items: jsonb('items').$type<unknown[]>().default([]).notNull(),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).default('0.00').notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    taxName: text('tax_name').default('GST').notNull(),
    taxRate: numeric('tax_rate', { precision: 6, scale: 2 }).default('0.00').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    transportCharges: numeric('transport_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    installationCharges: numeric('installation_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    serviceCharges: numeric('service_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    adjustmentsTotal: numeric('adjustments_total', { precision: 14, scale: 2 }).default('0.00').notNull(),
    adjustments: jsonb('adjustments').$type<unknown[]>().default([]).notNull(),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).default('0.00').notNull(),
    paymentTerms: text('payment_terms').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsInvNumIdx: uniqueIndex('invoices_workspace_number_idx').on(
      table.workspace,
      table.invoiceNumber
    ),
  })
);

// 10. Customer Payments
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    receiptNumber: text('receipt_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id)
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    paymentDate: date('payment_date').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').default('Bank Transfer').notNull(),
    transactionRef: text('transaction_ref').default('').notNull(),
    notes: text('notes').default('').notNull(),
    isVoided: boolean('is_voided').default(false).notNull(),
    recordedByName: text('recorded_by_name').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsReceiptIdx: uniqueIndex('payments_workspace_receipt_idx').on(
      table.workspace,
      table.receiptNumber
    ),
  })
);

// 11. Suppliers & Procurement
export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  name: text('name').notNull(),
  contactPerson: text('contact_person').default('').notNull(),
  phone: text('phone').default('').notNull(),
  email: text('email').default('').notNull(),
  address: text('address').default('').notNull(),
  city: text('city').default('').notNull(),
  openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).default('0.00').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    poNumber: text('po_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    supplierId: integer('supplier_id')
      .references(() => suppliers.id)
      .notNull(),
    relatedSalesOrderId: integer('related_sales_order_id').references(() => salesOrders.id, {
      onDelete: 'set null',
    }),
    purchaseDate: date('purchase_date').notNull(),
    expectedDeliveryDate: date('expected_delivery_date').notNull(),
    paymentTerms: text('payment_terms').default('').notNull(),
    status: text('status').default('CONFIRMED').notNull(),
    items: jsonb('items').$type<unknown[]>().default([]).notNull(),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).default('0.00').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0.00').notNull(),
    freightCharges: numeric('freight_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).default('0.00').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsPoIdx: uniqueIndex('purchase_orders_workspace_number_idx').on(table.workspace, table.poNumber),
  })
);

export const goodsReceipts = pgTable(
  'goods_receipts',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    receiptNumber: text('receipt_number').notNull(),
    purchaseOrderId: integer('purchase_order_id')
      .references(() => purchaseOrders.id)
      .notNull(),
    supplierId: integer('supplier_id')
      .references(() => suppliers.id)
      .notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    receiptDate: date('receipt_date').notNull(),
    receivedByName: text('received_by_name').default('').notNull(),
    items: jsonb('items').$type<unknown[]>().default([]).notNull(),
    inventoryApplied: boolean('inventory_applied').default(false).notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsGrnIdx: uniqueIndex('goods_receipts_workspace_number_idx').on(
      table.workspace,
      table.receiptNumber
    ),
  })
);

export const supplierPayments = pgTable('supplier_payments', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id)
    .notNull(),
  purchaseOrderId: integer('purchase_order_id').references(() => purchaseOrders.id, {
    onDelete: 'set null',
  }),
  branchId: integer('branch_id')
    .references(() => branches.id)
    .notNull(),
  paymentDate: date('payment_date').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  paymentMethod: text('payment_method').default('Bank Transfer').notNull(),
  transactionRef: text('transaction_ref').default('').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 12. Optional Inventory
export const inventoryStock = pgTable(
  'inventory_stock',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    productId: integer('product_id')
      .references(() => products.id)
      .notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    quantityOnHand: integer('quantity_on_hand').default(0).notNull(),
    reservedQuantity: integer('reserved_quantity').default(0).notNull(),
    serialNumbers: jsonb('serial_numbers').$type<string[]>().default([]).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsProdBranchIdx: uniqueIndex('inventory_stock_ws_prod_branch_idx').on(
      table.workspace,
      table.productId,
      table.branchId
    ),
  })
);

export const inventoryMovements = pgTable('inventory_movements', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id)
    .notNull(),
  movementType: text('movement_type').notNull(),
  quantity: integer('quantity').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  referenceType: text('reference_type').default('').notNull(),
  referenceId: integer('reference_id'),
  serialNumbers: jsonb('serial_numbers').$type<string[]>().default([]).notNull(),
  notes: text('notes').default('').notNull(),
  createdByName: text('created_by_name').default('').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 13. Deliveries & Projects
export const deliveries = pgTable(
  'deliveries',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    challanNumber: text('challan_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    salesOrderId: integer('sales_order_id')
      .references(() => salesOrders.id)
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    dispatchDate: date('dispatch_date').notNull(),
    vehicleInfo: text('vehicle_info').default('').notNull(),
    transportDetails: text('transport_details').default('').notNull(),
    deliveryCharges: numeric('delivery_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
    deliveryAddress: text('delivery_address').default('').notNull(),
    items: jsonb('items').$type<unknown[]>().default([]).notNull(),
    customerConfirmed: boolean('customer_confirmed').default(false).notNull(),
    customerConfirmedAt: date('customer_confirmed_at'),
    installationProgress: text('installation_progress').default('PENDING').notNull(),
    status: text('status').default('DISPATCHED').notNull(),
    inventoryDeducted: boolean('inventory_deducted').default(false).notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsChallanIdx: uniqueIndex('deliveries_workspace_challan_idx').on(
      table.workspace,
      table.challanNumber
    ),
  })
);

// 14. Service Requests, Visits & Warranties
export const warranties = pgTable(
  'warranties',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    warrantyNumber: text('warranty_number').notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    salesOrderId: integer('sales_order_id').references(() => salesOrders.id, {
      onDelete: 'set null',
    }),
    serialNumber: text('serial_number').default('').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    status: text('status').default('ACTIVE').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsWarrantyIdx: uniqueIndex('warranties_workspace_number_idx').on(
      table.workspace,
      table.warrantyNumber
    ),
  })
);

export const serviceRequests = pgTable(
  'service_requests',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    ticketNumber: text('ticket_number').notNull(),
    branchId: integer('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    contactPerson: text('contact_person').default('').notNull(),
    customerLocation: text('customer_location').default('').notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    productName: text('product_name').default('').notNull(),
    serialNumber: text('serial_number').default('').notNull(),
    serviceType: text('service_type').default('MAINTENANCE').notNull(),
    requestDate: date('request_date').notNull(),
    problemDescription: text('problem_description').notNull(),
    priority: text('priority').default('MEDIUM').notNull(),
    assignedTechnicianId: integer('assigned_technician_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedTechnicianName: text('assigned_technician_name').default('Unassigned').notNull(),
    warrantyId: integer('warranty_id').references(() => warranties.id, { onDelete: 'set null' }),
    status: text('status').default('NEW').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    wsTicketIdx: uniqueIndex('service_requests_workspace_ticket_idx').on(
      table.workspace,
      table.ticketNumber
    ),
  })
);

export const serviceVisits = pgTable('service_visits', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  serviceRequestId: integer('service_request_id')
    .references(() => serviceRequests.id, { onDelete: 'cascade' })
    .notNull(),
  technicianName: text('technician_name').notNull(),
  visitDate: date('visit_date').notNull(),
  workPerformed: text('work_performed').notNull(),
  sparePartsUsed: jsonb('spare_parts_used').$type<unknown[]>().default([]).notNull(),
  labourCharges: numeric('labour_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
  transportCharges: numeric('transport_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
  serviceCharges: numeric('service_charges', { precision: 14, scale: 2 }).default('0.00').notNull(),
  isWarrantyCovered: boolean('is_warranty_covered').default(false).notNull(),
  customerRemarks: text('customer_remarks').default('').notNull(),
  nextMaintenanceDate: date('next_maintenance_date'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 15. Expenses (General + Order/Project linked)
export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  expenseDate: date('expense_date').notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id)
    .notNull(),
  paymentMethod: text('payment_method').default('Cash').notNull(),
  paidBy: text('paid_by').default('').notNull(),
  relatedSalesOrderId: integer('related_sales_order_id').references(() => salesOrders.id, {
    onDelete: 'set null',
  }),
  description: text('description').default('').notNull(),
  receiptAttachment: jsonb('receipt_attachment').$type<unknown | null>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 16. Audit Logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  workspace: text('workspace').default('real').notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  userName: text('user_name').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 17. Key-Value Settings
export const settings = pgTable(
  'settings',
  {
    id: serial('id').primaryKey(),
    workspace: text('workspace').default('real').notNull(),
    key: text('key').notNull(),
    value: text('value').notNull(),
    description: text('description'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    workspaceKeyIdx: uniqueIndex('settings_workspace_key_idx').on(table.workspace, table.key),
  })
);

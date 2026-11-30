export type WorkspaceMode = 'real' | 'demo';

export type RoleKey =
  | 'admin'
  | 'sales_manager'
  | 'accountant'
  | 'inventory_manager'
  | 'technician';

export type PermissionKey =
  | 'dashboard.view'
  | 'crm.view'
  | 'crm.manage'
  | 'products.view'
  | 'products.manage'
  | 'quotations.view'
  | 'quotations.manage'
  | 'sales_orders.view'
  | 'sales_orders.manage'
  | 'invoices.view'
  | 'invoices.manage'
  | 'payments.view'
  | 'payments.manage'
  | 'suppliers.view'
  | 'suppliers.manage'
  | 'purchases.view'
  | 'purchases.manage'
  | 'inventory.view'
  | 'inventory.manage'
  | 'deliveries.view'
  | 'deliveries.manage'
  | 'services.view'
  | 'services.manage'
  | 'expenses.view'
  | 'expenses.manage'
  | 'reports.view'
  | 'branches.manage'
  | 'users.manage'
  | 'settings.manage';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  name: string | null;
  role: RoleKey | 'demo';
  roles: RoleKey[];
  allowedBranchIds: number[]; // empty = all branches (for admins)
  isActive?: boolean;
  workspace?: WorkspaceMode;
}

export interface Branch {
  id: number;
  name: string;
  code: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  isActive: boolean;
  createdAt: string;
}

export interface AttachmentRef {
  id: string;
  name: string;
  url?: string;
  uploadedAt: string;
}

export interface Customer {
  id: number;
  customerType: 'COMPANY' | 'INDIVIDUAL';
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  ntn: string;
  strn: string;
  billingAddress: string;
  deliveryAddress: string;
  city: string;
  category: string;
  assignedUserId: number | null;
  assignedUserName?: string;
  notes: string;
  attachments: AttachmentRef[];
  createdAt: string;
  updatedAt: string;
  // Computed financials
  totalSales?: number;
  totalInvoiced?: number;
  totalPaid?: number;
  outstandingBalance?: number;
  quotationsCount?: number;
  ordersCount?: number;
}

export type LeadStatus =
  | 'NEW'
  | 'CONTACTED'
  | 'REQUIREMENT_DISCUSSED'
  | 'QUOTATION_SENT'
  | 'NEGOTIATION'
  | 'WON'
  | 'LOST';

export interface Lead {
  id: number;
  branchId: number;
  branchName?: string;
  title: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  city: string;
  source: string;
  requirementDetails: string;
  assignedUserId: number | null;
  assignedUserName?: string;
  followUpDate: string;
  status: LeadStatus;
  notes: string;
  convertedCustomerId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCategory {
  id: number;
  name: string;
  description: string;
  defaultSpecKeys: string[];
}

export interface ProductBrand {
  id: number;
  name: string;
  manufacturer: string;
  country: string;
}

export interface ProductSpec {
  key: string;
  value: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  modelNumber: string;
  categoryId: number | null;
  categoryName: string;
  brandId: number | null;
  brandName: string;
  manufacturer: string;
  description: string;
  specifications: ProductSpec[];
  images: AttachmentRef[];
  documents: AttachmentRef[];
  purchasePrice: number;
  sellingPrice: number;
  warrantyMonths: number;
  unit: string;
  isService: boolean;
  trackInventory: boolean;
  lowStockLevel: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentLineItem {
  id?: string;
  productId: number | null;
  sku?: string;
  description: string;
  specificationsSummary?: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number; // internal only, NEVER exposed in customer-facing PDFs
  discountPercent: number;
  lineTotal: number;
}

export type QuotationStatus =
  | 'DRAFT'
  | 'SENT'
  | 'UNDER_NEGOTIATION'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CONVERTED';

export interface QuotationVersion {
  id: number;
  quotationId: number;
  versionNumber: number;
  revisionNote: string;
  revisedByUserId: number | null;
  revisedByName: string;
  revisedAt: string;
  items: DocumentLineItem[];
  subtotal: number;
  discountAmount: number;
  taxName: string;
  taxRate: number;
  taxAmount: number;
  transportCharges: number;
  installationCharges: number;
  serviceCharges: number;
  grandTotal: number;
  deliveryTimeline: string;
  paymentTerms: string;
  validUntil: string;
  termsAndConditions: string;
  isLocked: boolean;
}

export interface Quotation {
  id: number;
  quotationNumber: string;
  branchId: number;
  branchName?: string;
  customerId: number;
  customerName?: string;
  leadId: number | null;
  assignedUserId: number | null;
  assignedUserName?: string;
  quotationDate: string;
  validUntil: string;
  status: QuotationStatus;
  currentVersionNumber: number;
  convertedOrderId: number | null;
  notes: string;
  versions: QuotationVersion[];
  createdAt: string;
  updatedAt: string;
}

export type SalesOrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCUREMENT_REQUIRED'
  | 'IN_PROGRESS'
  | 'READY_FOR_DELIVERY'
  | 'PARTIALLY_DELIVERED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface SalesOrder {
  id: number;
  orderNumber: string;
  branchId: number;
  branchName?: string;
  customerId: number;
  customerName?: string;
  sourceQuotationId: number | null;
  sourceQuotationNumber?: string;
  sourceQuotationVersion?: number | null;
  orderDate: string;
  expectedDeliveryDate: string;
  deliveryLocation: string;
  paymentTerms: string;
  assignedUserId: number | null;
  assignedUserName?: string;
  status: SalesOrderStatus;
  items: DocumentLineItem[];
  subtotal: number;
  discountAmount: number;
  taxName: string;
  taxRate: number;
  taxAmount: number;
  transportCharges: number;
  installationCharges: number;
  serviceCharges: number;
  grandTotal: number;
  notes: string;
  attachments: AttachmentRef[];
  createdAt: string;
  updatedAt: string;
}

export type InvoiceStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED';

export interface InvoiceAdjustment {
  id: string;
  date: string;
  type: 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'CORRECTION';
  amount: number; // negative reduces total, positive increases
  reason: string;
  createdBy: string;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  branchId: number;
  branchName?: string;
  customerId: number;
  customerName?: string;
  salesOrderId: number | null;
  salesOrderNumber?: string;
  invoiceDate: string;
  dueDate: string;
  status: InvoiceStatus;
  items: DocumentLineItem[];
  subtotal: number;
  discountAmount: number;
  taxName: string;
  taxRate: number;
  taxAmount: number;
  transportCharges: number;
  installationCharges: number;
  serviceCharges: number;
  adjustmentsTotal: number;
  adjustments: InvoiceAdjustment[];
  grandTotal: number;
  paidAmount: number; // Always computed from valid payments
  remainingAmount: number; // Always grandTotal - paidAmount
  paymentTerms: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: number;
  receiptNumber: string;
  branchId: number;
  branchName?: string;
  invoiceId: number;
  invoiceNumber?: string;
  customerId: number;
  customerName?: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  transactionRef: string;
  notes: string;
  isVoided: boolean;
  recordedByName: string;
  createdAt: string;
}

export interface Supplier {
  id: number;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  openingBalance: number;
  notes: string;
  totalPurchases?: number;
  totalPaid?: number;
  outstandingBalance?: number;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseOrderStatus =
  | 'DRAFT'
  | 'SENT'
  | 'CONFIRMED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED';

export interface PurchaseOrderItem {
  id?: string;
  productId: number | null;
  sku?: string;
  description: string;
  unit: string;
  quantity: number;
  receivedQuantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: number;
  poNumber: string;
  branchId: number;
  branchName?: string;
  supplierId: number;
  supplierName?: string;
  relatedSalesOrderId: number | null;
  relatedSalesOrderNumber?: string;
  purchaseDate: string;
  expectedDeliveryDate: string;
  paymentTerms: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  subtotal: number;
  taxAmount: number;
  freightCharges: number;
  grandTotal: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoodsReceiptItem {
  productId: number | null;
  description: string;
  orderedQuantity: number;
  receivedQuantity: number;
  unitCost: number;
  serialNumbers: string[];
}

export interface GoodsReceipt {
  id: number;
  receiptNumber: string;
  purchaseOrderId: number;
  poNumber?: string;
  supplierId: number;
  supplierName?: string;
  branchId: number;
  branchName?: string;
  receiptDate: string;
  receivedByName: string;
  items: GoodsReceiptItem[];
  inventoryApplied: boolean;
  notes: string;
  createdAt: string;
}

export interface SupplierPayment {
  id: number;
  supplierId: number;
  supplierName?: string;
  purchaseOrderId: number | null;
  poNumber?: string;
  branchId: number;
  branchName?: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  transactionRef: string;
  notes: string;
  createdAt: string;
}

export interface InventoryRecord {
  id: number;
  productId: number;
  productName?: string;
  productSku?: string;
  branchId: number;
  branchName?: string;
  quantityOnHand: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockLevel: number;
  serialNumbers: string[];
  updatedAt: string;
}

export type InventoryMovementType =
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'ADJUSTMENT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'RESERVATION'
  | 'RELEASE_RESERVATION';

export interface InventoryMovement {
  id: number;
  productId: number;
  productName?: string;
  branchId: number;
  branchName?: string;
  movementType: InventoryMovementType;
  quantity: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: number | null;
  serialNumbers: string[];
  notes: string;
  createdByName: string;
  createdAt: string;
}

export interface DeliveryItem {
  productId: number | null;
  description: string;
  orderedQuantity: number;
  deliveredQuantity: number;
  serialNumbers: string[];
}

export type DeliveryStatus =
  | 'SCHEDULED'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'INSTALLATION_IN_PROGRESS'
  | 'COMPLETED';

export interface Delivery {
  id: number;
  challanNumber: string;
  branchId: number;
  branchName?: string;
  salesOrderId: number;
  salesOrderNumber?: string;
  customerId: number;
  customerName?: string;
  dispatchDate: string;
  vehicleInfo: string;
  transportDetails: string;
  deliveryCharges: number;
  deliveryAddress: string;
  items: DeliveryItem[];
  customerConfirmed: boolean;
  customerConfirmedAt: string | null;
  installationProgress: 'NOT_REQUIRED' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  status: DeliveryStatus;
  inventoryDeducted: boolean;
  notes: string;
  createdAt: string;
}

export type ServiceType =
  | 'INSTALLATION'
  | 'MAINTENANCE'
  | 'REPAIR'
  | 'INSPECTION'
  | 'TROUBLESHOOTING';

export type ServiceStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export interface ServiceVisit {
  id: number;
  serviceRequestId: number;
  technicianName: string;
  visitDate: string;
  workPerformed: string;
  sparePartsUsed: Array<{ name: string; quantity: number; cost: number }>;
  labourCharges: number;
  transportCharges: number;
  serviceCharges: number;
  isWarrantyCovered: boolean;
  customerRemarks: string;
  nextMaintenanceDate: string;
  createdAt: string;
}

export interface ServiceRequest {
  id: number;
  ticketNumber: string;
  branchId: number;
  branchName?: string;
  customerId: number;
  customerName?: string;
  contactPerson: string;
  customerLocation: string;
  productId: number | null;
  productName: string;
  serialNumber: string;
  serviceType: ServiceType;
  requestDate: string;
  problemDescription: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assignedTechnicianId: number | null;
  assignedTechnicianName: string;
  warrantyId: number | null;
  status: ServiceStatus;
  visits: ServiceVisit[];
  createdAt: string;
  updatedAt: string;
}

export interface Warranty {
  id: number;
  warrantyNumber: string;
  customerId: number;
  customerName?: string;
  productId: number | null;
  productName: string;
  salesOrderId: number | null;
  salesOrderNumber?: string;
  serialNumber: string;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'EXPIRED' | 'VOID';
  notes: string;
  createdAt: string;
}

export interface Expense {
  id: number;
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
  branchId: number;
  branchName?: string;
  paymentMethod: string;
  paidBy: string;
  relatedSalesOrderId: number | null;
  relatedSalesOrderNumber?: string;
  description: string;
  receiptAttachment: AttachmentRef | null;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  userId: number | null;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AppSettings {
  // Company
  companyName: string;
  companyLogoUrl: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  companyNtn: string;
  companyStrn: string;
  companyDocumentInfo: string;
  // Documents
  quotationPrefix: string;
  invoicePrefix: string;
  salesOrderPrefix: string;
  purchaseOrderPrefix: string;
  deliveryChallanPrefix: string;
  paymentReceiptPrefix: string;
  serviceRequestPrefix: string;
  defaultTermsAndConditions: string;
  documentFooter: string;
  // Tax
  defaultTaxName: string;
  defaultTaxRate: number;
  taxEnabledByDefault: boolean;
  // Financial
  currencyCode: string;
  currencySymbol: string;
  paymentMethods: string[];
  expenseCategories: string[];
  // Inventory
  inventoryEnabled: boolean;
  allowNegativeStock: boolean;
  defaultLowStockThreshold: number;
  // Product settings
  productUnits: string[];
  specAttributeTemplates: string[];
}

export interface BootstrapData {
  branches: Branch[];
  users: AuthUser[];
  customers: Customer[];
  leads: Lead[];
  categories: ProductCategory[];
  brands: ProductBrand[];
  products: Product[];
  quotations: Quotation[];
  salesOrders: SalesOrder[];
  invoices: Invoice[];
  payments: Payment[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  supplierPayments: SupplierPayment[];
  inventory: InventoryRecord[];
  inventoryMovements: InventoryMovement[];
  deliveries: Delivery[];
  serviceRequests: ServiceRequest[];
  warranties: Warranty[];
  expenses: Expense[];
  auditLogs: AuditLog[];
  settings: AppSettings;
}

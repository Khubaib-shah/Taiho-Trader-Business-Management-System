import { createPool } from './index.js';
import { DEFAULT_SETTINGS, createDefaultBranches } from '../utils/taihoSeedData.js';

declare global {
  var _taihoSchemaReadyPromise: Promise<void> | undefined;
}

const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS "users" (
  "id" serial PRIMARY KEY NOT NULL,
  "uid" text NOT NULL UNIQUE,
  "email" text NOT NULL UNIQUE,
  "password_hash" text,
  "name" text NOT NULL DEFAULT 'User',
  "role" text DEFAULT 'sales_manager' NOT NULL,
  "roles" jsonb DEFAULT '["sales_manager"]'::jsonb NOT NULL,
  "allowed_branch_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "roles" jsonb DEFAULT '["admin"]'::jsonb NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "allowed_branch_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL;

CREATE TABLE IF NOT EXISTS "branches" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "name" text NOT NULL,
  "code" text NOT NULL,
  "city" text NOT NULL,
  "address" text DEFAULT '' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "branches_workspace_code_idx" ON "branches" ("workspace", "code");

CREATE TABLE IF NOT EXISTS "customers" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "customer_type" text DEFAULT 'COMPANY' NOT NULL,
  "name" text NOT NULL,
  "contact_person" text DEFAULT '' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "whatsapp" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "ntn" text DEFAULT '' NOT NULL,
  "strn" text DEFAULT '' NOT NULL,
  "billing_address" text DEFAULT '' NOT NULL,
  "delivery_address" text DEFAULT '' NOT NULL,
  "city" text DEFAULT '' NOT NULL,
  "category" text DEFAULT 'General' NOT NULL,
  "assigned_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "notes" text DEFAULT '' NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "leads" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "title" text NOT NULL,
  "company_name" text DEFAULT '' NOT NULL,
  "contact_person" text DEFAULT '' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "whatsapp" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "city" text DEFAULT '' NOT NULL,
  "source" text DEFAULT 'Direct' NOT NULL,
  "requirement_details" text DEFAULT '' NOT NULL,
  "assigned_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "follow_up_date" date NOT NULL,
  "status" text DEFAULT 'NEW' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "converted_customer_id" integer REFERENCES "customers"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "product_categories" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "default_spec_keys" jsonb DEFAULT '[]'::jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS "product_brands" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "name" text NOT NULL,
  "manufacturer" text DEFAULT '' NOT NULL,
  "country" text DEFAULT '' NOT NULL
);

CREATE TABLE IF NOT EXISTS "products" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "sku" text NOT NULL,
  "name" text NOT NULL,
  "model_number" text DEFAULT '' NOT NULL,
  "category_id" integer REFERENCES "product_categories"("id") ON DELETE SET NULL,
  "category_name" text DEFAULT '' NOT NULL,
  "brand_id" integer REFERENCES "product_brands"("id") ON DELETE SET NULL,
  "brand_name" text DEFAULT '' NOT NULL,
  "manufacturer" text DEFAULT '' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "specifications" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "images" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "purchase_price" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "selling_price" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "warranty_months" integer DEFAULT 12 NOT NULL,
  "unit" text DEFAULT 'Unit' NOT NULL,
  "is_service" boolean DEFAULT false NOT NULL,
  "track_inventory" boolean DEFAULT true NOT NULL,
  "low_stock_level" integer DEFAULT 2 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "products_workspace_sku_idx" ON "products" ("workspace", "sku");

CREATE TABLE IF NOT EXISTS "quotations" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "quotation_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "lead_id" integer REFERENCES "leads"("id") ON DELETE SET NULL,
  "assigned_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "quotation_date" date NOT NULL,
  "valid_until" date NOT NULL,
  "status" text DEFAULT 'DRAFT' NOT NULL,
  "current_version_number" integer DEFAULT 1 NOT NULL,
  "converted_order_id" integer,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "quotations_workspace_number_idx" ON "quotations" ("workspace", "quotation_number");

CREATE TABLE IF NOT EXISTS "quotation_versions" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "quotation_id" integer NOT NULL REFERENCES "quotations"("id") ON DELETE CASCADE,
  "version_number" integer NOT NULL,
  "revision_note" text DEFAULT '' NOT NULL,
  "revised_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "revised_by_name" text DEFAULT '' NOT NULL,
  "revised_at" date NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "subtotal" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "discount_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "tax_name" text DEFAULT 'GST' NOT NULL,
  "tax_rate" numeric(6, 2) DEFAULT '0.00' NOT NULL,
  "tax_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "transport_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "installation_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "service_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "grand_total" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "delivery_timeline" text DEFAULT '' NOT NULL,
  "payment_terms" text DEFAULT '' NOT NULL,
  "valid_until" date NOT NULL,
  "terms_and_conditions" text DEFAULT '' NOT NULL,
  "is_locked" boolean DEFAULT false NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "quotation_versions_quote_ver_idx" ON "quotation_versions" ("quotation_id", "version_number");

CREATE TABLE IF NOT EXISTS "sales_orders" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "order_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "source_quotation_id" integer REFERENCES "quotations"("id") ON DELETE SET NULL,
  "source_quotation_version" integer,
  "order_date" date NOT NULL,
  "expected_delivery_date" date NOT NULL,
  "delivery_location" text DEFAULT '' NOT NULL,
  "payment_terms" text DEFAULT '' NOT NULL,
  "assigned_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'CONFIRMED' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "subtotal" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "discount_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "tax_name" text DEFAULT 'GST' NOT NULL,
  "tax_rate" numeric(6, 2) DEFAULT '0.00' NOT NULL,
  "tax_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "transport_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "installation_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "service_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "grand_total" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "sales_orders_workspace_number_idx" ON "sales_orders" ("workspace", "order_number");

CREATE TABLE IF NOT EXISTS "invoices" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "invoice_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "sales_order_id" integer REFERENCES "sales_orders"("id") ON DELETE SET NULL,
  "invoice_date" date NOT NULL,
  "due_date" date NOT NULL,
  "status" text DEFAULT 'ISSUED' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "subtotal" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "discount_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "tax_name" text DEFAULT 'GST' NOT NULL,
  "tax_rate" numeric(6, 2) DEFAULT '0.00' NOT NULL,
  "tax_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "transport_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "installation_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "service_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "adjustments_total" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "adjustments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "grand_total" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "payment_terms" text DEFAULT '' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_workspace_number_idx" ON "invoices" ("workspace", "invoice_number");

CREATE TABLE IF NOT EXISTS "payments" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "receipt_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "invoice_id" integer NOT NULL REFERENCES "invoices"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "payment_date" date NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  "payment_method" text DEFAULT 'Bank Transfer' NOT NULL,
  "transaction_ref" text DEFAULT '' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "is_voided" boolean DEFAULT false NOT NULL,
  "recorded_by_name" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "payments_workspace_receipt_idx" ON "payments" ("workspace", "receipt_number");

CREATE TABLE IF NOT EXISTS "suppliers" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "name" text NOT NULL,
  "contact_person" text DEFAULT '' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "address" text DEFAULT '' NOT NULL,
  "city" text DEFAULT '' NOT NULL,
  "opening_balance" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "contact_person" text DEFAULT '' NOT NULL;
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "email" text DEFAULT '' NOT NULL;
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "city" text DEFAULT '' NOT NULL;

CREATE TABLE IF NOT EXISTS "purchase_orders" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "po_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "supplier_id" integer NOT NULL REFERENCES "suppliers"("id"),
  "related_sales_order_id" integer REFERENCES "sales_orders"("id") ON DELETE SET NULL,
  "purchase_date" date NOT NULL,
  "expected_delivery_date" date NOT NULL,
  "payment_terms" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'CONFIRMED' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "subtotal" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "tax_amount" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "freight_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "grand_total" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_orders_workspace_number_idx" ON "purchase_orders" ("workspace", "po_number");

CREATE TABLE IF NOT EXISTS "goods_receipts" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "receipt_number" text NOT NULL,
  "purchase_order_id" integer NOT NULL REFERENCES "purchase_orders"("id"),
  "supplier_id" integer NOT NULL REFERENCES "suppliers"("id"),
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "receipt_date" date NOT NULL,
  "received_by_name" text DEFAULT '' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "inventory_applied" boolean DEFAULT false NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "goods_receipts_workspace_number_idx" ON "goods_receipts" ("workspace", "receipt_number");

CREATE TABLE IF NOT EXISTS "supplier_payments" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "supplier_id" integer NOT NULL REFERENCES "suppliers"("id"),
  "purchase_order_id" integer REFERENCES "purchase_orders"("id") ON DELETE SET NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "payment_date" date NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  "payment_method" text DEFAULT 'Bank Transfer' NOT NULL,
  "transaction_ref" text DEFAULT '' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "inventory_stock" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "product_id" integer NOT NULL REFERENCES "products"("id"),
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "quantity_on_hand" integer DEFAULT 0 NOT NULL,
  "reserved_quantity" integer DEFAULT 0 NOT NULL,
  "serial_numbers" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_stock_ws_prod_branch_idx" ON "inventory_stock" ("workspace", "product_id", "branch_id");

CREATE TABLE IF NOT EXISTS "inventory_movements" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "product_id" integer NOT NULL REFERENCES "products"("id"),
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "movement_type" text NOT NULL,
  "quantity" integer NOT NULL,
  "balance_after" integer NOT NULL,
  "reference_type" text DEFAULT '' NOT NULL,
  "reference_id" integer,
  "serial_numbers" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_by_name" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "deliveries" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "challan_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "sales_order_id" integer NOT NULL REFERENCES "sales_orders"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "dispatch_date" date NOT NULL,
  "vehicle_info" text DEFAULT '' NOT NULL,
  "transport_details" text DEFAULT '' NOT NULL,
  "delivery_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "delivery_address" text DEFAULT '' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "customer_confirmed" boolean DEFAULT false NOT NULL,
  "customer_confirmed_at" date,
  "installation_progress" text DEFAULT 'PENDING' NOT NULL,
  "status" text DEFAULT 'DISPATCHED' NOT NULL,
  "inventory_deducted" boolean DEFAULT false NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "deliveries_workspace_challan_idx" ON "deliveries" ("workspace", "challan_number");

CREATE TABLE IF NOT EXISTS "warranties" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "warranty_number" text NOT NULL,
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "product_id" integer REFERENCES "products"("id") ON DELETE SET NULL,
  "product_name" text NOT NULL,
  "sales_order_id" integer REFERENCES "sales_orders"("id") ON DELETE SET NULL,
  "serial_number" text DEFAULT '' NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "status" text DEFAULT 'ACTIVE' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "warranties_workspace_number_idx" ON "warranties" ("workspace", "warranty_number");

CREATE TABLE IF NOT EXISTS "service_requests" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "ticket_number" text NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "contact_person" text DEFAULT '' NOT NULL,
  "customer_location" text DEFAULT '' NOT NULL,
  "product_id" integer REFERENCES "products"("id") ON DELETE SET NULL,
  "product_name" text DEFAULT '' NOT NULL,
  "serial_number" text DEFAULT '' NOT NULL,
  "service_type" text DEFAULT 'MAINTENANCE' NOT NULL,
  "request_date" date NOT NULL,
  "problem_description" text NOT NULL,
  "priority" text DEFAULT 'MEDIUM' NOT NULL,
  "assigned_technician_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "assigned_technician_name" text DEFAULT 'Unassigned' NOT NULL,
  "warranty_id" integer REFERENCES "warranties"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'NEW' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "service_requests_workspace_ticket_idx" ON "service_requests" ("workspace", "ticket_number");

CREATE TABLE IF NOT EXISTS "service_visits" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "service_request_id" integer NOT NULL REFERENCES "service_requests"("id") ON DELETE CASCADE,
  "technician_name" text NOT NULL,
  "visit_date" date NOT NULL,
  "work_performed" text NOT NULL,
  "spare_parts_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "labour_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "transport_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "service_charges" numeric(14, 2) DEFAULT '0.00' NOT NULL,
  "is_warranty_covered" boolean DEFAULT false NOT NULL,
  "customer_remarks" text DEFAULT '' NOT NULL,
  "next_maintenance_date" date,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "expenses" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "title" text NOT NULL,
  "category" text NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  "expense_date" date NOT NULL,
  "branch_id" integer NOT NULL REFERENCES "branches"("id"),
  "payment_method" text DEFAULT 'Cash' NOT NULL,
  "paid_by" text DEFAULT '' NOT NULL,
  "related_sales_order_id" integer REFERENCES "sales_orders"("id") ON DELETE SET NULL,
  "description" text DEFAULT '' NOT NULL,
  "receipt_attachment" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "user_name" text NOT NULL,
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text NOT NULL,
  "summary" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "settings" (
  "id" serial PRIMARY KEY NOT NULL,
  "workspace" text DEFAULT 'real' NOT NULL,
  "key" text NOT NULL,
  "value" text NOT NULL,
  "description" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "settings_workspace_key_idx" ON "settings" ("workspace", "key");
`;

async function seedBranchesAndSettings(pool: ReturnType<typeof createPool>) {
  const defaultBranches = createDefaultBranches();
  for (const br of defaultBranches) {
    await pool.query(
      `INSERT INTO "branches" ("workspace", "name", "code", "city", "address", "phone", "email", "is_active")
       VALUES ('real', $1, $2, $3, $4, $5, $6, true)
       ON CONFLICT ("workspace", "code") DO NOTHING`,
      [br.name, br.code, br.city, br.address, br.phone, br.email]
    );
  }

  await pool.query(
    `INSERT INTO "settings" ("workspace", "key", "value", "description")
     VALUES ('real', 'app_settings_json', $1, 'Taiho Trader system settings')
     ON CONFLICT ("workspace", "key") DO NOTHING`,
    [JSON.stringify(DEFAULT_SETTINGS)]
  );
}

export function ensureSchema(): Promise<void> {
  if (!global._taihoSchemaReadyPromise) {
    global._taihoSchemaReadyPromise = (async () => {
      const pool = createPool();
      try {
        await pool.query(SCHEMA_DDL);
        await seedBranchesAndSettings(pool);
      } catch (err) {
        global._taihoSchemaReadyPromise = undefined;
        throw err;
      }
    })();
  }
  return global._taihoSchemaReadyPromise;
}

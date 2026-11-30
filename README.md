<div align="center">
  <img src="public/assets/aistudio/taiho-logo-120x120_f074dc3c.jpg" alt="Taiho Trader Logo" width="84" height="84" />
  <h1>Taiho Trader — Business Management System</h1>
  <p>
    <strong>Multi-branch industrial machinery trading, CRM, versioned quotations, sales orders, locked invoicing, supplier procurement, delivery &amp; field service management, and real-time Profit &amp; Loss analytics.</strong>
  </p>
</div>

---

## Overview

**Taiho Trader BMS** is a modern, mobile-first Progressive Web App (PWA) designed for industrial machinery trading operations across multiple branches (**Faisalabad**, **Lahore**, and **Karachi**). It unifies customer lead pipelines, versioned quotations (`v1`, `v2`, `v3`), confirmed sales orders, tax-compliant locked invoices, supplier purchase orders, optional warehouse inventory, delivery challans, technician field visits, warranty tracking, and strict accrual-vs-cash financial reporting.

### Key Capabilities

- **Executive Overview & Multi-Branch Desk:** Real-time Invoiced Revenue, Cash Collected, Outstanding Receivables, COGS-backed Gross & Net Profit, tap-to-inspect paired bar charts, and branch-level performance breakdown.
- **CRM & Lead Pipeline:** Customer directory with balances, NTN/STRN tax details, branch assignment, and lead conversion directly into quotations.
- **Sales Pipeline & Billing:** Versioned quotations with revision history, one-click conversion to Sales Orders, locked Invoices with tax/charges, partial payment receipts, and clean A4 printable PDF documents.
- **Machinery Catalog & Pricing:** Equipment models, SKU specs, cost vs. selling price margins, and multi-branch inventory visibility.
- **Supplier Procurement:** Purchase orders, supplier ledgers, goods receipt notes (GRN), and vendor payments without double-counting expenses.
- **Deliveries, Service & Warranties:** Dispatch challans, installation sign-offs, technician field visit logs, warranty registration, and maintenance scheduling.
- **Finance, Expenses & Excel Reports:** Operating and project expenses, P&L statements, and 12 Excel-ready (`.xlsx`) management reports.
- **Role-Based Access Control (RBAC) & Audit Trail:** Granular permissions for Owner/Admin, Sales Manager, Accountant, Inventory Manager, and Technician roles, plus full audit logs and an offline-ready interactive Demo Workspace.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Motion (`motion/react`), `@number-flow/react`, Lucide Icons, Zustand
- **Backend & API:** Express + Vite (`server.ts` / `src/server/api.ts`), PostgreSQL with Drizzle ORM (`src/db/`)
- **PWA & Exports:** `vite-plugin-pwa`, `xlsx` Excel reporting, A4 print/PDF templates (`src/utils/documentPdf.ts`)

---

## Getting Started

```bash
# Install dependencies
npm install

# Run development server (port 3000)
npm run dev

# Type-check & build for production
npm run lint
npm run build

# Start production server
npm start
```

### Interactive Demo Access

Click **View Demo** on the Sign In screen (or use `demo@taihotrader.com` / `demo1234`) to explore a pre-seeded 3-branch Taiho Trader dataset locally without external database setup.

---

## Project Structure

```text
├── index.html                  # App metadata, OpenGraph tags, fonts & icons
├── metadata.json               # Application manifest metadata
├── server.ts                   # Express production entry point
├── vite.config.ts              # Vite + Tailwind v4 + PWA configuration
├── public/                     # Taiho Trader SVG & PNG brand icons
└── src/
    ├── components/             # Floating Island Shell, DatePicker, Select, Modal, DataTable, DesignSystem
    ├── pages/                  # Login, Dashboard, CRM, Sales, Products, Procurement, Operations, Finance, Settings
    ├── server/                 # REST API routes & auth handlers
    ├── db/                     # Drizzle ORM schema & PostgreSQL client
    ├── store/                  # Zustand state & local demo store
    └── utils/                  # Pure financial math engine, RBAC, formatters & PDF builders
```

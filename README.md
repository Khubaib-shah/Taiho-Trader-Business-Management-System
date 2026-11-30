<div align="center">
  <img src="public/assets/aistudio/taiho-logo-120x120_f074dc3c.jpg" alt="Taiho Trader Logo" width="88" height="88" />
  <h1>Taiho Trader — Business Management System</h1>
  <p>
    <strong>Multi-branch industrial machinery trading, CRM, versioned quotations, sales orders, locked invoicing, supplier procurement, delivery &amp; field service tracking, and real-time Profit &amp; Loss analytics.</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-17807D?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-Strict-14161A?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-17807D?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-14161A?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL + Drizzle" />
    <img src="https://img.shields.io/badge/Vercel-Deployment_Ready-D4F56B?style=flat-square&logo=vercel&logoColor=14161A" alt="Vercel Ready" />
    <img src="https://img.shields.io/badge/PWA-Installable-17807D?style=flat-square" alt="PWA Ready" />
  </p>
</div>

---

## Overview

**Taiho Trader BMS** is a full-stack, mobile-first Progressive Web App (PWA) engineered for industrial machinery trading, spare parts supply, installation, and after-sales maintenance across **Faisalabad**, **Lahore**, and **Karachi**.

It combines an **instant 1-hour client-side Demo Workspace** (persisted in `localStorage` with automatic reset) with a **production-ready Express + PostgreSQL (Drizzle ORM) backend** that deploys seamlessly to **Vercel** or any Node.js cloud host.

---

## Core Modules & Capabilities

| Module | Capabilities |
| :--- | :--- |
| **Executive Overview** | Multi-branch KPI cards (Invoiced Revenue, Outstanding Receivables, Net/Gross Profit, Pending Orders), tap-to-inspect paired Revenue vs. Cash bar chart, branch performance desk, and low-stock alerts. |
| **CRM & Lead Pipeline** | Customer profiles with NTN/STRN tax credentials, billing/delivery addresses, live outstanding balances, lead status tracking (`NEW` → `QUALIFIED` → `CONVERTED`), and one-click lead-to-quotation flow. |
| **Sales Pipeline & Billing** | Versioned Quotations (`v1`, `v2`, `v3`) with full revision history, one-click conversion to Sales Orders, locked tax-compliant Invoices (GST/manual tax & delivery charges), partial payment receipts, and branded A4 print/PDF exports. |
| **Machinery Catalog & Inventory** | Industrial equipment & spare parts catalog (Screw Air Compressors, Refrigerated Air Dryers, Color Sorters, Air Filters) with SKU specs, cost vs. selling margin tracking, and optional multi-branch warehouse stock control. |
| **Supplier Procurement** | Vendor directory, Purchase Orders (PO), Goods Receipt Notes (GRN), supplier ledgers, and vendor payment recording without double-counting operating expenses. |
| **Deliveries, Service & Warranties** | Dispatch delivery challans, installation sign-offs, warranty registrations, technician field visit logs, and maintenance ticket queues. |
| **Finance, Expenses & Reports** | Strict Accrual Revenue vs. Cash Received separation, COGS-backed Gross & Net Profit calculation, operating/project expenses, and **12 Excel-ready (`.xlsx`)** management reports. |
| **RBAC, Multi-Branch & Audit Trail** | Granular Role-Based Access Control across 5 roles, per-user branch scoping, configurable company/tax settings, Light & Dark theme support, and immutable activity audit logs. |

---

## Two Operating Modes: Demo Mode vs. Production Backend

### 1. Interactive Demo Mode (1-Hour `localStorage` Session)
Click **View Demo** on the Sign In screen (or sign in with `demo@taihotrader.com` / `demo1234`) to launch a complete 3-branch Taiho Trader sandbox with **zero database setup required**:
- **Local Persistence (1 Hour):** Every action performed in Demo Mode (creating customers, quotations, invoices, payments, expenses, deliveries, service tickets, or switching roles) is saved in browser `localStorage` and survives page reloads within the active 1-hour session window.
- **Automatic 1-Hour Expiry & Reset:** Exactly **1 hour (`60 min`)** after starting a demo session, the session automatically expires, all temporary local demo data is wiped cleanly from `localStorage`, and signing back in reloads the fresh initial mock seed dataset.

### 2. Full-Stack Production Mode (PostgreSQL + Express API)
When `DATABASE_URL` (e.g. **Neon**, **Supabase**, or **Cloud SQL**) is configured:
- All CRUD operations run against PostgreSQL through the Express REST API (`/api/*`) using Drizzle ORM with automatic schema bootstrapping (`src/db/ensureSchema.ts`).
- Authentication uses salted `scrypt` password hashing and signed HTTP-only session cookies (`AUTH_SECRET`).
- First-time deployments prompt the owner to claim the initial Admin account securely.

---

## Role-Based Access Control (RBAC)

| Role | Access Scope |
| :--- | :--- |
| **Owner / Admin** | Full access across all 3 branches, financials, P&L exports, user/role management, and system settings. |
| **Sales Manager** | CRM, leads, versioned quotations, sales orders, customer billing, and branch sales visibility. |
| **Accountant** | Invoices, customer payments, supplier payables, expenses, and all 12 Excel financial/management reports. |
| **Inventory Manager** | Machinery catalog, stock movements, low-stock alerts, supplier purchase orders, and goods receipts. |
| **Technician** | Deliveries, installation sign-offs, warranty records, and field service visit tracking. |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion (`motion/react`), `@number-flow/react`, Lucide Icons, Zustand
- **Backend & Serverless API:** Express (`server.ts` for Node hosts & `api/index.ts` for Vercel Serverless Functions)
- **Database & ORM:** PostgreSQL (`pg`) + Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
- **Reporting & Documents:** `xlsx` (12 downloadable Excel reports) + custom A4 printable/PDF Quotation, Sales Order, Invoice & Delivery Challan templates (`src/utils/documentPdf.ts`)
- **PWA:** `vite-plugin-pwa` with Workbox caching and installable app manifest

---

## Local Development

### Prerequisites
- Node.js `18+` (Node `20+` recommended)
- npm (or bun/pnpm)
- *(Optional)* PostgreSQL / Neon database URL for persistent production mode — not required for Demo Mode

### Setup & Run

```bash
# 1. Clone the repository
git clone <your-repo-url>
cd taiho-trader-bms

# 2. Install dependencies
npm install

# 3. Copy environment template (optional for Demo Mode, required for Postgres backend)
cp .env.example .env

# 4. Start the development server (http://localhost:3000)
npm run dev
```

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts Vite dev server on port `3000` with embedded Express `/api` middleware |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`) |
| `npm run build` | Builds the optimized production frontend + PWA bundle into `dist/` |
| `npm start` | Runs the standalone Node/Express production server (`tsx server.ts`) |
| `npx tsx --test src/utils/demoLocalStore.test.ts` | Runs automated unit tests for the 1-hour localStorage demo store & workflows |

---

## Environment Variables

Configure these in `.env` locally or in **Vercel → Project Settings → Environment Variables**:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | For Production DB | PostgreSQL connection string (e.g. Neon `postgresql://USER:PASS@HOST/DB?sslmode=require`). Leave unset if deploying strictly for Demo Mode. |
| `AUTH_SECRET` | Recommended in Prod | Strong 32+ character random secret for signing HTTP-only session cookies (`openssl rand -hex 32`). |
| `APP_URL` | Optional | Public deployment URL (e.g. `https://taiho-bms.vercel.app`). |

> Split PostgreSQL variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_SSL`) are also supported as an alternative to `DATABASE_URL` (see `.env.example`).

---

## Deploying to Vercel

This repository is pre-configured for **zero-config Vercel deployment** via `vercel.json` and the serverless Express handler in `api/index.ts`.

### What's Pre-Configured
- **`vercel.json`:** Configures the `vite` framework build (`npm run build` → `dist`), routes `/api/*` to the serverless Express function (`api/index.ts`, `maxDuration: 30s`), enables clean SPA fallback to `/index.html`, sets security headers, and configures proper `Cache-Control` rules for PWA Service Workers (`sw.js` & `manifest.webmanifest`) and immutable `/assets/*`.
- **`api/index.ts`:** Exports the Express API app with `trust proxy` enabled for HTTPS cookies behind Vercel's edge proxy and a `5mb` JSON payload limit.

### Step-by-Step Deployment

1. **Push to GitHub** and import the repository in the [Vercel Dashboard](https://vercel.com/new).
2. Vercel automatically detects `vercel.json` (`Build Command: npm run build`, `Output Directory: dist`).
3. *(Optional — for Production PostgreSQL mode)* Add Environment Variables in Vercel:
   - `DATABASE_URL` — your Neon / Supabase / PostgreSQL connection string
   - `AUTH_SECRET` — a random secret generated with `openssl rand -hex 32`
   - `APP_URL` — your Vercel domain (e.g. `https://taiho-trader.vercel.app`)
4. Click **Deploy**.
   - **Without `DATABASE_URL`:** The app deploys immediately and **View Demo** works out of the box with 1-hour `localStorage` persistence and auto-reset.
   - **With `DATABASE_URL`:** Both the full multi-user PostgreSQL backend and the 1-hour Demo Mode work side-by-side.

### Deploy via Vercel CLI

```bash
npm i -g vercel
vercel --prod
```

---

## Project Structure

```text
├── api/
│   └── index.ts                 # Vercel Serverless Express entrypoint (/api/*)
├── public/                      # Taiho Trader brand logo, favicons & PWA icons
├── src/
│   ├── components/
│   │   ├── common/              # DesignSystem, InteractiveBarChart, DataTable, Modal, DatePicker, Select, Toasts
│   │   └── shell/               # FloatingIslandShell (desktop hover rail + mobile bottom dock)
│   ├── context/                 # ThemeContext (Light / Dark mode)
│   ├── db/                      # Drizzle ORM PostgreSQL schema, connection pool & auto-DDL bootstrap
│   ├── pages/                   # Login, Dashboard, CRM, Sales, Products, Procurement, Operations, Finance, Settings
│   ├── server/                  # Express REST API routes, RBAC enforcement & auth handlers
│   ├── services/                # Unified API client (routes seamlessly between local 1h Demo & Express API)
│   ├── store/                   # Zustand global application store
│   ├── types/                   # Shared TypeScript domain interfaces
│   └── utils/                   # demoLocalStore (1-hour TTL), taihoMath, rbac, documentPdf, excelExport, formatters
├── .env.example                 # Environment variable template
├── DESIGN.md                    # Complete UI/UX design system specification
├── index.html                   # App HTML entry, OpenGraph metadata & fonts
├── server.ts                    # Standalone Node.js Express production server
├── vercel.json                  # Vercel deployment, serverless functions, headers & rewrites config
└── vite.config.ts               # Vite + Tailwind CSS v4 + PWA configuration
```

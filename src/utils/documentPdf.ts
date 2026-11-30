import {
  AppSettings,
  Branch,
  Customer,
  Delivery,
  Invoice,
  Payment,
  PurchaseOrder,
  Quotation,
  QuotationVersion,
  SalesOrder,
  ServiceRequest,
  Supplier,
} from '../types/index.ts';
import { formatDate, formatPKR } from './formatters.ts';
import { sanitizeItemsForCustomerDocument } from './taihoMath.ts';

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return '';
}

export interface PrintableDocument {
  docType:
    | 'QUOTATION'
    | 'INVOICE'
    | 'PAYMENT_RECEIPT'
    | 'SALES_ORDER'
    | 'PURCHASE_ORDER'
    | 'DELIVERY_CHALLAN'
    | 'SERVICE_REPORT';
  fileName: string;
  title: string;
  html: string;
}

interface PartyBlock {
  name: string;
  attention?: string;
  address?: string;
  contacts: string[];
  taxIds: string[];
}

function formatStatusLabel(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getStatusAccent(raw?: string): string {
  const s = (raw || '').toUpperCase();
  if (
    s.includes('PAID') ||
    s.includes('ACCEPTED') ||
    s.includes('COMPLETED') ||
    s.includes('DELIVERED') ||
    s.includes('RECEIVED') ||
    s.includes('CONVERTED')
  ) {
    return '#0F766E';
  }
  if (s.includes('VOID') || s.includes('CANCEL') || s.includes('REJECT') || s.includes('OVERDUE')) {
    return '#B91C1C';
  }
  if (s.includes('PARTIAL') || s.includes('PENDING') || s.includes('IN_PROGRESS') || s.includes('PROGRESS')) {
    return '#B45309';
  }
  return '#17807D';
}

function renderInlineTokens(tokens: string[]): string {
  const clean = tokens.map((t) => t.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  return clean
    .map((token) => `<span class="meta-token">${escapeHtml(token)}</span>`)
    .join('');
}

function renderShell(params: {
  title: string;
  docNumber: string;
  badgeText?: string;
  settings: AppSettings;
  branch?: Branch | null;
  metaRows: Array<{ label: string; value: string }>;
  partyLabel: string;
  party: PartyBlock;
  bodyHtml: string;
  terms?: string;
}): string {
  const { settings, branch, party } = params;
  const logoUrl =
    sanitizeUrl(settings.companyLogoUrl) || '/assets/aistudio/taiho-logo-120x120_f074dc3c.jpg';
  const logoHtml = `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(
    settings.companyName
  )}" class="brand-logo-img" />`;

  const companyContactTokens = [
    branch?.phone || settings.companyPhone,
    branch?.email || settings.companyEmail,
    settings.companyWebsite,
  ].filter(Boolean) as string[];

  const companyTaxTokens = [
    settings.companyNtn ? `NTN ${settings.companyNtn}` : '',
    settings.companyStrn ? `STRN ${settings.companyStrn}` : '',
  ].filter(Boolean);

  const metaHtml = params.metaRows
    .map(
      (r) =>
        `<div class="meta-label">${escapeHtml(r.label)}</div><div class="meta-val">${escapeHtml(
          r.value
        )}</div>`
    )
    .join('');

  const statusText = formatStatusLabel(params.badgeText);
  const statusColor = getStatusAccent(params.badgeText);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(params.title)} — ${escapeHtml(params.docNumber)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
<style>
  @page {
    size: A4;
    margin: 14mm;
  }

  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  html {
    background: #FFFFFF;
    scrollbar-width: thin;
    scrollbar-color: rgba(15, 23, 42, 0.2) transparent;
  }

  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background: rgba(15, 23, 42, 0.18);
    border-radius: 999px;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: rgba(15, 23, 42, 0.32);
  }

  body {
    margin: 0;
    padding: 0;
    font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    color: #0F172A;
    background: #FFFFFF;
    font-size: 12px;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }

  .top-accent {
    height: 4px;
    width: 100%;
    background: linear-gradient(90deg, #17807D 0%, #17807D 72%, #D4F56B 100%);
  }

  .sheet {
    max-width: 820px;
    margin: 0 auto;
    padding: 28px 36px 32px;
  }

  /* Header */
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 28px;
    padding-bottom: 18px;
  }

  .brand-col {
    display: flex;
    gap: 14px;
    align-items: flex-start;
    min-width: 0;
    flex: 1;
  }

  .brand-mark {
    position: relative;
    width: 44px;
    height: 44px;
    border-radius: 11px;
    background: #17807D;
    color: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 16px;
    letter-spacing: -0.03em;
    flex-shrink: 0;
  }

  .brand-dot {
    position: absolute;
    top: 7px;
    right: 7px;
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: #D4F56B;
  }

  .brand-logo-img {
    height: 54px;
    width: 54px;
    object-fit: contain;
    border-radius: 10px;
    border: 1px solid #E2E8F0;
    padding: 3px;
    background: #FFFFFF;
    flex-shrink: 0;
  }

  .company-title-row {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 10px;
  }

  .company-name {
    font-size: 19px;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: #0F172A;
    line-height: 1.2;
  }

  .branch-tag {
    font-size: 11.5px;
    font-weight: 600;
    color: #17807D;
    white-space: nowrap;
  }

  .company-address {
    margin-top: 5px;
    font-size: 11.5px;
    color: #475569;
  }

  .meta-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 14px;
    margin-top: 4px;
    font-size: 11px;
    color: #64748B;
  }

  .meta-token {
    white-space: nowrap;
  }

  .doc-id-col {
    text-align: right;
    flex-shrink: 0;
  }

  .doc-title {
    font-size: 22px;
    font-weight: 700;
    color: #0F172A;
    letter-spacing: -0.03em;
    line-height: 1.15;
  }

  .doc-num {
    margin-top: 5px;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12.5px;
    font-weight: 600;
    color: #17807D;
    white-space: nowrap;
  }

  .doc-status {
    margin-top: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #64748B;
    white-space: nowrap;
  }

  .doc-status strong {
    font-weight: 700;
    letter-spacing: 0.01em;
  }

  /* Two-Column Party & Metadata Band (Clean Editorial Dividers, Zero Nested Boxes) */
  .info-band {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.95fr);
    gap: 28px;
    padding: 16px 0;
    border-top: 1px solid #E2E8F0;
    border-bottom: 1px solid #E2E8F0;
    margin-bottom: 18px;
  }

  .section-kicker {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #64748B;
    margin-bottom: 10px;
  }

  .party-name {
    font-size: 14.5px;
    font-weight: 700;
    color: #0F172A;
    letter-spacing: -0.01em;
    margin-bottom: 4px;
  }

  .party-detail {
    font-size: 11.5px;
    color: #475569;
    line-height: 1.55;
  }

  .meta-grid {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 18px;
    align-items: baseline;
  }

  .meta-label {
    font-size: 11.5px;
    color: #64748B;
    white-space: nowrap;
  }

  .meta-val {
    font-size: 11.5px;
    font-weight: 600;
    color: #0F172A;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  /* Line Items Table */
  .table-scroll {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  table.line-items {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
  }

  table.line-items thead th {
    background: #F4F7F7;
    color: #1E293B;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 10px 10px;
    text-align: left;
    white-space: nowrap;
    border-top: 1.5px solid #17807D;
    border-bottom: 1px solid #CBD5E1;
  }

  table.line-items th.num,
  table.line-items td.num {
    text-align: right;
    font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  table.line-items tbody td {
    padding: 12px 10px;
    border-bottom: 1px solid #E2E8F0;
    vertical-align: top;
    font-size: 12px;
    color: #1E293B;
  }

  table.line-items tbody td.idx {
    color: #94A3B8;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 11px;
  }

  .item-title {
    font-weight: 600;
    color: #0F172A;
    font-size: 12.5px;
    line-height: 1.35;
  }

  .item-sku {
    margin-top: 3px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 10px;
    color: #64748B;
  }

  .item-specs {
    margin-top: 3px;
    font-size: 11px;
    color: #475569;
    line-height: 1.45;
  }

  .item-total {
    font-weight: 600;
    color: #0F172A;
  }

  /* Totals Block */
  .totals-wrap {
    display: flex;
    justify-content: flex-end;
    margin-top: 18px;
    break-inside: avoid;
  }

  .totals-table {
    width: 310px;
    border-collapse: collapse;
  }

  .totals-table td {
    padding: 6px 10px;
    font-size: 12px;
    color: #475569;
    border-bottom: 1px solid #F1F5F9;
  }

  .totals-table td.num {
    text-align: right;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: #0F172A;
    white-space: nowrap;
  }

  .totals-table tr.grand td {
    background: #F2FAF9;
    border-top: 1.5px solid #17807D;
    border-bottom: 1.5px solid #17807D;
    padding: 10px 10px;
    font-weight: 700;
    font-size: 13.5px;
    color: #0F172A;
  }

  .totals-table tr.grand td.num {
    font-weight: 700;
    color: #17807D;
    font-size: 14px;
  }

  .totals-table tr.paid td.num {
    color: #0F766E;
    font-weight: 600;
  }

  .totals-table tr.due td {
    border-bottom: none;
    padding-top: 8px;
    font-weight: 700;
    color: #0F172A;
  }

  .totals-table tr.due td.num {
    color: #B91C1C;
    font-weight: 700;
  }

  .totals-table tr.due-clear td.num {
    color: #0F766E;
    font-weight: 700;
  }

  /* Receipt Highlight & Info Panels */
  .receipt-hero {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    padding: 18px 20px;
    border-top: 2px solid #17807D;
    border-bottom: 1px solid #CBD5E1;
    background: #F4FAF9;
    margin-bottom: 18px;
  }

  .receipt-amount {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 24px;
    font-weight: 700;
    color: #0F172A;
    letter-spacing: -0.02em;
    margin-top: 2px;
  }

  .editorial-section {
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px solid #E2E8F0;
    break-inside: avoid;
  }

  .terms-body {
    font-size: 11px;
    color: #475569;
    white-space: pre-line;
    line-height: 1.65;
  }

  .visit-item {
    padding: 14px 0;
    border-bottom: 1px solid #E2E8F0;
    break-inside: avoid;
  }

  .visit-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 6px;
  }

  .visit-title {
    font-size: 12.5px;
    font-weight: 700;
    color: #0F172A;
  }

  .visit-date {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 11px;
    color: #64748B;
  }

  /* Signatures */
  .signatures {
    margin-top: 44px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 48px;
    break-inside: avoid;
  }

  .sig-block {
    padding-top: 32px;
  }

  .sig-line {
    border-top: 1px solid #94A3B8;
    padding-top: 7px;
    font-size: 11px;
    font-weight: 600;
    color: #334155;
  }

  .sig-sub {
    font-size: 10px;
    color: #94A3B8;
    margin-top: 2px;
  }

  /* Footer */
  .doc-footer {
    margin-top: 30px;
    padding-top: 12px;
    border-top: 1px solid #E2E8F0;
    font-size: 10px;
    color: #94A3B8;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  @media (max-width: 640px) {
    .sheet {
      padding: 20px 18px 24px;
    }
    .doc-header {
      flex-direction: column;
      gap: 14px;
    }
    .doc-id-col {
      text-align: left;
    }
    .info-band {
      grid-template-columns: 1fr;
      gap: 18px;
    }
    .totals-table {
      width: 100%;
    }
    .signatures {
      grid-template-columns: 1fr;
      gap: 24px;
    }
  }

  @media print {
    .top-accent {
      height: 3px;
    }
    .sheet {
      max-width: 100%;
      padding: 18px 0 0;
    }
  }
</style>
</head>
<body>
  <div class="top-accent"></div>
  <div class="sheet">
    <header class="doc-header">
      <div class="brand-col">
        ${logoHtml}
        <div>
          <div class="company-title-row">
            <span class="company-name">${escapeHtml(settings.companyName)}</span>
            ${branch ? `<span class="branch-tag">${escapeHtml(branch.name)} Branch</span>` : ''}
          </div>
          <div class="company-address">${escapeHtml(branch?.address || settings.companyAddress)}</div>
          ${
            companyContactTokens.length > 0
              ? `<div class="meta-line">${renderInlineTokens(companyContactTokens)}</div>`
              : ''
          }
          ${
            companyTaxTokens.length > 0
              ? `<div class="meta-line">${renderInlineTokens(companyTaxTokens)}</div>`
              : ''
          }
        </div>
      </div>

      <div class="doc-id-col">
        <div class="doc-title">${escapeHtml(params.title)}</div>
        <div class="doc-num">${escapeHtml(params.docNumber)}</div>
        ${
          statusText
            ? `<div class="doc-status">Status: <strong style="color:${statusColor};">${escapeHtml(
                statusText
              )}</strong></div>`
            : ''
        }
      </div>
    </header>

    <section class="info-band">
      <div>
        <div class="section-kicker">${escapeHtml(params.partyLabel)}</div>
        <div class="party-name">${escapeHtml(party.name)}</div>
        ${party.attention ? `<div class="party-detail">Attn: ${escapeHtml(party.attention)}</div>` : ''}
        ${party.address ? `<div class="party-detail">${escapeHtml(party.address)}</div>` : ''}
        ${
          party.contacts.length > 0
            ? `<div class="meta-line" style="margin-top:5px;">${renderInlineTokens(party.contacts)}</div>`
            : ''
        }
        ${
          party.taxIds.length > 0
            ? `<div class="meta-line">${renderInlineTokens(party.taxIds)}</div>`
            : ''
        }
      </div>

      <div>
        <div class="section-kicker">Document Details</div>
        <div class="meta-grid">${metaHtml}</div>
      </div>
    </section>

    ${params.bodyHtml}

    ${
      params.terms
        ? `<section class="editorial-section">
            <div class="section-kicker">Terms &amp; Conditions</div>
            <div class="terms-body">${escapeHtml(params.terms)}</div>
          </section>`
        : ''
    }

    <section class="signatures">
      <div class="sig-block">
        <div class="sig-line">Authorized Signatory</div>
        <div class="sig-sub">${escapeHtml(settings.companyName)}${branch ? ` · ${escapeHtml(branch.name)}` : ''}</div>
      </div>
      <div class="sig-block">
        <div class="sig-line">Customer / Receiver Confirmation</div>
        <div class="sig-sub">Name, Signature &amp; Company Stamp</div>
      </div>
    </section>

    <footer class="doc-footer">
      <span>${escapeHtml(settings.documentFooter || settings.companyDocumentInfo || settings.companyName)}</span>
      <span>${escapeHtml(params.docNumber)}</span>
    </footer>
  </div>
</body>
</html>`;
}

function buildCustomerParty(customer?: Customer | null, fallbackName?: string): PartyBlock {
  if (!customer) {
    return {
      name: fallbackName || 'Customer',
      contacts: [],
      taxIds: [],
    };
  }
  return {
    name: customer.name,
    attention: customer.contactPerson || undefined,
    address: customer.billingAddress || customer.deliveryAddress || customer.city || undefined,
    contacts: [customer.phone || '', customer.email || ''].filter(Boolean),
    taxIds: [
      customer.ntn ? `NTN ${customer.ntn}` : '',
      customer.strn ? `STRN ${customer.strn}` : '',
    ].filter(Boolean),
  };
}

export function buildQuotationPdf(params: {
  quotation: Quotation;
  version: QuotationVersion;
  customer?: Customer | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { quotation, version, customer, branch, settings } = params;
  const sym = settings.currencySymbol || 'Rs.';
  // Strictly strip internal cost fields from customer-facing quotation PDF
  const safeItems = sanitizeItemsForCustomerDocument(version.items);

  const rowsHtml = safeItems
    .map(
      (item, idx) => `<tr>
        <td class="idx">${idx + 1}</td>
        <td>
          <div class="item-title">${escapeHtml(item.description)}</div>
          ${item.sku ? `<div class="item-sku">SKU ${escapeHtml(item.sku)}</div>` : ''}
          ${
            item.specificationsSummary
              ? `<div class="item-specs">${escapeHtml(item.specificationsSummary)}</div>`
              : ''
          }
        </td>
        <td style="white-space:nowrap;">${escapeHtml(item.unit)}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">${escapeHtml(formatPKR(item.unitPrice, sym))}</td>
        <td class="num">${item.discountPercent > 0 ? `${item.discountPercent}%` : '—'}</td>
        <td class="num item-total">${escapeHtml(formatPKR(item.lineTotal, sym))}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="table-scroll"><table class="line-items">
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Item &amp; Description</th>
          <th style="width:62px;">Unit</th>
          <th class="num" style="width:52px;">Qty</th>
          <th class="num" style="width:112px;">Unit Price</th>
          <th class="num" style="width:56px;">Disc.</th>
          <th class="num" style="width:120px;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table></div>
    <div class="totals-wrap">
      <table class="totals-table">
        <tr><td>Subtotal</td><td class="num">${escapeHtml(formatPKR(version.subtotal, sym))}</td></tr>
        ${
          version.discountAmount > 0
            ? `<tr><td>Quotation Discount</td><td class="num">-${escapeHtml(
                formatPKR(version.discountAmount, sym)
              )}</td></tr>`
            : ''
        }
        ${
          version.taxAmount > 0
            ? `<tr><td>${escapeHtml(version.taxName || 'Tax')} (${version.taxRate}%)</td><td class="num">${escapeHtml(
                formatPKR(version.taxAmount, sym)
              )}</td></tr>`
            : ''
        }
        ${
          version.transportCharges > 0
            ? `<tr><td>Transportation Charges</td><td class="num">${escapeHtml(
                formatPKR(version.transportCharges, sym)
              )}</td></tr>`
            : ''
        }
        ${
          version.installationCharges > 0
            ? `<tr><td>Installation Charges</td><td class="num">${escapeHtml(
                formatPKR(version.installationCharges, sym)
              )}</td></tr>`
            : ''
        }
        ${
          version.serviceCharges > 0
            ? `<tr><td>Additional Service Charges</td><td class="num">${escapeHtml(
                formatPKR(version.serviceCharges, sym)
              )}</td></tr>`
            : ''
        }
        <tr class="grand"><td>Grand Total</td><td class="num">${escapeHtml(
          formatPKR(version.grandTotal, sym)
        )}</td></tr>
      </table>
    </div>`;

  const html = renderShell({
    title: 'Quotation',
    docNumber: `${quotation.quotationNumber} · v${version.versionNumber}`,
    badgeText: quotation.status,
    settings,
    branch,
    partyLabel: 'Quoted To',
    party: buildCustomerParty(customer, quotation.customerName),
    metaRows: [
      { label: 'Quotation Date', value: formatDate(quotation.quotationDate) },
      { label: 'Valid Until', value: formatDate(version.validUntil || quotation.validUntil) },
      { label: 'Revision', value: `v${version.versionNumber} · ${formatDate(version.revisedAt)}` },
      { label: 'Delivery Timeline', value: version.deliveryTimeline || 'As mutually agreed' },
      { label: 'Payment Terms', value: version.paymentTerms || 'Standard terms' },
    ],
    bodyHtml,
    terms: version.termsAndConditions || settings.defaultTermsAndConditions,
  });

  return {
    docType: 'QUOTATION',
    fileName: `${quotation.quotationNumber}-v${version.versionNumber}.html`,
    title: `Quotation ${quotation.quotationNumber} (v${version.versionNumber})`,
    html,
  };
}

export function buildSalesOrderPdf(params: {
  order: SalesOrder;
  customer?: Customer | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { order, customer, branch, settings } = params;
  const sym = settings.currencySymbol || 'Rs.';
  const safeItems = sanitizeItemsForCustomerDocument(order.items);

  const rowsHtml = safeItems
    .map(
      (item, idx) => `<tr>
        <td class="idx">${idx + 1}</td>
        <td>
          <div class="item-title">${escapeHtml(item.description)}</div>
          ${item.sku ? `<div class="item-sku">SKU ${escapeHtml(item.sku)}</div>` : ''}
        </td>
        <td style="white-space:nowrap;">${escapeHtml(item.unit)}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">${escapeHtml(formatPKR(item.unitPrice, sym))}</td>
        <td class="num item-total">${escapeHtml(formatPKR(item.lineTotal, sym))}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="table-scroll"><table class="line-items">
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Item &amp; Description</th>
          <th style="width:62px;">Unit</th>
          <th class="num" style="width:54px;">Qty</th>
          <th class="num" style="width:118px;">Agreed Price</th>
          <th class="num" style="width:124px;">Line Total</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table></div>
    <div class="totals-wrap">
      <table class="totals-table">
        <tr><td>Subtotal</td><td class="num">${escapeHtml(formatPKR(order.subtotal, sym))}</td></tr>
        ${
          order.discountAmount > 0
            ? `<tr><td>Discount</td><td class="num">-${escapeHtml(formatPKR(order.discountAmount, sym))}</td></tr>`
            : ''
        }
        ${
          order.taxAmount > 0
            ? `<tr><td>${escapeHtml(order.taxName || 'Tax')} (${order.taxRate}%)</td><td class="num">${escapeHtml(
                formatPKR(order.taxAmount, sym)
              )}</td></tr>`
            : ''
        }
        ${
          order.transportCharges > 0
            ? `<tr><td>Transportation</td><td class="num">${escapeHtml(formatPKR(order.transportCharges, sym))}</td></tr>`
            : ''
        }
        ${
          order.installationCharges > 0
            ? `<tr><td>Installation</td><td class="num">${escapeHtml(
                formatPKR(order.installationCharges, sym)
              )}</td></tr>`
            : ''
        }
        ${
          order.serviceCharges > 0
            ? `<tr><td>Service Charges</td><td class="num">${escapeHtml(formatPKR(order.serviceCharges, sym))}</td></tr>`
            : ''
        }
        <tr class="grand"><td>Order Total</td><td class="num">${escapeHtml(formatPKR(order.grandTotal, sym))}</td></tr>
      </table>
    </div>`;

  const html = renderShell({
    title: 'Sales Order',
    docNumber: order.orderNumber,
    badgeText: order.status,
    settings,
    branch,
    partyLabel: 'Customer',
    party: buildCustomerParty(customer, order.customerName),
    metaRows: [
      { label: 'Order Date', value: formatDate(order.orderDate) },
      { label: 'Expected Delivery', value: formatDate(order.expectedDeliveryDate) },
      { label: 'Delivery Site', value: order.deliveryLocation || customer?.deliveryAddress || '—' },
      { label: 'Source Quotation', value: order.sourceQuotationNumber || 'Direct Order' },
      { label: 'Payment Terms', value: order.paymentTerms || 'Standard' },
    ],
    bodyHtml,
    terms: settings.defaultTermsAndConditions,
  });

  return {
    docType: 'SALES_ORDER',
    fileName: `${order.orderNumber}.html`,
    title: `Sales Order ${order.orderNumber}`,
    html,
  };
}

export function buildInvoicePdf(params: {
  invoice: Invoice;
  customer?: Customer | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { invoice, customer, branch, settings } = params;
  const sym = settings.currencySymbol || 'Rs.';
  const safeItems = sanitizeItemsForCustomerDocument(invoice.items);

  const rowsHtml = safeItems
    .map(
      (item, idx) => `<tr>
        <td class="idx">${idx + 1}</td>
        <td>
          <div class="item-title">${escapeHtml(item.description)}</div>
          ${item.sku ? `<div class="item-sku">SKU ${escapeHtml(item.sku)}</div>` : ''}
        </td>
        <td style="white-space:nowrap;">${escapeHtml(item.unit)}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">${escapeHtml(formatPKR(item.unitPrice, sym))}</td>
        <td class="num">${item.discountPercent > 0 ? `${item.discountPercent}%` : '—'}</td>
        <td class="num item-total">${escapeHtml(formatPKR(item.lineTotal, sym))}</td>
      </tr>`
    )
    .join('');

  const dueRowClass = invoice.remainingAmount > 0 ? 'due' : 'due due-clear';

  const bodyHtml = `
    <div class="table-scroll"><table class="line-items">
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Product / Service</th>
          <th style="width:62px;">Unit</th>
          <th class="num" style="width:52px;">Qty</th>
          <th class="num" style="width:112px;">Unit Price</th>
          <th class="num" style="width:56px;">Disc.</th>
          <th class="num" style="width:120px;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table></div>
    <div class="totals-wrap">
      <table class="totals-table">
        <tr><td>Subtotal</td><td class="num">${escapeHtml(formatPKR(invoice.subtotal, sym))}</td></tr>
        ${
          invoice.discountAmount > 0
            ? `<tr><td>Discount</td><td class="num">-${escapeHtml(
                formatPKR(invoice.discountAmount, sym)
              )}</td></tr>`
            : ''
        }
        ${
          invoice.taxAmount > 0
            ? `<tr><td>${escapeHtml(invoice.taxName || 'Tax')} (${invoice.taxRate}%)</td><td class="num">${escapeHtml(
                formatPKR(invoice.taxAmount, sym)
              )}</td></tr>`
            : ''
        }
        ${
          invoice.transportCharges > 0
            ? `<tr><td>Transportation</td><td class="num">${escapeHtml(
                formatPKR(invoice.transportCharges, sym)
              )}</td></tr>`
            : ''
        }
        ${
          invoice.installationCharges > 0
            ? `<tr><td>Installation</td><td class="num">${escapeHtml(
                formatPKR(invoice.installationCharges, sym)
              )}</td></tr>`
            : ''
        }
        ${
          invoice.serviceCharges > 0
            ? `<tr><td>Service Charges</td><td class="num">${escapeHtml(
                formatPKR(invoice.serviceCharges, sym)
              )}</td></tr>`
            : ''
        }
        ${
          invoice.adjustmentsTotal !== 0
            ? `<tr><td>Adjustments / Credit Notes</td><td class="num">${escapeHtml(
                formatPKR(invoice.adjustmentsTotal, sym)
              )}</td></tr>`
            : ''
        }
        <tr class="grand"><td>Grand Total</td><td class="num">${escapeHtml(
          formatPKR(invoice.grandTotal, sym)
        )}</td></tr>
        <tr class="paid"><td>Amount Paid</td><td class="num">${escapeHtml(
          formatPKR(invoice.paidAmount, sym)
        )}</td></tr>
        <tr class="${dueRowClass}"><td>Balance Due</td><td class="num">${escapeHtml(
          formatPKR(invoice.remainingAmount, sym)
        )}</td></tr>
      </table>
    </div>`;

  const html = renderShell({
    title: 'Commercial Invoice',
    docNumber: invoice.invoiceNumber,
    badgeText: invoice.status,
    settings,
    branch,
    partyLabel: 'Bill To',
    party: buildCustomerParty(customer, invoice.customerName),
    metaRows: [
      { label: 'Invoice Date', value: formatDate(invoice.invoiceDate) },
      { label: 'Due Date', value: formatDate(invoice.dueDate) },
      { label: 'Sales Order', value: invoice.salesOrderNumber || '—' },
      { label: 'Payment Terms', value: invoice.paymentTerms || 'As agreed' },
    ],
    bodyHtml,
    terms: settings.defaultTermsAndConditions,
  });

  return {
    docType: 'INVOICE',
    fileName: `${invoice.invoiceNumber}.html`,
    title: `Invoice ${invoice.invoiceNumber}`,
    html,
  };
}

export function buildPaymentReceiptPdf(params: {
  payment: Payment;
  invoice?: Invoice | null;
  customer?: Customer | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { payment, invoice, customer, branch, settings } = params;
  const sym = settings.currencySymbol || 'Rs.';

  const bodyHtml = `
    <div class="receipt-hero">
      <div>
        <div class="section-kicker" style="margin-bottom:4px;color:#17807D;">Amount Received</div>
        <div class="receipt-amount">${escapeHtml(formatPKR(payment.amount, sym))}</div>
      </div>
      <div style="text-align:right;font-size:11.5px;color:#475569;">
        <div>Method: <strong style="color:#0F172A;">${escapeHtml(payment.paymentMethod)}</strong></div>
        ${
          payment.transactionRef
            ? `<div style="margin-top:3px;">Ref: <strong style="color:#0F172A;font-family:'JetBrains Mono',monospace;">${escapeHtml(
                payment.transactionRef
              )}</strong></div>`
            : ''
        }
      </div>
    </div>
    <div class="table-scroll"><table class="line-items">
      <thead>
        <tr>
          <th>Invoice #</th>
          <th class="num">Invoice Total</th>
          <th class="num">This Payment</th>
          <th class="num">Paid to Date</th>
          <th class="num">Balance Due</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="item-title" style="font-family:'JetBrains Mono',monospace;">${escapeHtml(
            invoice?.invoiceNumber || payment.invoiceNumber || '—'
          )}</td>
          <td class="num">${escapeHtml(formatPKR(invoice?.grandTotal ?? payment.amount, sym))}</td>
          <td class="num item-total">${escapeHtml(formatPKR(payment.amount, sym))}</td>
          <td class="num">${escapeHtml(formatPKR(invoice?.paidAmount ?? payment.amount, sym))}</td>
          <td class="num">${escapeHtml(formatPKR(invoice?.remainingAmount ?? 0, sym))}</td>
        </tr>
      </tbody>
    </table></div>
    ${
      payment.notes
        ? `<section class="editorial-section">
            <div class="section-kicker">Payment Remarks</div>
            <div class="terms-body">${escapeHtml(payment.notes)}</div>
          </section>`
        : ''
    }`;

  const html = renderShell({
    title: 'Payment Receipt',
    docNumber: payment.receiptNumber,
    badgeText: payment.isVoided ? 'VOIDED' : 'RECEIVED',
    settings,
    branch,
    partyLabel: 'Received From',
    party: buildCustomerParty(customer, payment.customerName),
    metaRows: [
      { label: 'Receipt Date', value: formatDate(payment.paymentDate) },
      { label: 'Payment Method', value: payment.paymentMethod },
      { label: 'Reference #', value: payment.transactionRef || '—' },
      { label: 'Recorded By', value: payment.recordedByName || 'Accounts' },
    ],
    bodyHtml,
  });

  return {
    docType: 'PAYMENT_RECEIPT',
    fileName: `${payment.receiptNumber}.html`,
    title: `Payment Receipt ${payment.receiptNumber}`,
    html,
  };
}

export function buildPurchaseOrderPdf(params: {
  po: PurchaseOrder;
  supplier?: Supplier | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { po, supplier, branch, settings } = params;
  const sym = settings.currencySymbol || 'Rs.';

  const rowsHtml = po.items
    .map(
      (item, idx) => `<tr>
        <td class="idx">${idx + 1}</td>
        <td>
          <div class="item-title">${escapeHtml(item.description)}</div>
          ${item.sku ? `<div class="item-sku">SKU ${escapeHtml(item.sku)}</div>` : ''}
        </td>
        <td style="white-space:nowrap;">${escapeHtml(item.unit)}</td>
        <td class="num">${item.quantity}</td>
        <td class="num">${escapeHtml(formatPKR(item.unitCost, sym))}</td>
        <td class="num item-total">${escapeHtml(formatPKR(item.lineTotal, sym))}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="table-scroll"><table class="line-items">
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Machinery / Spare Part</th>
          <th style="width:62px;">Unit</th>
          <th class="num" style="width:52px;">Qty</th>
          <th class="num" style="width:116px;">Unit Cost</th>
          <th class="num" style="width:124px;">Line Total</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table></div>
    <div class="totals-wrap">
      <table class="totals-table">
        <tr><td>Subtotal</td><td class="num">${escapeHtml(formatPKR(po.subtotal, sym))}</td></tr>
        ${po.taxAmount > 0 ? `<tr><td>Tax</td><td class="num">${escapeHtml(formatPKR(po.taxAmount, sym))}</td></tr>` : ''}
        ${
          po.freightCharges > 0
            ? `<tr><td>Freight / Logistics</td><td class="num">${escapeHtml(formatPKR(po.freightCharges, sym))}</td></tr>`
            : ''
        }
        <tr class="grand"><td>Total Purchase Value</td><td class="num">${escapeHtml(
          formatPKR(po.grandTotal, sym)
        )}</td></tr>
      </table>
    </div>`;

  const supplierParty: PartyBlock = supplier
    ? {
        name: supplier.name,
        attention: supplier.contactPerson || undefined,
        address: supplier.address || supplier.city || undefined,
        contacts: [supplier.phone || '', supplier.email || ''].filter(Boolean),
        taxIds: [],
      }
    : { name: po.supplierName || 'Supplier', contacts: [], taxIds: [] };

  const html = renderShell({
    title: 'Purchase Order',
    docNumber: po.poNumber,
    badgeText: po.status,
    settings,
    branch,
    partyLabel: 'Supplier / Vendor',
    party: supplierParty,
    metaRows: [
      { label: 'PO Date', value: formatDate(po.purchaseDate) },
      { label: 'Expected Delivery', value: formatDate(po.expectedDeliveryDate) },
      { label: 'Related Order', value: po.relatedSalesOrderNumber || 'Stock Replenishment' },
      { label: 'Payment Terms', value: po.paymentTerms || 'As agreed' },
    ],
    bodyHtml,
    terms: po.notes || settings.defaultTermsAndConditions,
  });

  return {
    docType: 'PURCHASE_ORDER',
    fileName: `${po.poNumber}.html`,
    title: `Purchase Order ${po.poNumber}`,
    html,
  };
}

export function buildDeliveryChallanPdf(params: {
  delivery: Delivery;
  customer?: Customer | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { delivery, customer, branch, settings } = params;

  const rowsHtml = delivery.items
    .map(
      (item, idx) => `<tr>
        <td class="idx">${idx + 1}</td>
        <td>
          <div class="item-title">${escapeHtml(item.description)}</div>
          ${
            item.serialNumbers.length > 0
              ? `<div class="item-sku">Serial # ${escapeHtml(item.serialNumbers.join(', '))}</div>`
              : ''
          }
        </td>
        <td class="num">${item.orderedQuantity}</td>
        <td class="num item-total">${item.deliveredQuantity}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div class="table-scroll"><table class="line-items">
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Delivered Machinery / Items</th>
          <th class="num" style="width:115px;">Ordered Qty</th>
          <th class="num" style="width:125px;">Dispatched Qty</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table></div>
    <section class="editorial-section">
      <div class="section-kicker">Dispatch &amp; Installation Status</div>
      <div class="meta-line" style="font-size:11.5px;color:#334155;">
        ${renderInlineTokens([
          `Vehicle: ${delivery.vehicleInfo || '—'}`,
          `Transport: ${delivery.transportDetails || '—'}`,
          `Installation: ${formatStatusLabel(delivery.installationProgress)}`,
          `Receipt: ${delivery.customerConfirmed ? 'Confirmed' : 'Pending Confirmation'}`,
        ])}
      </div>
      ${
        delivery.notes
          ? `<div class="terms-body" style="margin-top:8px;">${escapeHtml(delivery.notes)}</div>`
          : ''
      }
    </section>`;

  const html = renderShell({
    title: 'Delivery Challan',
    docNumber: delivery.challanNumber,
    badgeText: delivery.status,
    settings,
    branch,
    partyLabel: 'Deliver To',
    party: {
      name: customer?.name || delivery.customerName || 'Customer',
      attention: customer?.contactPerson || undefined,
      address: delivery.deliveryAddress || customer?.deliveryAddress || customer?.city || undefined,
      contacts: [customer?.phone || ''].filter(Boolean),
      taxIds: [],
    },
    metaRows: [
      { label: 'Dispatch Date', value: formatDate(delivery.dispatchDate) },
      { label: 'Sales Order', value: delivery.salesOrderNumber || '—' },
      { label: 'Vehicle', value: delivery.vehicleInfo || '—' },
      { label: 'Status', value: formatStatusLabel(delivery.status) },
    ],
    bodyHtml,
  });

  return {
    docType: 'DELIVERY_CHALLAN',
    fileName: `${delivery.challanNumber}.html`,
    title: `Delivery Challan ${delivery.challanNumber}`,
    html,
  };
}

export function buildServiceReportPdf(params: {
  service: ServiceRequest;
  customer?: Customer | null;
  branch?: Branch | null;
  settings: AppSettings;
}): PrintableDocument {
  const { service, customer, branch, settings } = params;
  const sym = settings.currencySymbol || 'Rs.';

  const visitsHtml =
    service.visits.length === 0
      ? `<p style="color:#64748B;padding:12px 0;margin:0;">No technician visits recorded yet.</p>`
      : service.visits
          .map(
            (v, idx) => `
          <div class="visit-item">
            <div class="visit-head">
              <div class="visit-title">Visit #${idx + 1} · ${escapeHtml(v.technicianName)}</div>
              <div class="visit-date">${escapeHtml(formatDate(v.visitDate))}</div>
            </div>
            <div style="font-size:12px;color:#1E293B;margin-bottom:6px;">
              <strong>Work Performed:</strong> ${escapeHtml(v.workPerformed)}
            </div>
            ${
              v.sparePartsUsed.length > 0
                ? `<div style="font-size:11px;color:#475569;margin-bottom:6px;"><strong>Spare Parts:</strong> ${v.sparePartsUsed
                    .map((sp) => `${escapeHtml(sp.name)} (×${sp.quantity})`)
                    .join(', ')}</div>`
                : ''
            }
            <div class="meta-line">
              ${renderInlineTokens([
                `Warranty: ${v.isWarrantyCovered ? 'Covered' : 'Billable'}`,
                `Labour: ${formatPKR(v.labourCharges, sym)}`,
                `Transport: ${formatPKR(v.transportCharges, sym)}`,
                `Service Fee: ${formatPKR(v.serviceCharges, sym)}`,
                v.nextMaintenanceDate ? `Next Maintenance: ${formatDate(v.nextMaintenanceDate)}` : '',
              ])}
            </div>
            ${
              v.customerRemarks
                ? `<div style="font-size:11px;color:#475569;margin-top:6px;"><strong>Customer Remarks:</strong> ${escapeHtml(
                    v.customerRemarks
                  )}</div>`
                : ''
            }
          </div>`
          )
          .join('');

  const bodyHtml = `
    <div style="padding:14px 16px;background:#F8FAFC;border-top:1.5px solid #17807D;border-bottom:1px solid #E2E8F0;margin-bottom:20px;">
      <div class="section-kicker" style="margin-bottom:6px;">Equipment &amp; Reported Issue</div>
      <div style="font-size:12.5px;color:#0F172A;font-weight:600;">
        ${escapeHtml(service.productName || 'Industrial Equipment')}${
    service.serialNumber
      ? ` <span style="font-family:'JetBrains Mono',monospace;font-weight:500;color:#64748B;font-size:11px;">· S/N ${escapeHtml(
          service.serialNumber
        )}</span>`
      : ''
  }
      </div>
      <div style="margin-top:6px;font-size:12px;color:#475569;">${escapeHtml(service.problemDescription)}</div>
    </div>
    <div class="section-kicker" style="margin-bottom:4px;">Technician Visit Log</div>
    ${visitsHtml}`;

  const html = renderShell({
    title: 'Service Report',
    docNumber: service.ticketNumber,
    badgeText: service.status,
    settings,
    branch,
    partyLabel: 'Customer Site',
    party: {
      name: customer?.name || service.customerName || 'Customer',
      attention: service.contactPerson || undefined,
      address: service.customerLocation || customer?.deliveryAddress || customer?.city || undefined,
      contacts: [customer?.phone || ''].filter(Boolean),
      taxIds: [],
    },
    metaRows: [
      { label: 'Request Date', value: formatDate(service.requestDate) },
      { label: 'Service Type', value: formatStatusLabel(service.serviceType) },
      { label: 'Priority', value: formatStatusLabel(service.priority) },
      { label: 'Technician', value: service.assignedTechnicianName || 'Unassigned' },
    ],
    bodyHtml,
  });

  return {
    docType: 'SERVICE_REPORT',
    fileName: `${service.ticketNumber}.html`,
    title: `Service Report ${service.ticketNumber}`,
    html,
  };
}

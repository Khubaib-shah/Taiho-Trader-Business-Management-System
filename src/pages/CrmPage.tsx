import React, { useMemo, useState } from 'react';
import {
  Plus,
  Users,
  UserPlus,
  Building,
  Phone,
  Mail,
  ArrowRightCircle,
  Eye,
  Pencil,
  Paperclip,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { AuthUser, Customer, Lead, LeadStatus } from '../types/index.ts';
import { api } from '../services/api.ts';
import { DataTable, DataTableColumn } from '../components/common/DataTable.tsx';
import { Modal } from '../components/common/Modal.tsx';
import { ConfirmDeleteButton } from '../components/common/ConfirmDeleteButton.tsx';
import { AppleBubbleButton } from '../components/common/AppleBubbleButton.tsx';
import { DatePicker } from '../components/common/DatePicker.tsx';
import { formatPKR } from '../utils/formatters.ts';
import { calculateInvoiceOutstanding, getLocalPakistanDate, roundMoney } from '../utils/taihoMath.ts';
import { hasPermission } from '../utils/rbac.ts';

interface CrmPageProps {
  currentUser: AuthUser;
}

const LEAD_STATUSES: LeadStatus[] = [
  'NEW',
  'CONTACTED',
  'REQUIREMENT_DISCUSSED',
  'QUOTATION_SENT',
  'NEGOTIATION',
  'WON',
  'LOST',
];

export const CrmPage: React.FC<CrmPageProps> = ({ currentUser }) => {
  const { data, selectedBranchId, refreshAfterMutation, addToast } = useAppStore();
  const [subTab, setSubTab] = useState<'customers' | 'leads'>('customers');
  const [statusFilter, setStatusFilter] = useState('all');

  const canManage = hasPermission(currentUser, 'crm.manage');
  const currency = data.settings.currencySymbol || 'Rs.';

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [custForm, setCustForm] = useState({
    name: '',
    customerType: 'COMPANY' as 'COMPANY' | 'INDIVIDUAL',
    contactPerson: '',
    phone: '',
    email: '',
    ntn: '',
    strn: '',
    billingAddress: '',
    deliveryAddress: '',
    city: 'Faisalabad',
    notes: '',
    attachmentLabel: '',
    attachmentUrl: '',
  });

  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [leadForm, setLeadForm] = useState({
    title: '',
    companyName: '',
    contactPerson: '',
    phone: '',
    email: '',
    city: 'Faisalabad',
    source: 'Website Inquiry',
    requirementDetails: '',
    followUpDate: getLocalPakistanDate(),
    branchId: selectedBranchId || data.branches[0]?.id || 1,
    notes: '',
  });

  const customerSummaries = useMemo(() => {
    const map = new Map<
      number,
      { totalSales: number; invoiced: number; paid: number; outstanding: number; quotes: number }
    >();
    for (const c of data.customers) {
      const orders = data.salesOrders.filter(
        (o) => o.customerId === c.id && o.status !== 'CANCELLED'
      );
      const invoices = data.invoices.filter(
        (i) => i.customerId === c.id && i.status !== 'DRAFT' && i.status !== 'CANCELLED'
      );
      const payments = data.payments.filter((p) => p.customerId === c.id && !p.isVoided);
      const quotes = data.quotations.filter((q) => q.customerId === c.id).length;
      const totalSales = roundMoney(orders.reduce((acc, o) => acc + o.grandTotal, 0));
      const invoiced = roundMoney(invoices.reduce((acc, i) => acc + i.grandTotal, 0));
      const paid = roundMoney(payments.reduce((acc, p) => acc + p.amount, 0));
      const outstanding = roundMoney(
        invoices.reduce((acc, inv) => {
          const invPays = payments.filter((p) => p.invoiceId === inv.id);
          return acc + calculateInvoiceOutstanding(inv.grandTotal, invPays).remainingAmount;
        }, 0)
      );
      map.set(c.id, { totalSales, invoiced, paid, outstanding, quotes });
    }
    return map;
  }, [data.customers, data.salesOrders, data.invoices, data.payments, data.quotations]);

  const filteredLeads = useMemo(() => {
    return data.leads.filter((l) => {
      if (selectedBranchId && l.branchId !== selectedBranchId) return false;
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      return true;
    });
  }, [data.leads, selectedBranchId, statusFilter]);

  const openNewCustomer = () => {
    setEditingCustomer(null);
    setCustForm({
      name: '',
      customerType: 'COMPANY',
      contactPerson: '',
      phone: '',
      email: '',
      ntn: '',
      strn: '',
      billingAddress: '',
      deliveryAddress: '',
      city: 'Faisalabad',
      notes: '',
      attachmentLabel: '',
      attachmentUrl: '',
    });
    setCustomerModalOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setCustForm({
      name: c.name,
      customerType: c.customerType,
      contactPerson: c.contactPerson,
      phone: c.phone,
      email: c.email,
      ntn: c.ntn,
      strn: c.strn,
      billingAddress: c.billingAddress,
      deliveryAddress: c.deliveryAddress,
      city: c.city,
      notes: c.notes,
      attachmentLabel: c.attachments[0]?.name || '',
      attachmentUrl: c.attachments[0]?.url || '',
    });
    setCustomerModalOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.name.trim()) {
      addToast('error', 'Customer name is required');
      return;
    }
    try {
      const attachments =
        custForm.attachmentLabel.trim() || custForm.attachmentUrl.trim()
          ? [
              {
                id: `att-${Date.now()}`,
                name: custForm.attachmentLabel.trim() || 'Document',
                url: custForm.attachmentUrl.trim() || undefined,
                uploadedAt: new Date().toISOString(),
              },
            ]
          : editingCustomer?.attachments || [];
      const payload = {
        name: custForm.name.trim(),
        customerType: custForm.customerType,
        contactPerson: custForm.contactPerson.trim(),
        phone: custForm.phone.trim(),
        email: custForm.email.trim(),
        ntn: custForm.ntn.trim(),
        strn: custForm.strn.trim(),
        billingAddress: custForm.billingAddress.trim(),
        deliveryAddress: custForm.deliveryAddress.trim() || custForm.billingAddress.trim(),
        city: custForm.city.trim(),
        notes: custForm.notes.trim(),
        attachments,
      };
      if (editingCustomer) {
        await api.customers.update(editingCustomer.id, payload);
        await refreshAfterMutation('Customer updated');
      } else {
        await api.customers.create(payload);
        await refreshAfterMutation('Customer added to directory');
      }
      setCustomerModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to save customer');
    }
  };

  const handleDeleteCustomer = async (id: number) => {
    try {
      await api.customers.delete(id);
      await refreshAfterMutation('Customer deleted');
    } catch (err: any) {
      addToast('error', err?.message || 'Cannot delete customer');
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = leadForm.title.trim() || leadForm.companyName.trim() || leadForm.contactPerson.trim();
    if (!title) {
      addToast('error', 'Lead title or company name is required');
      return;
    }
    try {
      await api.leads.create({
        ...leadForm,
        title,
        branchId: Number(leadForm.branchId) || data.branches[0]?.id || 1,
        status: 'NEW',
      });
      await refreshAfterMutation('Lead captured in CRM pipeline');
      setLeadModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to create lead');
    }
  };

  const handleLeadStatusChange = async (leadId: number, status: LeadStatus) => {
    try {
      await api.leads.update(leadId, { status });
      await refreshAfterMutation(`Lead status updated to ${status.replace(/_/g, ' ')}`);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to update lead status');
    }
  };

  const handleConvertLead = async (lead: Lead) => {
    try {
      const res = await api.leads.convert(lead.id);
      await refreshAfterMutation(
        !res.createdNew
          ? `Lead linked to existing customer "${res.customer.name}" (no duplicate created)`
          : `Lead converted to new customer "${res.customer.name}"`
      );
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to convert lead');
    }
  };

  const customerColumns: DataTableColumn<Customer>[] = [
    {
      key: 'name',
      header: 'Customer',
      sortable: true,
      alwaysVisible: true,
      render: (c) => (
        <div>
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{c.name}</div>
          <div className="text-[11px] text-[#636B76] flex items-center gap-1.5">
            <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F3F5F6] dark:bg-[#272C33]">
              {c.customerType}
            </span>
            <span>{c.city}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'contactPerson',
      header: 'Contact',
      render: (c) => (
        <div className="text-xs">
          <div className="font-medium text-[#14161A] dark:text-[#F2F4F5]">{c.contactPerson || '—'}</div>
          <div className="text-[11px] text-[#636B76]">{c.phone}</div>
        </div>
      ),
    },
    {
      key: 'ntn',
      header: 'NTN / STRN',
      render: (c) => (
        <div className="font-mono text-[11px]">
          <div>{c.ntn || '—'}</div>
          {c.strn && <div className="text-[#636B76]">{c.strn}</div>}
        </div>
      ),
    },
    {
      key: 'invoiced',
      header: 'Invoiced',
      align: 'right',
      sortable: true,
      sortValue: (c) => customerSummaries.get(c.id)?.invoiced || 0,
      render: (c) => (
        <span className="font-mono font-semibold text-[#14161A] dark:text-[#F2F4F5]">
          {formatPKR(customerSummaries.get(c.id)?.invoiced || 0, currency)}
        </span>
      ),
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      sortable: true,
      sortValue: (c) => customerSummaries.get(c.id)?.outstanding || 0,
      render: (c) => {
        const out = customerSummaries.get(c.id)?.outstanding || 0;
        return (
          <span
            className={`font-mono font-bold ${
              out > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatPKR(out, currency)}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      alwaysVisible: true,
      render: (c) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setDetailCustomer(c)}
            title="Customer Financial Profile"
            className="p-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#272C33] hover:bg-[#D4F56B] hover:text-[#14161A] transition cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openEditCustomer(c)}
                title="Edit Customer"
                className="p-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#272C33] hover:bg-[#E3E6E8] dark:hover:bg-[#373E47] transition cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <ConfirmDeleteButton
                onConfirm={() => handleDeleteCustomer(c.id)}
                ariaLabel={`Delete ${c.name}`}
              />
            </>
          )}
        </div>
      ),
    },
  ];

  const leadColumns: DataTableColumn<Lead>[] = [
    {
      key: 'title',
      header: 'Lead / Company',
      sortable: true,
      alwaysVisible: true,
      render: (l) => (
        <div>
          <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{l.companyName || l.title}</div>
          <div className="text-[11px] text-[#636B76]">
            {l.contactPerson || l.title} · {l.phone}
          </div>
        </div>
      ),
    },
    {
      key: 'requirementDetails',
      header: 'Machinery Inquiry',
      render: (l) => (
        <span className="font-medium text-[#14161A] dark:text-[#F2F4F5]">
          {l.requirementDetails || l.title || '—'}
        </span>
      ),
    },
    {
      key: 'branchId',
      header: 'Branch',
      render: (l) => <span>{data.branches.find((b) => b.id === l.branchId)?.name || '—'}</span>,
    },
    {
      key: 'followUpDate',
      header: 'Follow-Up',
      sortable: true,
      render: (l) => <span className="font-mono">{l.followUpDate || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Pipeline Stage',
      render: (l) =>
        canManage ? (
          <select
            value={l.status}
            onChange={(e) => handleLeadStatusChange(l.id, e.target.value as LeadStatus)}
            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F3F5F6] dark:bg-[#272C33] border border-[#E3E6E8] dark:border-[#373E47] text-[#14161A] dark:text-[#F2F4F5]"
          >
            {LEAD_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        ) : (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#F3F5F6] dark:bg-[#272C33]">
            {l.status.replace(/_/g, ' ')}
          </span>
        ),
    },
    {
      key: 'actions',
      header: 'Convert',
      align: 'right',
      alwaysVisible: true,
      render: (l) =>
        l.convertedCustomerId ? (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Converted
          </span>
        ) : canManage ? (
          <button
            type="button"
            onClick={() => handleConvertLead(l)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] text-[11px] font-bold cursor-pointer"
          >
            <ArrowRightCircle className="w-3.5 h-3.5" />
            Convert to Customer
          </button>
        ) : (
          <span className="text-[11px] text-[#636B76]">View only</span>
        ),
    },
  ];

  const detailMetrics = detailCustomer ? customerSummaries.get(detailCustomer.id) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-[-0.02em] text-[#14161A] dark:text-[#F2F4F5]">
            CRM &amp; Customer Management
          </h1>
          <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-0.5">
            Centralized industrial buyer directory, financial ledgers, and lead conversion pipeline
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35]">
            <button
              type="button"
              onClick={() => setSubTab('customers')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                subTab === 'customers' ? 'bg-[#D4F56B] text-[#14161A]' : 'text-[#636B76]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Customers ({data.customers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('leads')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                subTab === 'leads' ? 'bg-[#D4F56B] text-[#14161A]' : 'text-[#636B76]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Leads ({filteredLeads.length})
            </button>
          </div>

          {canManage && (
            <AppleBubbleButton
              type="button"
              onClick={subTab === 'customers' ? openNewCustomer : () => setLeadModalOpen(true)}
              className="h-10 px-4 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{subTab === 'customers' ? 'Add Customer' : 'Add Lead'}</span>
            </AppleBubbleButton>
          )}
        </div>
      </div>

      {subTab === 'customers' ? (
        <DataTable
          tableId="taiho-customers"
          data={data.customers}
          columns={customerColumns}
          keyExtractor={(c) => c.id}
          searchPlaceholder="Search customer, contact, NTN, city..."
          onRowClick={(c) => setDetailCustomer(c)}
          mobileCardTitle={(c) => c.name}
          mobileCardSubtitle={(c) => `${c.contactPerson || '—'} · ${c.phone}`}
        />
      ) : (
        <DataTable
          tableId="taiho-leads"
          data={filteredLeads}
          columns={leadColumns}
          keyExtractor={(l) => l.id}
          searchPlaceholder="Search lead, company, inquiry..."
          filters={[
            {
              key: 'status',
              label: 'Stage',
              value: statusFilter,
              onChange: setStatusFilter,
              options: [
                { value: 'all', label: 'All Stages' },
                ...LEAD_STATUSES.map((s) => ({
                  value: s,
                  label: s.replace(/_/g, ' '),
                })),
              ],
            },
          ]}
          mobileCardTitle={(l) => l.companyName || l.title}
          mobileCardSubtitle={(l) => `${l.requirementDetails || 'Inquiry'} · ${l.phone}`}
        />
      )}

      {/* CUSTOMER CREATE / EDIT MODAL */}
      <Modal
        isOpen={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title={editingCustomer ? 'Edit Customer Profile' : 'New Customer'}
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Customer / Company Name *</label>
              <input
                type="text"
                required
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Account Type</label>
              <select
                value={custForm.customerType}
                onChange={(e) =>
                  setCustForm({
                    ...custForm,
                    customerType: e.target.value as 'COMPANY' | 'INDIVIDUAL',
                  })
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              >
                <option value="COMPANY">Company / Mill / Factory</option>
                <option value="INDIVIDUAL">Individual Buyer</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Contact Person</label>
              <input
                type="text"
                value={custForm.contactPerson}
                onChange={(e) => setCustForm({ ...custForm, contactPerson: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Phone</label>
              <input
                type="text"
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Email</label>
              <input
                type="email"
                value={custForm.email}
                onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">City</label>
              <input
                type="text"
                value={custForm.city}
                onChange={(e) => setCustForm({ ...custForm, city: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">NTN (Optional)</label>
              <input
                type="text"
                value={custForm.ntn}
                onChange={(e) => setCustForm({ ...custForm, ntn: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">STRN (Optional)</label>
              <input
                type="text"
                value={custForm.strn}
                onChange={(e) => setCustForm({ ...custForm, strn: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Billing Address</label>
              <textarea
                rows={2}
                value={custForm.billingAddress}
                onChange={(e) => setCustForm({ ...custForm, billingAddress: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Delivery / Plant Address</label>
              <textarea
                rows={2}
                value={custForm.deliveryAddress}
                onChange={(e) => setCustForm({ ...custForm, deliveryAddress: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Document Attachment Label (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Signed NTN Certificate"
                value={custForm.attachmentLabel}
                onChange={(e) => setCustForm({ ...custForm, attachmentLabel: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Attachment Link / Reference</label>
              <input
                type="text"
                placeholder="https://... or File Ref #"
                value={custForm.attachmentUrl}
                onChange={(e) => setCustForm({ ...custForm, attachmentUrl: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Notes</label>
            <textarea
              rows={2}
              value={custForm.notes}
              onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCustomerModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] font-bold cursor-pointer"
            >
              {editingCustomer ? 'Save Changes' : 'Create Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* LEAD CREATE MODAL */}
      <Modal
        isOpen={leadModalOpen}
        onClose={() => setLeadModalOpen(false)}
        title="Capture New Sales Lead / Inquiry"
        maxWidth="xl"
      >
        <form onSubmit={handleCreateLead} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Inquiry Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Rice Mill Sorter Upgrade"
                value={leadForm.title}
                onChange={(e) => setLeadForm({ ...leadForm, title: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Company / Mill Name</label>
              <input
                type="text"
                value={leadForm.companyName}
                onChange={(e) => setLeadForm({ ...leadForm, companyName: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Contact Person</label>
              <input
                type="text"
                value={leadForm.contactPerson}
                onChange={(e) => setLeadForm({ ...leadForm, contactPerson: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Phone</label>
              <input
                type="text"
                value={leadForm.phone}
                onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Branch</label>
              <select
                value={leadForm.branchId}
                onChange={(e) => setLeadForm({ ...leadForm, branchId: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              >
                {data.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <DatePicker
              label="Follow-Up Date"
              value={leadForm.followUpDate}
              onChange={(val) => setLeadForm({ ...leadForm, followUpDate: val })}
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Machinery Requirement Details</label>
            <input
              type="text"
              placeholder="e.g. Taiho 6-Chute Color Sorter + Screw Compressor"
              value={leadForm.requirementDetails}
              onChange={(e) => setLeadForm({ ...leadForm, requirementDetails: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLeadModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] font-bold cursor-pointer"
            >
              Save Lead
            </button>
          </div>
        </form>
      </Modal>

      {/* CUSTOMER DETAIL & FINANCIAL LEDGER MODAL */}
      <Modal
        isOpen={Boolean(detailCustomer)}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer ? `${detailCustomer.name} — Financial Summary` : ''}
        maxWidth="2xl"
      >
        {detailCustomer && detailMetrics && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-2xl bg-[#C9C3F5] text-[#14161A]">
                <div className="text-[10px] font-bold uppercase opacity-75">Total Orders</div>
                <div className="mt-1 font-mono font-extrabold text-sm">
                  {formatPKR(detailMetrics.totalSales, currency)}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#A9C8FA] text-[#14161A]">
                <div className="text-[10px] font-bold uppercase opacity-75">Invoiced</div>
                <div className="mt-1 font-mono font-extrabold text-sm">
                  {formatPKR(detailMetrics.invoiced, currency)}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#92E2B3] text-[#14161A]">
                <div className="text-[10px] font-bold uppercase opacity-75">Paid</div>
                <div className="mt-1 font-mono font-extrabold text-sm">
                  {formatPKR(detailMetrics.paid, currency)}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F6E7A1] text-[#14161A]">
                <div className="text-[10px] font-bold uppercase opacity-75">Outstanding</div>
                <div className="mt-1 font-mono font-extrabold text-sm">
                  {formatPKR(detailMetrics.outstanding, currency)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#20242A] border border-[#E3E6E8] dark:border-[#2A2F35]">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Building className="w-3.5 h-3.5 text-[#17807D]" />
                  <span>{detailCustomer.contactPerson || 'Primary Contact'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[#636B76]">
                  <Phone className="w-3.5 h-3.5" />
                  <span>{detailCustomer.phone || '—'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[#636B76]">
                  <Mail className="w-3.5 h-3.5" />
                  <span>{detailCustomer.email || '—'}</span>
                </div>
              </div>
              <div className="space-y-1 text-[#636B76]">
                <div><strong className="text-[#14161A] dark:text-white">Billing:</strong> {detailCustomer.billingAddress || '—'}</div>
                <div><strong className="text-[#14161A] dark:text-white">Delivery:</strong> {detailCustomer.deliveryAddress || '—'}</div>
                <div><strong className="text-[#14161A] dark:text-white">NTN / STRN:</strong> {detailCustomer.ntn || '—'} / {detailCustomer.strn || '—'}</div>
              </div>
            </div>

            {detailCustomer.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {detailCustomer.attachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3F5F6] dark:bg-[#272C33] text-[11px] font-semibold"
                  >
                    <Paperclip className="w-3 h-3" />
                    {att.name}
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl border border-[#E3E6E8] dark:border-[#2A2F35]">
                <div className="font-bold mb-2">Quotations &amp; Orders</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {data.quotations
                    .filter((q) => q.customerId === detailCustomer.id)
                    .map((q) => {
                      const latest = q.versions.find((v) => v.versionNumber === q.currentVersionNumber);
                      return (
                        <div key={q.id} className="flex justify-between">
                          <span className="font-mono">{q.quotationNumber} (v{q.currentVersionNumber})</span>
                          <span className="font-mono font-semibold">{formatPKR(latest?.grandTotal || 0, currency)}</span>
                        </div>
                      );
                    })}
                  {data.salesOrders
                    .filter((o) => o.customerId === detailCustomer.id)
                    .map((o) => (
                      <div key={o.id} className="flex justify-between text-[#17807D] dark:text-[#D4F56B]">
                        <span className="font-mono">{o.orderNumber} ({o.status})</span>
                        <span className="font-mono font-semibold">{formatPKR(o.grandTotal, currency)}</span>
                      </div>
                    ))}
                </div>
              </div>
              <div className="p-3 rounded-2xl border border-[#E3E6E8] dark:border-[#2A2F35]">
                <div className="font-bold mb-2">Payments History</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {data.payments
                    .filter((p) => p.customerId === detailCustomer.id && !p.isVoided)
                    .map((p) => (
                      <div key={p.id} className="flex justify-between">
                        <span className="font-mono">{p.receiptNumber} · {p.paymentDate}</span>
                        <span className="font-mono font-bold text-emerald-600">
                          {formatPKR(p.amount, currency)}
                        </span>
                      </div>
                    ))}
                  {data.payments.filter((p) => p.customerId === detailCustomer.id && !p.isVoided).length === 0 && (
                    <div className="text-[#636B76]">No payments recorded yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Plus, Cog, Tags, Pencil, Trash2, Lock } from 'lucide-react';
import { useAppStore } from '../store/useAppStore.ts';
import { AuthUser, Product, ProductSpec } from '../types/index.ts';
import { api } from '../services/api.ts';
import { DataTable, DataTableColumn } from '../components/common/DataTable.tsx';
import { Modal } from '../components/common/Modal.tsx';
import { ConfirmDeleteButton } from '../components/common/ConfirmDeleteButton.tsx';
import { AppleBubbleButton } from '../components/common/AppleBubbleButton.tsx';
import { formatPKR } from '../utils/formatters.ts';
import { hasAnyPermission, hasPermission } from '../utils/rbac.ts';

interface ProductsPageProps {
  currentUser: AuthUser;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({ currentUser }) => {
  const { data, refreshAfterMutation, addToast } = useAppStore();
  const [subTab, setSubTab] = useState<'catalog' | 'taxonomy'>('catalog');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const canManage = hasPermission(currentUser, 'products.manage');
  const canViewCost = hasAnyPermission(currentUser, ['purchases.view', 'settings.manage']);
  const currency = data.settings.currencySymbol || 'Rs.';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    categoryId: data.categories[0]?.id || 0,
    brandId: data.brands[0]?.id || 0,
    modelNumber: '',
    description: '',
    unit: 'Unit',
    purchasePrice: 0,
    sellingPrice: 0,
    warrantyMonths: 12,
    isService: false,
    specifications: [] as ProductSpec[],
  });

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategorySpecs, setNewCategorySpecs] = useState('Capacity, Power, Voltage, Weight');
  const [newBrandName, setNewBrandName] = useState('');

  const filteredProducts = useMemo(() => {
    return data.products.filter((p) => {
      if (!p.isActive) return false;
      if (categoryFilter !== 'all' && String(p.categoryId) !== categoryFilter) return false;
      return true;
    });
  }, [data.products, categoryFilter]);

  const openNewProduct = () => {
    setEditing(null);
    const firstCat = data.categories[0];
    const defaultSpecs: ProductSpec[] = (
      firstCat?.defaultSpecKeys || ['Capacity', 'Power', 'Voltage']
    ).map((key) => ({ key, value: '' }));
    setForm({
      name: '',
      sku: '',
      categoryId: firstCat?.id || 0,
      brandId: data.brands[0]?.id || 0,
      modelNumber: '',
      description: '',
      unit: 'Unit',
      purchasePrice: 0,
      sellingPrice: 0,
      warrantyMonths: 12,
      isService: false,
      specifications: defaultSpecs,
    });
    setModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      categoryId: p.categoryId || 0,
      brandId: p.brandId || 0,
      modelNumber: p.modelNumber,
      description: p.description,
      unit: p.unit,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      warrantyMonths: p.warrantyMonths,
      isService: p.isService,
      specifications: p.specifications.length ? [...p.specifications] : [{ key: '', value: '' }],
    });
    setModalOpen(true);
  };

  const applyCategoryTemplate = (catId: number) => {
    const cat = data.categories.find((c) => c.id === catId);
    setForm((prev) => ({
      ...prev,
      categoryId: catId,
      specifications:
        cat && cat.defaultSpecKeys.length > 0 && prev.specifications.every((s) => !s.value.trim())
          ? cat.defaultSpecKeys.map((k) => ({ key: k, value: '' }))
          : prev.specifications,
    }));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.sku.trim()) {
      addToast('error', 'Machinery name and SKU are required');
      return;
    }
    try {
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim(),
        categoryId: form.categoryId || null,
        brandId: form.brandId || null,
        modelNumber: form.modelNumber.trim(),
        description: form.description.trim(),
        unit: form.unit || 'Unit',
        purchasePrice: Number(form.purchasePrice) || 0,
        sellingPrice: Number(form.sellingPrice) || 0,
        warrantyMonths: Number(form.warrantyMonths) || 0,
        isService: form.isService,
        specifications: form.specifications.filter((s) => s.key.trim() && s.value.trim()),
        isActive: true,
      };
      if (editing) {
        await api.products.update(editing.id, payload);
        await refreshAfterMutation('Machinery catalog item updated');
      } else {
        await api.products.create(payload);
        await refreshAfterMutation('Machinery item added to catalog');
      }
      setModalOpen(false);
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to save product');
    }
  };

  const handleArchiveProduct = async (id: number) => {
    try {
      await api.products.update(id, { isActive: false });
      await refreshAfterMutation('Product archived');
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to archive product');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await api.products.createCategory({
        name: newCategoryName.trim(),
        defaultSpecKeys: newCategorySpecs
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setNewCategoryName('');
      await refreshAfterMutation('Category added');
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to add category');
    }
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBrandName.trim()) return;
    try {
      await api.products.createBrand({ name: newBrandName.trim() });
      setNewBrandName('');
      await refreshAfterMutation('Brand added');
    } catch (err: any) {
      addToast('error', err?.message || 'Failed to add brand');
    }
  };

  const columns: DataTableColumn<Product>[] = [
    {
      key: 'name',
      header: 'Machinery / Service',
      sortable: true,
      alwaysVisible: true,
      render: (p) => {
        const cat = data.categories.find((c) => c.id === p.categoryId)?.name || p.categoryName;
        const brand = data.brands.find((b) => b.id === p.brandId)?.name || p.brandName;
        return (
          <div>
            <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{p.name}</div>
            <div className="text-[11px] text-[#636B76] flex flex-wrap items-center gap-1.5 mt-0.5">
              <span className="font-mono">{p.sku}</span>
              {brand && <span>· {brand}</span>}
              {cat && <span>· {cat}</span>}
              {p.isService && (
                <span className="px-1.5 py-0.5 rounded bg-[#A9C8FA]/40 text-[#14161A] dark:text-[#A9C8FA] text-[10px] font-bold">
                  SERVICE
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'specifications',
      header: 'Technical Specifications',
      render: (p) => (
        <div className="flex flex-wrap gap-1 max-w-xs">
          {p.specifications.slice(0, 4).map((s, idx) => (
            <span
              key={idx}
              className="px-2 py-0.5 rounded-md bg-[#F3F5F6] dark:bg-[#272C33] text-[10px] font-medium text-[#14161A] dark:text-[#E3E6E8]"
            >
              {s.key}: <strong>{s.value}</strong>
            </span>
          ))}
          {p.specifications.length === 0 && <span className="text-[#636B76]">—</span>}
        </div>
      ),
    },
    {
      key: 'warrantyMonths',
      header: 'Warranty',
      align: 'center',
      render: (p) => (
        <span className="font-mono text-xs">
          {p.warrantyMonths > 0 ? `${p.warrantyMonths} mo` : 'N/A'}
        </span>
      ),
    },
    ...(canViewCost
      ? [
          {
            key: 'purchasePrice',
            header: 'Internal Cost',
            align: 'right' as const,
            sortable: true,
            render: (p: Product) => (
              <span
                title="Internal Purchase Cost — never printed on customer PDFs"
                className="font-mono text-xs text-[#636B76] inline-flex items-center gap-1"
              >
                <Lock className="w-3 h-3 opacity-60" />
                {formatPKR(p.purchasePrice, currency)}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      align: 'right',
      sortable: true,
      render: (p) => (
        <span className="font-mono font-bold text-[#14161A] dark:text-[#F2F4F5]">
          {formatPKR(p.sellingPrice, currency)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      alwaysVisible: true,
      render: (p) =>
        canManage ? (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => openEditProduct(p)}
              className="p-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#272C33] hover:bg-[#D4F56B] hover:text-[#14161A] cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <ConfirmDeleteButton onConfirm={() => handleArchiveProduct(p.id)} ariaLabel={`Archive ${p.name}`} />
          </div>
        ) : (
          <span className="text-[11px] text-[#636B76]">View only</span>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-[-0.02em] text-[#14161A] dark:text-[#F2F4F5]">
            Products &amp; Industrial Machinery
          </h1>
          <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-0.5">
            Flexible key-value technical specifications, warranty terms, and internal cost separation
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-full bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35]">
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                subTab === 'catalog' ? 'bg-[#D4F56B] text-[#14161A]' : 'text-[#636B76]'
              }`}
            >
              <Cog className="w-3.5 h-3.5" />
              Catalog ({filteredProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('taxonomy')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                subTab === 'taxonomy' ? 'bg-[#D4F56B] text-[#14161A]' : 'text-[#636B76]'
              }`}
            >
              <Tags className="w-3.5 h-3.5" />
              Categories &amp; Brands
            </button>
          </div>

          {canManage && subTab === 'catalog' && (
            <AppleBubbleButton
              type="button"
              onClick={openNewProduct}
              className="h-10 px-4 rounded-full bg-[#D4F56B] hover:bg-[#C9EE55] text-[#14161A] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Add Machinery</span>
            </AppleBubbleButton>
          )}
        </div>
      </div>

      {subTab === 'catalog' ? (
        <DataTable
          tableId="taiho-products"
          data={filteredProducts}
          columns={columns}
          keyExtractor={(p) => p.id}
          searchPlaceholder="Search machine name, SKU, model, spec..."
          filters={[
            {
              key: 'category',
              label: 'Category',
              value: categoryFilter,
              onChange: setCategoryFilter,
              options: [
                { value: 'all', label: 'All Categories' },
                ...data.categories.map((c) => ({ value: String(c.id), label: c.name })),
              ],
            },
          ]}
          mobileCardTitle={(p) => p.name}
          mobileCardSubtitle={(p) => `${p.sku} · ${formatPKR(p.sellingPrice, currency)}`}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] rounded-[22px] p-5 space-y-4">
            <h2 className="text-sm font-bold">Machinery Categories &amp; Spec Templates</h2>
            {canManage && (
              <form onSubmit={handleCreateCategory} className="space-y-2.5 text-xs">
                <input
                  type="text"
                  placeholder="Category Name (e.g. Color Sorters)"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
                />
                <input
                  type="text"
                  placeholder="Comma-separated spec keys (Capacity, Power, Voltage)"
                  value={newCategorySpecs}
                  onChange={(e) => setNewCategorySpecs(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full bg-[#D4F56B] text-[#14161A] font-bold cursor-pointer"
                >
                  + Add Category
                </button>
              </form>
            )}
            <div className="divide-y divide-[#E3E6E8] dark:divide-[#2A2F35] text-xs">
              {data.categories.map((c) => (
                <div key={c.id} className="py-2.5">
                  <div className="font-bold text-[#14161A] dark:text-[#F2F4F5]">{c.name}</div>
                  <div className="text-[11px] text-[#636B76] mt-0.5">
                    Templates: {c.defaultSpecKeys.join(', ') || 'None'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] rounded-[22px] p-5 space-y-4">
            <h2 className="text-sm font-bold">Equipment Brands / Manufacturers</h2>
            {canManage && (
              <form onSubmit={handleCreateBrand} className="flex gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Brand Name (e.g. Taiho, Kaeser)"
                  value={newBrandName}
                  onChange={(e) => setNewBrandName(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full bg-[#D4F56B] text-[#14161A] font-bold cursor-pointer"
                >
                  + Add
                </button>
              </form>
            )}
            <div className="flex flex-wrap gap-2">
              {data.brands.map((b) => (
                <span
                  key={b.id}
                  className="px-3 py-1.5 rounded-full bg-[#F3F5F6] dark:bg-[#272C33] text-xs font-bold"
                >
                  {b.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT CREATE / EDIT MODAL */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Machinery / Service' : 'Add Machinery / Service'}
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Product / Machinery Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">SKU / Part Code *</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select
                value={form.categoryId}
                onChange={(e) => applyCategoryTemplate(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              >
                <option value={0}>Select Category</option>
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Brand</label>
              <select
                value={form.brandId}
                onChange={(e) => setForm({ ...form, brandId: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              >
                <option value={0}>Select Brand</option>
                {data.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Model Number</label>
              <input
                type="text"
                value={form.modelNumber}
                onChange={(e) => setForm({ ...form, modelNumber: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Unit</label>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              >
                {data.settings.productUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Purchase Cost (Internal Only)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Selling Price ({currency})</label>
              <input
                type="number"
                min="0"
                step="any"
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Warranty Period (Months)</label>
              <input
                type="number"
                min="0"
                value={form.warrantyMonths}
                onChange={(e) => setForm({ ...form, warrantyMonths: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                id="is-service-check"
                type="checkbox"
                checked={form.isService}
                onChange={(e) => setForm({ ...form, isService: e.target.checked })}
                className="w-4 h-4 accent-[#17807D]"
              />
              <label htmlFor="is-service-check" className="font-semibold">
                Non-stock Service Item (e.g. Installation / Maintenance)
              </label>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#20242A] border border-[#E3E6E8] dark:border-[#2A2F35] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold">Technical Specifications (Key-Value)</span>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    specifications: [...form.specifications, { key: '', value: '' }],
                  })
                }
                className="px-2.5 py-1 rounded-full bg-[#D4F56B] text-[#14161A] font-bold text-[11px] cursor-pointer"
              >
                + Add Spec Field
              </button>
            </div>
            {form.specifications.map((spec, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Spec Name (e.g. Voltage)"
                  value={spec.key}
                  onChange={(e) => {
                    const next = [...form.specifications];
                    next[idx] = { ...next[idx], key: e.target.value };
                    setForm({ ...form, specifications: next });
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35]"
                />
                <input
                  type="text"
                  placeholder="Value (e.g. 380V / 50Hz)"
                  value={spec.value}
                  onChange={(e) => {
                    const next = [...form.specifications];
                    next[idx] = { ...next[idx], value: e.target.value };
                    setForm({ ...form, specifications: next });
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      specifications: form.specifications.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label className="block font-semibold mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#F3F5F6] dark:bg-[#1F2328] border border-[#E3E6E8] dark:border-[#2A2F35]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-full border border-[#E3E6E8] dark:border-[#2A2F35] font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[#D4F56B] text-[#14161A] font-bold cursor-pointer"
            >
              {editing ? 'Update Item' : 'Save Machinery'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

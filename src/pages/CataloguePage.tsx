import React, { useEffect, useState } from 'react';
import { Edit2, Package, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  SkeletonRows,
} from '../components/common/CommonUI';
import { LineInput, LineSearch, LineSelect, LineTextarea } from '../components/form/LineFields';
import {
  apiRequest,
  cachedApiRequest,
  getCachedApiData,
  invalidateApiCache,
  triggerBackgroundSync,
} from '../lib/api';
import { formatMoney } from '../lib/money';
import type { CatalogueItemRecord } from '../types/index';

const EMPTY_FORM = {
  type: 'service' as 'product' | 'service',
  name: '',
  description: '',
  unit: 'lot',
  rate: '0',
  taxPercent: '18',
  hsnSac: '',
  active: true,
};

export const CataloguePage: React.FC = () => {
  const [items, setItems] = useState<CatalogueItemRecord[]>(
    () => getCachedApiData<CatalogueItemRecord[]>('/api/catalogue') || [],
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedApiData('/api/catalogue'));
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CatalogueItemRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchItems = async (force = false) => {
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const url = `/api/catalogue${qs}`;
    const hasCached = !force && Boolean(getCachedApiData(url));
    if (!hasCached) setLoading(true);
    try {
      await cachedApiRequest<CatalogueItemRecord[]>(url, {
        force,
        onData: (data) => {
          setItems(data);
          setLoading(false);
        },
      });
    } catch (err) {
      if (!hasCached) {
        toast.error(err instanceof Error ? err.message : 'Failed to load catalogue');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => fetchItems(), search.trim() ? 200 : 0);
    return () => clearTimeout(t);
  }, [search]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (it: CatalogueItemRecord) => {
    setEditingId(it.id);
    setForm({
      type: it.type,
      name: it.name,
      description: it.description,
      unit: it.unit,
      rate: String(it.rate),
      taxPercent: String(it.taxPercent),
      hsnSac: it.hsnSac,
      active: it.active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Item name is required');
      return;
    }
    setSaving(true);
    const payload = {
      type: form.type,
      name: form.name.trim(),
      description: form.description.trim(),
      unit: form.unit,
      rate: Number(form.rate) || 0,
      taxPercent: Number(form.taxPercent) || 0,
      hsnSac: form.hsnSac.trim(),
      active: form.active,
    };
    try {
      if (editingId) {
        await apiRequest(`/api/catalogue/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.success('Catalogue item updated');
      } else {
        await apiRequest('/api/catalogue', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.success('Catalogue item created');
      }
      setModalOpen(false);
      invalidateApiCache(['/api/catalogue']);
      void triggerBackgroundSync();
      fetchItems(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/catalogue/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Catalogue item deleted');
      setDeleteTarget(null);
      invalidateApiCache(['/api/catalogue']);
      void triggerBackgroundSync();
      fetchItems(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Catalogue</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Standardized products and services with HSN/SAC codes and GST rates.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Catalogue Item</span>
        </button>
      </div>

      <div className="max-w-md">
        <LineSearch
          value={search}
          onChange={setSearch}
          placeholder="Search products, services, or HSN/SAC..."
          ariaLabel="Search catalogue"
        />
      </div>

      <div className="rounded-2xl bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/60 overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={5} cols={5} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No catalogue items"
              description="Add recurring services or products for one-click insertion into quotations."
              actionLabel="Add Catalogue Item"
              onAction={openCreate}
              icon={<Package className="w-5 h-5" />}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse bg-white dark:bg-[hsl(var(--surface))]">
              <thead>
                <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4">Name & Description</th>
                  <th className="py-3 px-4">Type / SAC</th>
                  <th className="py-3 px-4">Unit</th>
                  <th className="py-3 px-4 text-right">GST</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]/70 text-sm bg-white dark:bg-[hsl(var(--surface))]">
                {items.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50/80 dark:hover:bg-[hsl(var(--background))]/50">
                    <td className="py-3 px-4">
                      <div className="font-semibold flex items-center gap-2">
                        <span>{it.name}</span>
                        {!it.active && (
                          <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
                            (Inactive)
                          </span>
                        )}
                      </div>
                      {it.description && (
                        <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5 max-w-md">
                          {it.description}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize">
                      <div>{it.type}</div>
                      {it.hsnSac && (
                        <div className="font-mono-num text-[hsl(var(--muted-foreground))]">
                          {it.hsnSac}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[hsl(var(--muted-foreground))]">
                      {it.unit}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-mono-num">
                      {it.taxPercent}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                      {formatMoney(it.rate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(it)}
                          aria-label={`Edit ${it.name}`}
                          className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(it)}
                          aria-label={`Delete ${it.name}`}
                          className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Catalogue Item' : 'New Catalogue Item'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <LineInput
                label="Item / Service Name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <LineSelect
              label="Type"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as 'product' | 'service' })}
              options={[
                { value: 'service', label: 'Service' },
                { value: 'product', label: 'Product' },
              ]}
            />
          </div>

          <LineTextarea
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={2}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <LineSelect
              label="Unit"
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              options={[
                { value: 'lot', label: 'lot' },
                { value: 'nos', label: 'nos' },
                { value: 'hrs', label: 'hrs' },
                { value: 'days', label: 'days' },
                { value: 'months', label: 'months' },
                { value: 'pcs', label: 'pcs' },
              ]}
            />
            <LineInput
              label="Rate"
              type="number"
              step="0.01"
              prefixText="₹"
              value={form.rate}
              onChange={(e) => setForm({ ...form, rate: e.target.value })}
              rightAlign
              mono
            />
            <LineInput
              label="GST %"
              type="number"
              step="0.5"
              value={form.taxPercent}
              onChange={(e) => setForm({ ...form, taxPercent: e.target.value })}
              rightAlign
              mono
            />
            <LineInput
              label="HSN / SAC"
              value={form.hsnSac}
              onChange={(e) => setForm({ ...form, hsnSac: e.target.value })}
              mono
            />
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="accent-[hsl(var(--primary))]"
            />
            <span>Active (available for quick-insert in quotations)</span>
          </label>

          <div className="flex justify-end gap-3 pt-3 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              {saving ? 'Saving...' : editingId ? 'Update Item' : 'Create Item'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Catalogue Item"
        message={`Remove "${deleteTarget?.name}" from catalogue? Existing quotations are unaffected.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </div>
  );
};

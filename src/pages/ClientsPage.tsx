import React, { useEffect, useState } from 'react';
import { Edit2, Eye, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  SkeletonRows,
} from '../components/common/CommonUI';
import { LineInput, LineSearch, LineSelect, LineTextarea } from '../components/form/LineFields';
import {
  ApiError,
  apiRequest,
  cachedApiRequest,
  getCachedApiData,
  invalidateApiCache,
  prefetchRouteData,
  triggerBackgroundSync,
} from '../lib/api';
import { INDIAN_STATES } from '../lib/indian-states';
import type { ClientRecord } from '../types/index';

interface ClientsPageProps {
  onNavigate: (path: string) => void;
}

const EMPTY_CLIENT_FORM = {
  name: '',
  contactPerson: '',
  email: '',
  mobile: '',
  address: '',
  gstin: '',
  state: 'Haryana',
  notes: '',
};

export const ClientsPage: React.FC<ClientsPageProps> = ({ onNavigate }) => {
  const initialClients = getCachedApiData<{ items: ClientRecord[]; total: number }>(
    '/api/clients?sort=recent&page=1&limit=20',
  );
  const [clients, setClients] = useState<ClientRecord[]>(() => initialClients?.items || []);
  const [total, setTotal] = useState<number>(() => initialClients?.total || 0);
  const [loading, setLoading] = useState<boolean>(() => !initialClients);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_CLIENT_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ClientRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchClients = async (force = false) => {
    const qs = new URLSearchParams();
    if (debouncedSearch) qs.set('search', debouncedSearch);
    if (stateFilter) qs.set('state', stateFilter);
    qs.set('sort', sort);
    qs.set('page', String(page));
    qs.set('limit', '20');
    const url = `/api/clients?${qs.toString()}`;
    const hasCached = !force && Boolean(getCachedApiData(url));
    if (!hasCached) setLoading(true);
    try {
      await cachedApiRequest<{ items: ClientRecord[]; total: number }>(url, {
        force,
        onData: (data) => {
          setClients(data.items);
          setTotal(data.total);
          setLoading(false);
        },
      });
    } catch (err) {
      if (!hasCached) {
        toast.error(err instanceof Error ? err.message : 'Failed to load clients');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, [debouncedSearch, stateFilter, sort, page]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_CLIENT_FORM);
    setFieldErrors({});
    setModalOpen(true);
  };

  const openEditModal = (c: ClientRecord) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      contactPerson: c.contactPerson,
      email: c.email,
      mobile: c.mobile,
      address: c.address,
      gstin: c.gstin,
      state: c.state,
      notes: c.notes,
    });
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    if (!form.name.trim()) {
      setFieldErrors({ name: 'Client / company name is required' });
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/clients/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        toast.success('Client updated');
      } else {
        await apiRequest('/api/clients', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        toast.success('Client added');
      }
      setModalOpen(false);
      invalidateApiCache(['/api/clients', '/api/dashboard/stats']);
      void triggerBackgroundSync();
      fetchClients(true);
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setFieldErrors(err.fields);
      }
      toast.error(err instanceof Error ? err.message : 'Could not save client');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ softDeleted: boolean }>(`/api/clients/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      toast.success(
        res.softDeleted
          ? 'Client archived (existing quotations preserved)'
          : 'Client deleted',
      );
      setDeleteTarget(null);
      invalidateApiCache(['/api/clients', '/api/dashboard/stats']);
      void triggerBackgroundSync();
      fetchClients(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete client');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clients</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Manage client billing profiles, GSTINs, and place-of-supply states.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Client</span>
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
        <div className="sm:col-span-2">
          <LineSearch
            value={search}
            onChange={setSearch}
            placeholder="Search by client name, contact, email, or mobile..."
            ariaLabel="Search clients"
          />
        </div>
        <LineSelect
          label="State"
          value={stateFilter}
          onChange={(e) => {
            setStateFilter(e.target.value);
            setPage(1);
          }}
          placeholder="All States"
          options={INDIAN_STATES.map((s) => ({ value: s.name, label: `${s.name} (${s.code})` }))}
        />
        <LineSelect
          label="Sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as 'recent' | 'name')}
          options={[
            { value: 'recent', label: 'Recently Added' },
            { value: 'name', label: 'Alphabetical (A–Z)' },
          ]}
        />
      </div>

      {/* Table / Cards */}
      <div className="rounded-2xl bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/60 overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={5} cols={5} />
          </div>
        ) : clients.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching clients"
              description={
                debouncedSearch || stateFilter
                  ? 'Try adjusting your search or state filter.'
                  : 'Add your first client to start building GST-compliant quotations.'
              }
              actionLabel="Add Client"
              onAction={openCreateModal}
              icon={<Users className="w-5 h-5" />}
            />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse bg-white dark:bg-[hsl(var(--surface))]">
                <thead>
                  <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Client / Company</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">State & GSTIN</th>
                    <th className="py-3 px-4 text-right">Quotes</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]/70 text-sm bg-white dark:bg-[hsl(var(--surface))]">
                  {clients.map((c) => (
                    <tr
                      key={c.id}
                      onMouseEnter={() => prefetchRouteData(`/clients/${c.id}`)}
                      className="hover:bg-slate-50/80 dark:hover:bg-[hsl(var(--background))]/50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/clients/${c.id}`)}
                          className="font-semibold text-[hsl(var(--foreground))] hover:text-[hsl(var(--primary-text))] text-left"
                        >
                          {c.name}
                        </button>
                        {c.contactPerson && (
                          <div className="text-xs text-[hsl(var(--muted-foreground))]">
                            Attn: {c.contactPerson}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="text-[hsl(var(--foreground))]">{c.email || '—'}</div>
                        <div className="text-[hsl(var(--muted-foreground))] font-mono-num">
                          {c.mobile || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="text-[hsl(var(--foreground))]">{c.state || '—'}</div>
                        <div className="font-mono-num text-[hsl(var(--muted-foreground))]">
                          {c.gstin || 'Unregistered'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-medium">
                        {c.quotationCount ?? 0}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/clients/${c.id}`)}
                            aria-label={`View ${c.name}`}
                            title="View client"
                            className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--primary-text))] transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            aria-label={`Edit ${c.name}`}
                            title="Edit client"
                            className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            aria-label={`Delete ${c.name}`}
                            title="Delete client"
                            className="p-1.5 text-[hsl(var(--muted-foreground))] hover:text-red-600 transition-colors"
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

            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-[hsl(var(--border))]">
              {clients.map((c) => (
                <div key={c.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/clients/${c.id}`)}
                      className="text-sm font-semibold text-left text-[hsl(var(--foreground))]"
                    >
                      {c.name}
                    </button>
                    <span className="text-xs font-mono-num text-[hsl(var(--muted-foreground))]">
                      {c.quotationCount ?? 0} quotes
                    </span>
                  </div>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {[c.contactPerson, c.state, c.mobile].filter(Boolean).join(' · ')}
                  </p>
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/clients/${c.id}`)}
                      className="text-xs font-medium text-[hsl(var(--primary-text))]"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="text-xs font-medium text-[hsl(var(--muted-foreground))]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      className="text-xs font-medium text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {total > 20 && (
        <div className="flex items-center justify-between text-xs text-[hsl(var(--muted-foreground))]">
          <span>
            Showing {(page - 1) * 20 + 1}–{Math.min(page * 20, total)} of {total} clients
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 border border-[hsl(var(--border))] rounded disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page * 20 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 border border-[hsl(var(--border))] rounded disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Client Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Client' : 'Add New Client'}
        subtitle="Billing details and GST state for place-of-supply calculations"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4" noValidate>
          <LineInput
            label="Client / Company Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Aravalli Precision Engineering Pvt. Ltd."
            error={fieldErrors.name}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <LineInput
              label="Contact Person"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              placeholder="e.g. Rohan Malhotra"
              error={fieldErrors.contactPerson}
            />
            <LineInput
              label="Mobile Number"
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              placeholder="+91 98112 44019"
              error={fieldErrors.mobile}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <LineInput
              label="Email Address"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="billing@company.in"
              error={fieldErrors.email}
            />
            <LineSelect
              label="State (Place of Supply)"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              placeholder="Select Indian state"
              options={INDIAN_STATES.map((s) => ({ value: s.name, label: `${s.name} (${s.code})` }))}
              error={fieldErrors.state}
            />
          </div>

          <LineInput
            label="GSTIN (Optional)"
            value={form.gstin}
            onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
            placeholder="15-character GSTIN e.g. 06AABCA4821K1Z4"
            mono
            error={fieldErrors.gstin}
          />

          <LineTextarea
            label="Billing Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Street, industrial area, city, PIN code"
            rows={2}
            error={fieldErrors.address}
          />

          <LineTextarea
            label="Internal Notes"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Billing preferences or special instructions (private)"
            rows={2}
            error={fieldErrors.notes}
          />

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Client'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Client"
        message={
          deleteTarget && (deleteTarget.quotationCount ?? 0) > 0
            ? `${deleteTarget.name} has ${deleteTarget.quotationCount} existing quotation(s). Deleting will archive this client while keeping historical quotations intact.`
            : `Are you sure you want to permanently remove ${deleteTarget?.name}?`
        }
        confirmLabel="Delete Client"
        destructive
        loading={deleting}
      />
    </div>
  );
};

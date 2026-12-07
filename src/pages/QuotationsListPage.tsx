import React, { useEffect, useState } from 'react';
import {
  Copy,
  Download,
  Edit2,
  Eye,
  FileText,
  MoreVertical,
  Plus,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ConfirmDialog,
  EmptyState,
  SkeletonRows,
  StatusIndicator,
} from '../components/common/CommonUI';
import { LineInput, LineSearch, LineSelect } from '../components/form/LineFields';
import {
  apiRequest,
  cachedApiRequest,
  downloadProtectedFile,
  getCachedApiData,
  invalidateApiCache,
  prefetchRouteData,
  setCachedApiData,
  triggerBackgroundSync,
} from '../lib/api';
import { QUOTATION_STATUSES, type QuotationStatus } from '../schemas/index';
import type { ClientRecord, QuotationRecord } from '../types/index';

interface QuotationsListPageProps {
  onNavigate: (path: string) => void;
}

export const QuotationsListPage: React.FC<QuotationsListPageProps> = ({ onNavigate }) => {
  const initialQs = 'page=1&limit=20';
  const initialCache = getCachedApiData<{ items: QuotationRecord[]; total: number }>(
    `/api/quotations?${initialQs}`,
  );
  const [quotations, setQuotations] = useState<QuotationRecord[]>(() => initialCache?.items || []);
  const [clients, setClients] = useState<ClientRecord[]>(
    () => getCachedApiData<{ items: ClientRecord[] }>('/api/clients?limit=100')?.items || [],
  );
  const [total, setTotal] = useState<number>(() => initialCache?.total || 0);
  const [loading, setLoading] = useState<boolean>(() => !initialCache);

  const [statusFilter, setStatusFilter] = useState<'all' | QuotationStatus>('all');
  const [clientFilter, setClientFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuotationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    cachedApiRequest<{ items: ClientRecord[] }>('/api/clients?limit=100', {
      onData: (d) => setClients(d.items),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-action-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const buildFilterQs = (includePagination = true) => {
    const qs = new URLSearchParams();
    if (statusFilter !== 'all') qs.set('status', statusFilter);
    if (clientFilter) qs.set('clientId', clientFilter);
    if (debouncedSearch) qs.set('search', debouncedSearch);
    if (fromDate) qs.set('from', fromDate);
    if (toDate) qs.set('to', toDate);
    if (includePagination) {
      qs.set('page', String(page));
      qs.set('limit', '20');
    }
    return qs.toString();
  };

  const fetchQuotations = async (force = false) => {
    const url = `/api/quotations?${buildFilterQs(true)}`;
    const hasCached = !force && Boolean(getCachedApiData(url));
    if (!hasCached) setLoading(true);
    try {
      await cachedApiRequest<{ items: QuotationRecord[]; total: number }>(url, {
        force,
        onData: (data) => {
          setQuotations(data.items);
          setTotal(data.total);
          setLoading(false);
        },
      });
    } catch (err) {
      if (!hasCached) {
        toast.error(err instanceof Error ? err.message : 'Failed to load quotations');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuotations();
  }, [statusFilter, clientFilter, debouncedSearch, fromDate, toDate, page]);

  const handleDuplicate = async (q: QuotationRecord) => {
    setOpenMenuId(null);
    try {
      const dup = await apiRequest<QuotationRecord>(`/api/quotations/${q.id}/duplicate`, {
        method: 'POST',
      });
      invalidateApiCache(['/api/quotations', '/api/dashboard/stats']);
      void triggerBackgroundSync([`/api/quotations/${dup.id}`]);
      toast.success(`Duplicated as ${dup.number}`);
      onNavigate(`/quotations/${dup.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to duplicate quotation');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      // Optimistically update current list & cache
      const nextItems = quotations.filter((item) => item.id !== target.id);
      const nextTotal = Math.max(0, total - 1);
      setQuotations(nextItems);
      setTotal(nextTotal);
      setCachedApiData(`/api/quotations?${buildFilterQs(true)}`, {
        items: nextItems,
        total: nextTotal,
      });

      await apiRequest(`/api/quotations/${target.id}`, { method: 'DELETE' });
      invalidateApiCache(['/api/quotations', '/api/dashboard/stats', '/api/clients']);
      void triggerBackgroundSync();
      toast.success(`Deleted ${target.number}`);
      setDeleteTarget(null);
      fetchQuotations(true);
    } catch (err) {
      fetchQuotations(true);
      toast.error(err instanceof Error ? err.message : 'Failed to delete quotation');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const qs = buildFilterQs(false);
      await downloadProtectedFile(
        `/api/export/quotations${qs ? `?${qs}` : ''}`,
        'av-quotations-export.csv',
      );
      toast.success('CSV exported');
    } catch {
      toast.error('Failed to export CSV');
    }
  };

  const renderActionsDropdown = (q: QuotationRecord) => {
    const isOpen = openMenuId === q.id;
    return (
      <div className="relative inline-block text-left" data-action-menu>
        <button
          type="button"
          onClick={() => setOpenMenuId(isOpen ? null : q.id)}
          aria-label={`Actions for ${q.number}`}
          aria-expanded={isOpen}
          className="p-2 rounded-xl text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--surface))] transition-colors"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {isOpen && (
          <div
            role="menu"
            aria-label={`Actions menu for ${q.number}`}
            className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-[hsl(var(--background))] border border-[hsl(var(--border))] py-1.5 z-40"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onNavigate(`/quotations/${q.id}`);
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left hover:bg-[hsl(var(--surface))] transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              <span>View Details</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onNavigate(`/quotations/${q.id}/edit`);
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left hover:bg-[hsl(var(--surface))] transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onNavigate(`/quotations/${q.id}/preview`);
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left hover:bg-[hsl(var(--surface))] transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              <span>Preview & Print</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                downloadProtectedFile(
                  `/api/quotations/${q.id}/pdf`,
                  `${q.number} - ${q.clientSnapshot.name}.pdf`,
                );
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left hover:bg-[hsl(var(--surface))] transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[hsl(var(--primary-text))]" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onNavigate(`/quotations/${q.id}?share=1`);
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left hover:bg-[hsl(var(--surface))] transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              <span>Share Link</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleDuplicate(q)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left hover:bg-[hsl(var(--surface))] transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
              <span>Duplicate</span>
            </button>
            <div className="my-1 border-t border-[hsl(var(--border))]/50" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setDeleteTarget(q);
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quotations</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Manage, filter, preview, and share client proposals.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/quotations/new')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Quotation</span>
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[hsl(var(--surface))] rounded-xl overflow-x-auto max-w-full">
        {(['all', ...QUOTATION_STATUSES] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => {
              setStatusFilter(st);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === st
                ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold'
                : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Search, Client, Date Range */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
        <div className="lg:col-span-2">
          <LineSearch
            value={search}
            onChange={setSearch}
            placeholder="Search number, project, or client..."
            ariaLabel="Search quotations"
          />
        </div>
        <LineSelect
          label="Client"
          value={clientFilter}
          onChange={(e) => {
            setClientFilter(e.target.value);
            setPage(1);
          }}
          placeholder="All Clients"
          options={clients.map((c) => ({ value: c.id, label: c.name }))}
        />
        <LineInput
          label="From Date"
          type="date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(1);
          }}
        />
        <LineInput
          label="To Date"
          type="date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {/* Quotations List */}
      <div className="rounded-2xl bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/60 overflow-visible">
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={6} cols={5} />
          </div>
        ) : quotations.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No quotations found"
              description="Adjust your filters or create a new quotation."
              actionLabel="Create New Quotation"
              onAction={() => onNavigate('/quotations/new')}
              icon={<FileText className="w-5 h-5" />}
            />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <table className="w-full text-left border-collapse bg-white dark:bg-[hsl(var(--surface))]">
                <thead>
                  <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-3.5 px-5 first:rounded-tl-2xl">Number & Date</th>
                    <th className="py-3.5 px-5">Client & Project</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5">Valid Until</th>
                    <th className="py-3.5 px-5 text-right last:rounded-tr-2xl">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]/45 text-sm bg-white dark:bg-[hsl(var(--surface))]">
                  {quotations.map((q) => (
                    <tr
                      key={q.id}
                      onMouseEnter={() => prefetchRouteData(`/quotations/${q.id}`)}
                      className="hover:bg-slate-50/80 dark:hover:bg-[hsl(var(--background))]/50 transition-colors"
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/quotations/${q.id}`)}
                          className="font-mono-num text-xs font-bold text-[hsl(var(--primary-text))] hover:underline"
                        >
                          {q.number}
                        </button>
                        <div className="text-[11px] text-[hsl(var(--muted-foreground))] font-mono-num">
                          {q.date}
                        </div>
                      </td>
                      <td className="py-3.5 px-5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/quotations/${q.id}`)}
                          className="font-semibold text-[hsl(var(--foreground))] hover:text-[hsl(var(--primary-text))] text-left block truncate max-w-[340px]"
                        >
                          {q.projectName}
                        </button>
                        <div className="text-xs text-[hsl(var(--muted-foreground))] truncate max-w-[340px]">
                          {q.clientSnapshot.name}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <StatusIndicator status={q.status} />
                      </td>
                      <td className="py-3.5 px-5 text-xs font-mono-num text-[hsl(var(--muted-foreground))] whitespace-nowrap">
                        {q.validUntil}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {renderActionsDropdown(q)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[hsl(var(--border))]/50">
              {quotations.map((q) => (
                <div key={q.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/quotations/${q.id}`)}
                        className="font-mono-num text-xs font-bold text-[hsl(var(--primary-text))]"
                      >
                        {q.number}
                      </button>
                      <StatusIndicator status={q.status} />
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/quotations/${q.id}`)}
                      className="text-sm font-semibold text-left block truncate max-w-[260px]"
                    >
                      {q.projectName}
                    </button>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] truncate max-w-[260px]">
                      {q.clientSnapshot.name} · Valid {q.validUntil}
                    </p>
                  </div>
                  {renderActionsDropdown(q)}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {total > 20 && (
        <div className="flex items-center justify-between text-xs text-[hsl(var(--muted-foreground))]">
          <span>
            Showing {(page - 1) * 20 + 1}–{Math.min(page * 20, total)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 bg-[hsl(var(--surface))] rounded-xl disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page * 20 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 bg-[hsl(var(--surface))] rounded-xl disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Quotation"
        message={`Are you sure you want to permanently delete quotation ${deleteTarget?.number}? This action cannot be undone.`}
        confirmLabel="Delete Quotation"
        destructive
        loading={deleting}
      />
    </div>
  );
};

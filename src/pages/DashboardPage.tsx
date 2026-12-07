import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Download,
  Edit2,
  Eye,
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
import {
  apiRequest,
  cachedApiRequest,
  downloadProtectedFile,
  getCachedApiData,
  invalidateApiCache,
  prefetchRouteData,
  triggerBackgroundSync,
} from '../lib/api';
import type { DashboardStatsData } from '../types/index';

interface DashboardPageProps {
  onNavigate: (path: string) => void;
  theme?: 'light' | 'dark';
}

type RecentQuotationRow = DashboardStatsData['recentQuotations'][number];

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const [stats, setStats] = useState<DashboardStatsData | null>(() =>
    getCachedApiData<DashboardStatsData>('/api/dashboard/stats'),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedApiData<DashboardStatsData>('/api/dashboard/stats'),
  );
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecentQuotationRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadStats = (force = false) => {
    const url = '/api/dashboard/stats';
    const hasCached = !force && Boolean(getCachedApiData<DashboardStatsData>(url));
    if (!hasCached) setLoading(true);

    return cachedApiRequest<DashboardStatsData>(url, {
      force,
      onData: (data) => {
        setStats(data);
        setLoading(false);
      },
    })
      .catch((err) => {
        if (!hasCached) {
          toast.error(err.message || 'Failed to load dashboard metrics');
        }
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    let active = true;
    const url = '/api/dashboard/stats';

    const hasCached = Boolean(getCachedApiData<DashboardStatsData>(url));
    if (!hasCached) setLoading(true);

    cachedApiRequest<DashboardStatsData>(url, {
      onData: (data) => {
        if (active) {
          setStats(data);
          setLoading(false);
        }
      },
    })
      .catch((err) => {
        if (active && !hasCached) {
          toast.error(err.message || 'Failed to load dashboard metrics');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-dashboard-action-menu]')) {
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
  }, [openMenuId]);

  const handleDuplicate = async (q: RecentQuotationRow) => {
    setOpenMenuId(null);
    try {
      const res = await apiRequest<{ id: string; number: string }>(`/api/quotations/${q.id}/duplicate`, {
        method: 'POST',
      });
      invalidateApiCache(['/api/quotations', '/api/dashboard/stats']);
      void triggerBackgroundSync();
      toast.success(`Duplicated as ${res.number}`);
      onNavigate(`/quotations/${res.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to duplicate quotation');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/quotations/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success(`Deleted ${deleteTarget.number}`);
      setDeleteTarget(null);
      invalidateApiCache(['/api/quotations', '/api/dashboard/stats', '/api/clients']);
      void triggerBackgroundSync();
      await loadStats(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete quotation');
    } finally {
      setDeleting(false);
    }
  };

  const renderActionsDropdown = (q: RecentQuotationRow) => {
    const isOpen = openMenuId === q.id;
    return (
      <div className="relative inline-block text-left" data-dashboard-action-menu>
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
                  `${q.number} - ${q.clientName}.pdf`,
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
    <div className="space-y-8">
      {/* Flat Waved Hero Header with Glassy Total / Pending / Accepted Counts */}
      <section className="relative overflow-hidden rounded-3xl bg-[#DCFCE7] dark:bg-[#13291D] px-6 py-7 sm:px-8 sm:py-9">
        {/* Flowing Flat Layered Wave Curves */}
        <svg
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-24 sm:h-28 opacity-85 dark:opacity-30"
          aria-hidden="true"
        >
          <path
            d="M0,120 C240,175 420,30 720,105 C960,165 1080,65 1200,90 L1200,180 L0,180 Z"
            fill="#BBF7D0"
          />
          <path
            d="M0,145 C280,95 540,175 840,115 C1020,80 1120,120 1200,130 L1200,180 L0,180 Z"
            fill="#86EFAC"
          />
        </svg>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[hsl(var(--foreground))]">
              Dashboard
            </h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
              Overview of your quotations and recent activity.
            </p>
          </div>

          {loading || !stats ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4" aria-label="Loading quotation summary">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 bg-white/45 dark:bg-white/10 backdrop-blur-md border border-white/60 dark:border-white/15 min-w-[96px] sm:min-w-[116px] animate-pulse"
                >
                  <div className="h-3 w-12 bg-white/60 dark:bg-white/20 rounded mb-2" />
                  <div className="h-6 w-8 bg-white/60 dark:bg-white/20 rounded" />
                </div>
              ))}
            </div>
          ) : (
            <div
              data-testid="dashboard-hero-stats"
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4"
            >
              <div className="rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 bg-white/45 dark:bg-white/10 backdrop-blur-md border border-white/65 dark:border-white/15 min-w-[96px] sm:min-w-[116px]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#064E3B]/75 dark:text-[#A7F3D0]">
                  Total
                </p>
                <p className="text-xl sm:text-2xl font-bold font-mono-num text-[#052E16] dark:text-white mt-0.5">
                  {stats.counts.total}
                </p>
              </div>

              <div className="rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 bg-white/45 dark:bg-white/10 backdrop-blur-md border border-white/65 dark:border-white/15 min-w-[96px] sm:min-w-[116px]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#064E3B]/75 dark:text-[#A7F3D0]">
                  Pending
                </p>
                <p className="text-xl sm:text-2xl font-bold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">
                  {stats.counts.pending}
                </p>
              </div>

              <div className="rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 bg-white/45 dark:bg-white/10 backdrop-blur-md border border-white/65 dark:border-white/15 min-w-[96px] sm:min-w-[116px]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#064E3B]/75 dark:text-[#A7F3D0]">
                  Accepted
                </p>
                <p className="text-xl sm:text-2xl font-bold font-mono-num text-[#15803D] dark:text-[#4ADE80] mt-0.5">
                  {stats.counts.accepted}
                </p>
              </div>

              <button
                type="button"
                data-testid="dashboard-new-quotation-box"
                onClick={() => onNavigate('/quotations/new')}
                onMouseEnter={() => prefetchRouteData('/quotations/new')}
                className="rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 bg-white/45 dark:bg-white/10 backdrop-blur-md border-2 border-dashed border-[#15803D]/60 dark:border-[#4ADE80]/60 min-w-[96px] sm:min-w-[124px] flex flex-col items-center justify-center gap-1 text-[#064E3B] dark:text-[#A7F3D0] hover:bg-white/70 dark:hover:bg-white/20 transition-colors cursor-pointer"
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
                <span className="text-xs font-semibold whitespace-nowrap">New Quotation</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Recent Quotations (No outer border) */}
      <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))]">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-[hsl(var(--foreground))]">
            Recent Quotations
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('/quotations')}
            onMouseEnter={() => prefetchRouteData('/quotations')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[hsl(var(--primary-text))] hover:underline whitespace-nowrap"
          >
            <span>View all</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : !stats || stats.recentQuotations.length === 0 ? (
          <EmptyState
            title="No quotations yet"
            description="Create your first quotation to start tracking client proposals."
            actionLabel="New Quotation"
            onAction={() => onNavigate('/quotations/new')}
          />
        ) : (
          <div className="overflow-visible rounded-xl bg-white dark:bg-[hsl(var(--surface))]">
            <table className="w-full text-left border-collapse bg-white dark:bg-[hsl(var(--surface))]">
              <thead>
                <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4 first:rounded-tl-xl">Number</th>
                  <th className="py-3 px-4">Client & Project</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-center">View</th>
                  <th className="py-3 px-4 text-right last:rounded-tr-xl">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]/50 text-sm bg-white dark:bg-[hsl(var(--surface))]">
                {stats.recentQuotations.map((q) => (
                  <tr
                    key={q.id}
                    onMouseEnter={() => prefetchRouteData(`/quotations/${q.id}`)}
                    className="hover:bg-slate-50/80 dark:hover:bg-[hsl(var(--background))]/50 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/quotations/${q.id}`)}
                        className="font-mono-num text-xs font-semibold text-[hsl(var(--primary-text))] hover:underline"
                      >
                        {q.number}
                      </button>
                      <div className="text-[11px] text-[hsl(var(--muted-foreground))] font-mono-num">
                        {q.date}
                      </div>
                    </td>
                    <td className="py-3 px-4 min-w-[180px]">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/quotations/${q.id}`)}
                        className="font-medium text-[hsl(var(--foreground))] hover:text-[hsl(var(--primary-text))] text-left block truncate max-w-[280px]"
                      >
                        {q.projectName}
                      </button>
                      <div className="text-xs text-[hsl(var(--muted-foreground))] truncate max-w-[280px]">
                        {q.clientName}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusIndicator status={q.status} />
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/quotations/${q.id}`)}
                        aria-label={`View ${q.number}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[hsl(var(--primary-text))] bg-[hsl(var(--surface))] hover:bg-[hsl(var(--surface-strong))] rounded-lg transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {renderActionsDropdown(q)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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

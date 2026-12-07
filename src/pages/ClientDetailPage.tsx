import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState, SkeletonRows, StatusIndicator } from '../components/common/CommonUI';
import { cachedApiRequest, getCachedApiData, prefetchRouteData } from '../lib/api';
import { formatMoney } from '../lib/money';
import type { ClientRecord, QuotationRecord } from '../types/index';

interface ClientDetailPageProps {
  clientId: string;
  onNavigate: (path: string) => void;
}

export const ClientDetailPage: React.FC<ClientDetailPageProps> = ({ clientId, onNavigate }) => {
  type ClientDetailData = {
    client: ClientRecord;
    quotations: QuotationRecord[];
    summary: {
      totalQuoted: number;
      totalAccepted: number;
      totalPaid: number;
      quotationCount: number;
    };
  };

  const detailUrl = `/api/clients/${clientId}`;
  const [data, setData] = useState<ClientDetailData | null>(() =>
    getCachedApiData<ClientDetailData>(detailUrl),
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedApiData(detailUrl));

  useEffect(() => {
    let active = true;
    const hasCached = Boolean(getCachedApiData(detailUrl));
    if (!hasCached) setLoading(true);
    cachedApiRequest<ClientDetailData>(detailUrl, {
      onData: (d) => {
        if (active) {
          setData(d);
          setLoading(false);
        }
      },
    })
      .catch((err) => {
        if (active && !hasCached) {
          toast.error(err instanceof Error ? err.message : 'Failed to load client');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId, detailUrl]);

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonRows rows={6} cols={4} />
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        title="Client not found"
        description="This client may have been removed."
        actionLabel="Back to Clients"
        onAction={() => onNavigate('/clients')}
      />
    );
  }

  const { client, quotations, summary } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/clients')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Clients</span>
          </button>
          <h1 className="text-2xl font-bold tracking-tight">{client.name}</h1>
          <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
            {[client.contactPerson, client.state, client.gstin ? `GSTIN: ${client.gstin}` : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(`/quotations/new?clientId=${client.id}`)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Create Quotation for Client</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl p-5 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Total Quotations</p>
          <p className="text-xl font-bold font-mono-num mt-1">{summary.quotationCount}</p>
        </div>
        <div className="rounded-2xl p-5 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Total Quoted</p>
          <p className="text-xl font-bold font-mono-num mt-1">{formatMoney(summary.totalQuoted)}</p>
        </div>
        <div className="rounded-2xl p-5 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Accepted Value</p>
          <p className="text-xl font-bold font-mono-num text-[hsl(var(--primary-text))] mt-1">
            {formatMoney(summary.totalAccepted)}
          </p>
        </div>
        <div className="rounded-2xl p-5 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Payments Received</p>
          <p className="text-xl font-bold font-mono-num text-[hsl(var(--primary-text))] mt-1">
            {formatMoney(summary.totalPaid)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-3 h-fit">
          <h2 className="text-sm font-semibold">Contact & Billing Profile</h2>
          <dl className="space-y-2.5 text-xs">
            <div>
              <dt className="text-[hsl(var(--muted-foreground))]">Contact Person</dt>
              <dd className="font-medium mt-0.5">{client.contactPerson || '—'}</dd>
            </div>
            <div>
              <dt className="text-[hsl(var(--muted-foreground))]">Email</dt>
              <dd className="font-medium mt-0.5">{client.email || '—'}</dd>
            </div>
            <div>
              <dt className="text-[hsl(var(--muted-foreground))]">Mobile</dt>
              <dd className="font-medium font-mono-num mt-0.5">{client.mobile || '—'}</dd>
            </div>
            <div>
              <dt className="text-[hsl(var(--muted-foreground))]">Address</dt>
              <dd className="font-medium mt-0.5 leading-relaxed">{client.address || '—'}</dd>
            </div>
            <div>
              <dt className="text-[hsl(var(--muted-foreground))]">GSTIN / State</dt>
              <dd className="font-medium font-mono-num mt-0.5">
                {client.gstin || 'Unregistered'} {client.state ? `· ${client.state}` : ''}
              </dd>
            </div>
            {client.notes && (
              <div className="pt-2 border-t border-[hsl(var(--border))]">
                <dt className="text-[hsl(var(--muted-foreground))]">Internal Notes</dt>
                <dd className="mt-1 text-[hsl(var(--foreground))] leading-relaxed">{client.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="lg:col-span-2 rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50">
          <h2 className="text-sm font-semibold mb-4">Quotation History</h2>
          {quotations.length === 0 ? (
            <EmptyState
              title="No quotations for this client"
              description="Create a quotation to send an estimate to this client."
              actionLabel="Create Quotation"
              onAction={() => onNavigate(`/quotations/new?clientId=${client.id}`)}
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[hsl(var(--border))]/60 bg-white dark:bg-[hsl(var(--surface))]">
              <table className="w-full text-left border-collapse text-sm bg-white dark:bg-[hsl(var(--surface))]">
                <thead>
                  <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-3 px-4">Number</th>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]/60 bg-white dark:bg-[hsl(var(--surface))]">
                  {quotations.map((q) => (
                    <tr
                      key={q.id}
                      onMouseEnter={() => prefetchRouteData(`/quotations/${q.id}`)}
                      className="hover:bg-slate-50/80 dark:hover:bg-[hsl(var(--background))]/50"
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
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/quotations/${q.id}`)}
                          className="font-medium hover:text-[hsl(var(--primary-text))] text-left"
                        >
                          {q.projectName}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={q.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                        {formatMoney(q.totals.grandTotal, q.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

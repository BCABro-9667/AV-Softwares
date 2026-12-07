import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, ShieldAlert, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { ModalDialog, SkeletonRows } from '../components/common/CommonUI';
import { LineTextarea } from '../components/form/LineFields';
import {
  QuotationDocumentPreview,
  type PreviewOwnerInfo,
} from '../components/quotations/QuotationDocumentPreview';
import { OFFICIAL_LOGO_URL } from '../lib/brand';
import type { CalculatedItem, QuotationTotals, TaxMode } from '../lib/calc';
import type { PdfTemplate } from '../schemas/index';

interface PublicQuotationPayload {
  number: string;
  status: string;
  date: string;
  validUntil: string;
  projectName: string;
  projectDescription: string;
  paymentTerms: string;
  deliveryTimeline: string;
  currency: string;
  taxMode: TaxMode;
  client: {
    name: string;
    contactPerson?: string;
    address?: string;
    gstin?: string;
    state?: string;
  };
  items: CalculatedItem[];
  totals: QuotationTotals;
  terms: string[];
  template: PdfTemplate;
  includePaymentInfo: boolean;
  paymentInfo: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    ifsc?: string;
    upi?: string;
  } | null;
  owner: PreviewOwnerInfo;
}

export const PublicQuotationPage: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<PublicQuotationPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const [respondModal, setRespondModal] = useState<'accepted' | 'rejected' | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/public/q/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error?.message || 'This quotation link is no longer available.');
        }
        setData(json.data);
      })
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Link unavailable'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleRespond = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!respondModal) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/q/${encodeURIComponent(token)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: respondModal, note }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Could not record response');
      setData((prev) => (prev ? { ...prev, status: json.data.status } : prev));
      setRespondModal(null);
      setNote('');
      toast.success(
        respondModal === 'accepted' ? 'Quotation accepted — thank you!' : 'Response recorded',
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit response');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 max-w-4xl mx-auto">
        <SkeletonRows rows={10} cols={4} />
      </div>
    );
  }

  if (errorMsg || !data) {
    return (
      <div className="min-h-screen bg-[hsl(var(--surface))] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[hsl(var(--background))] border border-[hsl(var(--border))] rounded-[var(--radius)] p-8 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold">Quotation Link Unavailable</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] leading-relaxed">
            {errorMsg || 'This shared quotation link has expired or been revoked.'}
          </p>
        </div>
      </div>
    );
  }

  const canRespond = !['accepted', 'rejected', 'expired'].includes(data.status);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 py-6 px-4">
      <div className="max-w-[820px] mx-auto mb-5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-3.5 no-print">
        <div className="flex items-center gap-3">
          <img
            src={data.owner.logoUrl || OFFICIAL_LOGO_URL}
            alt={data.owner.brandName}
            referrerPolicy="no-referrer"
            className="w-10 h-8 object-contain shrink-0"
          />
          <div>
            <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
              {data.owner.brandName} · {data.number}
            </p>
            <p className="text-[11px] text-slate-500">
              Status: <span className="font-semibold uppercase">{data.status}</span> · Valid until{' '}
              {data.validUntil}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/public/q/${encodeURIComponent(token)}/pdf`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </a>

          {canRespond && (
            <>
              <button
                type="button"
                onClick={() => setRespondModal('rejected')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={() => setRespondModal('accepted')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#16A34A] text-white rounded-lg hover:opacity-90 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Accept Quotation</span>
              </button>
            </>
          )}
        </div>
      </div>

      <QuotationDocumentPreview
        number={data.number}
        status={data.status}
        date={data.date}
        validUntil={data.validUntil}
        projectName={data.projectName}
        projectDescription={data.projectDescription}
        paymentTerms={data.paymentTerms}
        deliveryTimeline={data.deliveryTimeline}
        currency={data.currency}
        taxMode={data.taxMode}
        client={data.client}
        items={data.items}
        totals={data.totals}
        terms={data.terms}
        template={data.template}
        includePaymentInfo={data.includePaymentInfo}
        paymentInfo={data.paymentInfo}
        owner={data.owner}
      />

      <ModalDialog
        open={Boolean(respondModal)}
        onClose={() => setRespondModal(null)}
        title={respondModal === 'accepted' ? 'Accept Quotation' : 'Decline Quotation'}
        subtitle={`Confirm your response for ${data.number}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRespond} className="space-y-4">
          <LineTextarea
            label="Comments or Reference Note (Optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              respondModal === 'accepted'
                ? 'e.g. Approved to proceed; PO will follow'
                : 'Optional feedback'
            }
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRespondModal(null)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${
                respondModal === 'accepted' ? 'bg-[#16A34A]' : 'bg-red-600'
              }`}
            >
              {submitting
                ? 'Submitting...'
                : respondModal === 'accepted'
                  ? 'Confirm Acceptance'
                  : 'Confirm Decline'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  Download,
  Edit2,
  ExternalLink,
  Link2,
  Mail,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  SkeletonRows,
  StatusIndicator,
} from '../components/common/CommonUI';
import { LineInput, LineSelect, LineTextarea } from '../components/form/LineFields';
import {
  apiRequest,
  cachedApiRequest,
  downloadProtectedFile,
  getCachedApiData,
  invalidateApiCache,
  triggerBackgroundSync,
} from '../lib/api';
import { formatMoney, formatNumberIN } from '../lib/money';
import { QUOTATION_STATUSES, type QuotationStatus } from '../schemas/index';
import type { QuotationRecord, SettingsData } from '../types/index';

interface QuotationDetailPageProps {
  quotationId: string;
  onNavigate: (path: string) => void;
}

export const QuotationDetailPage: React.FC<QuotationDetailPageProps> = ({
  quotationId,
  onNavigate,
}) => {
  const quoteUrl = `/api/quotations/${quotationId}`;
  const [quotation, setQuotation] = useState<QuotationRecord | null>(() =>
    getCachedApiData<QuotationRecord>(quoteUrl),
  );
  const [settings, setSettings] = useState<SettingsData | null>(() =>
    getCachedApiData<SettingsData>('/api/settings'),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !getCachedApiData(quoteUrl) || !getCachedApiData('/api/settings'),
  );

  // Modals
  const [statusModal, setStatusModal] = useState(false);
  const [nextStatus, setNextStatus] = useState<QuotationStatus>('sent');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [shareModal, setShareModal] = useState(false);
  const [expiryDays, setExpiryDays] = useState('15');
  const [generatedShareUrl, setGeneratedShareUrl] = useState('');
  const [shareLoading, setShareLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [emailModal, setEmailModal] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailCc, setEmailCc] = useState('');
  const [emailBcc, setEmailBcc] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [includeShareLink, setIncludeShareLink] = useState(true);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailError, setEmailError] = useState('');

  const [paymentModal, setPaymentModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const applyLoaded = (q: QuotationRecord, s: SettingsData) => {
    setQuotation(q);
    setSettings(s);
    setNextStatus(q.status);
    setEmailTo((prev) => prev || q.clientSnapshot.email || '');
    setEmailSubject((prev) => prev || s.emailDefaults.subject);
    setEmailBody((prev) => prev || s.emailDefaults.body);
    setPayAmount(q.balanceAmount > 0 ? String(q.balanceAmount) : '');
  };

  const loadData = async (force = false) => {
    const hasBoth =
      !force && Boolean(getCachedApiData(quoteUrl) && getCachedApiData('/api/settings'));
    if (!hasBoth) setLoading(true);
    try {
      const [q, s] = await Promise.all([
        cachedApiRequest<QuotationRecord>(quoteUrl, {
          force,
          onData: (qData) => {
            setQuotation(qData);
            if (settings) applyLoaded(qData, settings);
          },
        }),
        cachedApiRequest<SettingsData>('/api/settings', {
          force,
          onData: (sData) => setSettings(sData),
        }),
      ]);
      applyLoaded(q, s);
    } catch (err) {
      if (!hasBoth) {
        toast.error(err instanceof Error ? err.message : 'Failed to load quotation');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (new URLSearchParams(window.location.search).get('share') === '1') {
      setShareModal(true);
    }
  }, [quotationId]);

  const handleDuplicate = async () => {
    if (!quotation) return;
    try {
      const dup = await apiRequest<QuotationRecord>(`/api/quotations/${quotation.id}/duplicate`, {
        method: 'POST',
      });
      invalidateApiCache(['/api/quotations', '/api/dashboard/stats']);
      void triggerBackgroundSync([`/api/quotations/${dup.id}`]);
      toast.success(`Duplicated as ${dup.number}`);
      onNavigate(`/quotations/${dup.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Duplicate failed');
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotation) return;
    setUpdatingStatus(true);
    try {
      await apiRequest(`/api/quotations/${quotation.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus, note: statusNote }),
      });
      toast.success(`Status updated to ${nextStatus}`);
      setStatusModal(false);
      setStatusNote('');
      invalidateApiCache([quoteUrl, '/api/quotations', '/api/dashboard/stats', '/api/clients']);
      void triggerBackgroundSync([quoteUrl]);
      loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCreateShareLink = async () => {
    if (!quotation) return;
    setShareLoading(true);
    try {
      const res = await apiRequest<{ url: string; expiresAt: string }>(
        `/api/quotations/${quotation.id}/share`,
        {
          method: 'POST',
          body: JSON.stringify({ expiryDays: Number(expiryDays) || 15 }),
        },
      );
      setGeneratedShareUrl(res.url);
      toast.success('Secure share link generated');
      invalidateApiCache([quoteUrl]);
      loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate link');
    } finally {
      setShareLoading(false);
    }
  };

  const handleRevokeShareLink = async () => {
    if (!quotation) return;
    setShareLoading(true);
    try {
      await apiRequest(`/api/quotations/${quotation.id}/share`, { method: 'DELETE' });
      setGeneratedShareUrl('');
      toast.success('Share link revoked immediately');
      invalidateApiCache([quoteUrl]);
      loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke link');
    } finally {
      setShareLoading(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!generatedShareUrl) return;
    await navigator.clipboard.writeText(generatedShareUrl);
    setCopiedLink(true);
    toast.success('Link copied to clipboard');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotation) return;
    setEmailError('');
    const toList = emailTo
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (toList.length === 0) {
      setEmailError('Enter at least one recipient email');
      return;
    }
    const ccList = emailCc
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const bccList = emailBcc
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSendingEmail(true);
    try {
      const res = await apiRequest<{ shareUrl?: string }>(`/api/quotations/${quotation.id}/send`, {
        method: 'POST',
        body: JSON.stringify({
          to: toList,
          cc: ccList,
          bcc: bccList,
          subject: emailSubject,
          body: emailBody,
          includeShareLink,
        }),
      });
      if (res.shareUrl) setGeneratedShareUrl(res.shareUrl);
      toast.success(`Quotation emailed to ${toList.join(', ')}`);
      setEmailModal(false);
      invalidateApiCache([quoteUrl, '/api/quotations', '/api/dashboard/stats']);
      void triggerBackgroundSync([quoteUrl]);
      loadData(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to dispatch email';
      setEmailError(msg);
      toast.error(msg);
      loadData(true);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotation) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }
    setSavingPay(true);
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          quotationId: quotation.id,
          amount: amt,
          date: payDate,
          method: payMethod,
          reference: payRef,
          note: payNote,
        }),
      });
      toast.success('Payment recorded');
      setPaymentModal(false);
      setPayRef('');
      setPayNote('');
      invalidateApiCache([quoteUrl, '/api/payments', '/api/quotations', '/api/clients']);
      void triggerBackgroundSync([quoteUrl]);
      loadData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSavingPay(false);
    }
  };

  const handleDelete = async () => {
    if (!quotation) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/quotations/${quotation.id}`, { method: 'DELETE' });
      invalidateApiCache([quoteUrl, '/api/quotations', '/api/dashboard/stats', '/api/clients']);
      void triggerBackgroundSync();
      toast.success(`Deleted ${quotation.number}`);
      onNavigate('/quotations');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete');
      setDeleting(false);
    }
  };

  if (loading) return <SkeletonRows rows={8} cols={4} />;
  if (!quotation || !settings) {
    return (
      <EmptyState
        title="Quotation not found"
        description="This quotation may have been deleted."
        actionLabel="Back to Quotations"
        onAction={() => onNavigate('/quotations')}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/quotations')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Quotations</span>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold font-mono-num tracking-tight">{quotation.number}</h1>
            <StatusIndicator status={quotation.status} />
            <span className="text-xs text-[hsl(var(--muted-foreground))]">
              PDF v{quotation.pdfVersion} · Template: {quotation.template}
            </span>
          </div>
          <p className="text-sm font-medium mt-1">{quotation.projectName}</p>
          <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
            Client:{' '}
            <button
              type="button"
              onClick={() => onNavigate(`/clients/${quotation.clientId}`)}
              className="text-[hsl(var(--primary-text))] hover:underline font-medium"
            >
              {quotation.clientSnapshot.name}
            </button>{' '}
            · Issued {quotation.date} · Valid until {quotation.validUntil}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate(`/quotations/${quotation.id}/edit`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(`/quotations/${quotation.id}/preview`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadProtectedFile(
                `/api/quotations/${quotation.id}/pdf`,
                `${quotation.number} - ${quotation.clientSnapshot.name}.pdf`,
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadProtectedFile(
                `/api/quotations/${quotation.id}/pdf?inline=1`,
                `${quotation.number}.pdf`,
                true,
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEmailError('');
              setEmailModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Send Email</span>
          </button>
          <button
            type="button"
            onClick={() => setShareModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Link</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusModal(true)}
            className="px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            Change Status
          </button>
          <button
            type="button"
            onClick={handleDuplicate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            aria-label="Delete quotation"
            className="p-2 text-[hsl(var(--muted-foreground))] hover:text-red-600 bg-[hsl(var(--surface))] rounded-xl hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 columns: Items & Financial Breakdown */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Line Items</h2>
              <span className="text-xs text-[hsl(var(--muted-foreground))]">
                Tax Mode:{' '}
                {quotation.taxMode === 'intra'
                  ? 'Intra-State (CGST+SGST)'
                  : quotation.taxMode === 'inter'
                    ? 'Inter-State (IGST)'
                    : 'Non-GST'}
              </span>
            </div>

            {quotation.projectDescription && (
              <p className="text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
                {quotation.projectDescription}
              </p>
            )}

            <div className="overflow-x-auto rounded-xl border border-[hsl(var(--border))]/60 bg-white dark:bg-[hsl(var(--surface))]">
              <table className="w-full text-left border-collapse text-xs bg-white dark:bg-[hsl(var(--surface))]">
                <thead>
                  <tr className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Item</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 px-3 text-right">Disc</th>
                    <th className="py-2.5 px-3 text-right">GST</th>
                    <th className="py-2.5 px-3 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]/60 bg-white dark:bg-[hsl(var(--surface))]">
                  {quotation.items.map((it, i) => (
                    <tr key={it.id || i}>
                      <td className="py-2.5 px-3 font-mono-num text-[hsl(var(--muted-foreground))]">
                        {i + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-sm">{it.name}</div>
                        {it.description && (
                          <div className="text-[hsl(var(--muted-foreground))] mt-0.5">
                            {it.description}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                        {it.quantityNum} {it.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                        {formatNumberIN(it.rateNum)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                        {it.discountNum > 0
                          ? it.discountType === 'percent'
                            ? `${it.discountNum}%`
                            : formatNumberIN(it.itemDiscount)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {quotation.taxMode === 'none' ? '0%' : `${it.taxPercentNum}%`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                        {formatMoney(it.net, quotation.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Breakdown */}
            <div className="pt-4 border-t border-[hsl(var(--border))] grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="text-xs space-y-2">
                <div>
                  <span className="text-[hsl(var(--muted-foreground))] font-semibold uppercase text-[10px]">
                    Amount in Words
                  </span>
                  <p className="font-medium mt-1">
                    {quotation.totals.amountInWords.replace(/^Indian Rupees\s+/i, '')}
                  </p>
                </div>
                {quotation.paymentTerms && (
                  <p className="text-[hsl(var(--muted-foreground))]">
                    Payment Terms: <span className="text-[hsl(var(--foreground))]">{quotation.paymentTerms}</span>
                  </p>
                )}
                {quotation.deliveryTimeline && (
                  <p className="text-[hsl(var(--muted-foreground))]">
                    Timeline: <span className="text-[hsl(var(--foreground))]">{quotation.deliveryTimeline}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[hsl(var(--muted-foreground))]">Subtotal</span>
                  <span className="font-mono-num">
                    {formatMoney(quotation.totals.subtotal, quotation.currency)}
                  </span>
                </div>
                {quotation.totals.itemDiscounts > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[hsl(var(--muted-foreground))]">Item Discounts</span>
                    <span className="font-mono-num text-red-600">
                      -{formatMoney(quotation.totals.itemDiscounts, quotation.currency)}
                    </span>
                  </div>
                )}
                {quotation.totals.additionalDiscount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[hsl(var(--muted-foreground))]">Additional Discount</span>
                    <span className="font-mono-num text-red-600">
                      -{formatMoney(quotation.totals.additionalDiscount, quotation.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-medium pt-1 border-t border-[hsl(var(--border))]">
                  <span>Taxable Value</span>
                  <span className="font-mono-num">
                    {formatMoney(quotation.totals.taxableAmount, quotation.currency)}
                  </span>
                </div>
                {quotation.taxMode === 'intra' && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-[hsl(var(--muted-foreground))]">CGST</span>
                      <span className="font-mono-num">
                        {formatMoney(quotation.totals.cgst, quotation.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[hsl(var(--muted-foreground))]">SGST</span>
                      <span className="font-mono-num">
                        {formatMoney(quotation.totals.sgst, quotation.currency)}
                      </span>
                    </div>
                  </>
                )}
                {quotation.taxMode === 'inter' && (
                  <div className="flex justify-between">
                    <span className="text-[hsl(var(--muted-foreground))]">IGST</span>
                    <span className="font-mono-num">
                      {formatMoney(quotation.totals.igst, quotation.currency)}
                    </span>
                  </div>
                )}
                {quotation.totals.shipping > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[hsl(var(--muted-foreground))]">Shipping</span>
                    <span className="font-mono-num">
                      {formatMoney(quotation.totals.shipping, quotation.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-[hsl(var(--border))] text-sm font-bold">
                  <span>Grand Total</span>
                  <span className="font-mono-num text-[#16A34A]">
                    {formatMoney(quotation.totals.grandTotal, quotation.currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Terms & Internal Notes */}
          <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-3">
            <h2 className="text-sm font-semibold">Terms & Conditions</h2>
            <ol className="list-decimal list-inside space-y-1 text-xs text-[hsl(var(--muted-foreground))]">
              {quotation.terms.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ol>
            {quotation.notes && (
              <div className="pt-3 border-t border-[hsl(var(--border))]/60">
                <h3 className="text-xs font-semibold">Internal Notes</h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">{quotation.notes}</p>
              </div>
            )}
          </div>
        </div>

        {/* Right column: Payments, Share & Email status, Timeline */}
        <div className="space-y-6">
          {/* Payment Balance */}
          <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Payment Status</h2>
              <button
                type="button"
                onClick={() => setPaymentModal(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--primary-text))] hover:underline"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Record Payment</span>
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[hsl(var(--muted-foreground))]">Quotation Total</span>
                <span className="font-mono-num font-semibold">
                  {formatMoney(quotation.totals.grandTotal, quotation.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[hsl(var(--muted-foreground))]">Paid</span>
                <span className="font-mono-num font-semibold text-[#16A34A]">
                  {formatMoney(quotation.paidAmount, quotation.currency)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[hsl(var(--border))]">
                <span className="font-semibold">Balance Due</span>
                <span className="font-mono-num font-bold">
                  {formatMoney(quotation.balanceAmount, quotation.currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Public Share & Email Summary */}
          <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-3">
            <h2 className="text-sm font-semibold">Sharing & Dispatch</h2>
            {quotation.share ? (
              <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[hsl(var(--muted-foreground))]">Public Link:</span>
                  <span className={quotation.share.active ? 'text-[#16A34A] font-semibold' : 'text-red-600 font-semibold'}>
                    {quotation.share.active ? 'Active' : quotation.share.revokedAt ? 'Revoked' : 'Expired'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[hsl(var(--muted-foreground))]">Views:</span>
                  <span className="font-mono-num">{quotation.share.views}</span>
                </div>
                {quotation.share.expiresAt && (
                  <div className="flex justify-between">
                    <span className="text-[hsl(var(--muted-foreground))]">Expires:</span>
                    <span className="font-mono-num">{quotation.share.expiresAt.slice(0, 10)}</span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                No public share link created yet.
              </p>
            )}

            {quotation.email && (
              <div className="pt-3 border-t border-[hsl(var(--border))]/60 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-[hsl(var(--muted-foreground))]">Last Email:</span>
                  <span
                    className={
                      quotation.email.status === 'sent'
                        ? 'text-[#16A34A] font-semibold'
                        : 'text-red-600 font-semibold'
                    }
                  >
                    {quotation.email.status.toUpperCase()}
                  </span>
                </div>
                <p className="text-[hsl(var(--muted-foreground))] truncate">
                  To: {quotation.email.to.join(', ')}
                </p>
                {quotation.email.error && (
                  <p className="text-red-600 text-[11px]">{quotation.email.error}</p>
                )}
              </div>
            )}
          </div>

          {/* Status History Timeline */}
          <div className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-3">
            <h2 className="text-sm font-semibold">Status History</h2>
            <ol className="space-y-3">
              {[...quotation.statusHistory].reverse().map((h, i) => (
                <li key={i} className="text-xs border-b border-[hsl(var(--border))]/50 pb-2.5 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <StatusIndicator status={h.status} />
                    <span className="text-[11px] font-mono-num text-[hsl(var(--muted-foreground))]">
                      {h.at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  {h.note && (
                    <p className="text-[hsl(var(--muted-foreground))] mt-1">{h.note}</p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Share Link Modal */}
      <ModalDialog
        open={shareModal}
        onClose={() => setShareModal(false)}
        title="Public Share Link"
        subtitle="Generate a revocable, expiring read-only quotation link for your client"
      >
        <div className="space-y-4">
          <div className="flex items-end gap-3">
            <LineSelect
              label="Expires In"
              value={expiryDays}
              onChange={(e) => setExpiryDays(e.target.value)}
              options={[
                { value: '7', label: '7 days' },
                { value: '15', label: '15 days' },
                { value: '30', label: '30 days' },
                { value: '60', label: '60 days' },
              ]}
            />
            <button
              type="button"
              disabled={shareLoading}
              onClick={handleCreateShareLink}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg whitespace-nowrap shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{quotation.share?.active ? 'Regenerate Link' : 'Create Share Link'}</span>
            </button>
          </div>

          {generatedShareUrl && (
            <div className="p-3 border border-[hsl(var(--border))] rounded-lg bg-[hsl(var(--surface))] space-y-2">
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                Shareable Client URL (save this now — token is hashed on the server):
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={generatedShareUrl}
                  aria-label="Generated share URL"
                  className="field-line font-mono-num text-xs"
                />
                <button
                  type="button"
                  onClick={handleCopyShareUrl}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-[hsl(var(--border))] rounded bg-[hsl(var(--background))] whitespace-nowrap shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="pt-1">
                <a
                  href={generatedShareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--primary-text))] hover:underline"
                >
                  <span>Open public view</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {quotation.share?.active && (
            <div className="pt-3 border-t border-[hsl(var(--border))] flex items-center justify-between">
              <span className="text-xs text-[hsl(var(--muted-foreground))]">
                Active link · {quotation.share.views} view(s)
              </span>
              <button
                type="button"
                disabled={shareLoading}
                onClick={handleRevokeShareLink}
                className="px-3 py-1.5 text-xs font-semibold text-red-600 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                Revoke Link
              </button>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Send Email Modal */}
      <ModalDialog
        open={emailModal}
        onClose={() => setEmailModal(false)}
        title={`Email ${quotation.number}`}
        subtitle="PDF quotation will be attached automatically"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSendEmail} className="space-y-4">
          <LineInput
            label="To (comma-separated)"
            value={emailTo}
            onChange={(e) => setEmailTo(e.target.value)}
            placeholder="client@company.in"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <LineInput
              label="CC"
              value={emailCc}
              onChange={(e) => setEmailCc(e.target.value)}
              placeholder="optional@company.in"
            />
            <LineInput
              label="BCC"
              value={emailBcc}
              onChange={(e) => setEmailBcc(e.target.value)}
              placeholder="optional@company.in"
            />
          </div>
          <LineInput
            label="Subject"
            value={emailSubject}
            onChange={(e) => setEmailSubject(e.target.value)}
            required
          />
          <LineTextarea
            label="Message"
            value={emailBody}
            onChange={(e) => setEmailBody(e.target.value)}
            rows={6}
            hint="Supports {{clientName}}, {{quotationNumber}}, {{amount}}, {{validUntil}}, {{link}}"
            required
          />

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeShareLink}
              onChange={(e) => setIncludeShareLink(e.target.checked)}
              className="accent-[hsl(var(--primary))]"
            />
            <span>Generate & include secure online quotation link</span>
          </label>

          {emailError && (
            <div className="p-3 rounded border border-red-300 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {emailError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEmailModal(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendingEmail}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{sendingEmail ? 'Dispatching...' : emailError ? 'Retry Send' : 'Send Email'}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Change Status Modal */}
      <ModalDialog
        open={statusModal}
        onClose={() => setStatusModal(false)}
        title="Update Quotation Status"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleStatusSubmit} className="space-y-4">
          <LineSelect
            label="New Status"
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value as QuotationStatus)}
            options={QUOTATION_STATUSES.map((s) => ({
              value: s,
              label: s.charAt(0).toUpperCase() + s.slice(1),
            }))}
          />
          <LineTextarea
            label="Note (Optional)"
            value={statusNote}
            onChange={(e) => setStatusNote(e.target.value)}
            placeholder="Reason for status change..."
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStatusModal(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updatingStatus}
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              {updatingStatus ? 'Updating...' : 'Save Status'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Record Payment Modal */}
      <ModalDialog
        open={paymentModal}
        onClose={() => setPaymentModal(false)}
        title={`Record Payment for ${quotation.number}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <LineInput
              label="Amount"
              type="number"
              step="0.01"
              prefixText="₹"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              rightAlign
              mono
              required
            />
            <LineInput
              label="Date"
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <LineSelect
              label="Method"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              options={[
                { value: 'UPI', label: 'UPI' },
                { value: 'NEFT/RTGS', label: 'NEFT/RTGS' },
                { value: 'IMPS', label: 'IMPS' },
                { value: 'Bank Transfer', label: 'Bank Transfer' },
                { value: 'Card', label: 'Card' },
                { value: 'Cheque', label: 'Cheque' },
                { value: 'Cash', label: 'Cash' },
              ]}
            />
            <LineInput
              label="Reference / UTR"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Transaction ID"
              mono
            />
          </div>
          <LineInput
            label="Note"
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="e.g. Advance milestone"
          />
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPaymentModal(false)}
              className="px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPay}
              className="px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-lg"
            >
              {savingPay ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        onConfirm={handleDelete}
        title="Delete Quotation"
        message={`Permanently delete ${quotation.number}? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </div>
  );
};

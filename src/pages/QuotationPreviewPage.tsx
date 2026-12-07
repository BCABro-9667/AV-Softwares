import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState, SkeletonRows } from '../components/common/CommonUI';
import { QuotationDocumentPreview } from '../components/quotations/QuotationDocumentPreview';
import {
  cachedApiRequest,
  downloadProtectedFile,
  getCachedApiData,
} from '../lib/api';
import type { QuotationRecord, SettingsData } from '../types/index';

interface QuotationPreviewPageProps {
  quotationId: string;
  onNavigate: (path: string) => void;
}

export const QuotationPreviewPage: React.FC<QuotationPreviewPageProps> = ({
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

  useEffect(() => {
    let active = true;
    const hasBoth = Boolean(
      getCachedApiData<QuotationRecord>(quoteUrl) && getCachedApiData<SettingsData>('/api/settings'),
    );
    if (!hasBoth) setLoading(true);

    Promise.all([
      cachedApiRequest<QuotationRecord>(quoteUrl, {
        onData: (q) => {
          if (active) setQuotation(q);
        },
      }),
      cachedApiRequest<SettingsData>('/api/settings', {
        onData: (s) => {
          if (active) setSettings(s);
        },
      }),
    ])
      .catch((err) => {
        if (active && !hasBoth) {
          toast.error(err.message || 'Failed to load quotation preview');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quotationId, quoteUrl]);

  if (loading) return <SkeletonRows rows={8} cols={4} />;
  if (!quotation || !settings) {
    return (
      <EmptyState
        title="Quotation not found"
        description="Unable to render preview."
        actionLabel="Back to Quotations"
        onAction={() => onNavigate('/quotations')}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate(`/quotations/${quotation.id}`)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {quotation.number}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[hsl(var(--surface))] rounded-xl hover:bg-[hsl(var(--surface-strong))] transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() =>
              downloadProtectedFile(
                `/api/quotations/${quotation.id}/pdf?template=modern`,
                `${quotation.number} - ${quotation.clientSnapshot.name}.pdf`,
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download A4 PDF</span>
          </button>
        </div>
      </div>

      <QuotationDocumentPreview
        number={quotation.number}
        status={quotation.status}
        date={quotation.date}
        validUntil={quotation.validUntil}
        projectName={quotation.projectName}
        projectDescription={quotation.projectDescription}
        paymentTerms={quotation.paymentTerms}
        deliveryTimeline={quotation.deliveryTimeline}
        currency={quotation.currency}
        taxMode={quotation.taxMode}
        client={quotation.clientSnapshot}
        items={quotation.items}
        totals={quotation.totals}
        terms={quotation.terms}
        notes={quotation.notes}
        template="modern"
        includePaymentInfo={quotation.includePaymentInfo}
        paymentInfo={{ ...settings.bank, ...(quotation.paymentInfo || {}) }}
        owner={{
          brandName: settings.profile.brandName,
          name: settings.profile.name,
          designation: settings.profile.designation,
          mobile: settings.profile.mobile,
          email: settings.profile.email,
          address: settings.profile.address,
          state: settings.profile.state,
          website: settings.profile.website,
          gstin: settings.gst.enabled ? settings.gst.gstin : '',
          logoUrl: settings.logoUrl,
          signatureUrl: settings.signatureUrl,
          paymentQrUrl: settings.paymentQrUrl,
        }}
      />
    </div>
  );
};

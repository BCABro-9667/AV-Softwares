import React, { useEffect, useState } from 'react';
import { Globe, Mail, Phone } from 'lucide-react';
import QRCode from 'qrcode';
import { OFFICIAL_LOGO_URL } from '../../lib/brand';
import type { CalculatedItem, QuotationTotals, TaxMode } from '../../lib/calc';
import { formatMoney, formatNumberIN } from '../../lib/money';
import type { PdfTemplate } from '../../schemas/index';

export interface PreviewOwnerInfo {
  brandName: string;
  name: string;
  designation: string;
  mobile: string;
  email: string;
  address: string;
  state: string;
  website: string;
  gstin?: string;
  logoUrl?: string;
  signatureUrl?: string;
  paymentQrUrl?: string;
}

export interface PreviewDocumentProps {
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
    email?: string;
    mobile?: string;
    address?: string;
    gstin?: string;
    state?: string;
  };
  items: CalculatedItem[];
  totals: QuotationTotals;
  terms: string[];
  notes?: string;
  template: PdfTemplate;
  includePaymentInfo: boolean;
  paymentInfo?: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    ifsc?: string;
    upi?: string;
  } | null;
  owner: PreviewOwnerInfo;
}

function fmtDate(iso: string): string {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${parts[2]} ${months[Number(parts[1]) - 1] ?? parts[1]} ${parts[0]}`;
}

export const QuotationDocumentPreview: React.FC<PreviewDocumentProps> = ({
  number,
  status,
  date,
  validUntil,
  projectName,
  projectDescription,
  paymentTerms,
  deliveryTimeline,
  currency,
  taxMode,
  client,
  items,
  totals,
  terms,
  notes,
  template,
  includePaymentInfo,
  paymentInfo,
  owner,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!includePaymentInfo || owner.paymentQrUrl) {
      setQrDataUrl('');
      return;
    }
    const upi = paymentInfo?.upi;
    if (!upi) {
      setQrDataUrl('');
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(
      owner.name,
    )}&am=${totals.grandTotal.toFixed(2)}&cu=${currency}&tn=${encodeURIComponent(number)}`;
    QRCode.toDataURL(upiUri, {
      width: 140,
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [includePaymentInfo, owner.paymentQrUrl, paymentInfo?.upi, owner.name, totals.grandTotal, currency, number]);

  const effectiveLogoUrl = owner.logoUrl || OFFICIAL_LOGO_URL;
  const effectiveQrUrl = includePaymentInfo ? owner.paymentQrUrl || qrDataUrl : '';

  return (
    <article
      className="bg-white text-slate-900 w-full max-w-[820px] print:max-w-none mx-auto border border-slate-200 print:border-0 relative overflow-hidden print:overflow-visible"
      aria-label={`Quotation ${number} document`}
    >
      {/* HEADER (Modern Minimal) */}
      <header className="px-8 pt-8 pb-5 print:px-2 print:pt-2 print:pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <img
            src={effectiveLogoUrl}
            alt={owner.brandName}
            referrerPolicy="no-referrer"
            className="w-14 h-11 object-contain shrink-0"
          />
          <div>
            <h1 className="text-lg font-bold text-[#0B1F3A] tracking-tight">{owner.brandName}</h1>
            {(owner.name || owner.designation) && (
              <p className="text-xs text-slate-600">
                {[owner.name, owner.designation].filter(Boolean).join(' · ')}
              </p>
            )}
            {(owner.mobile || owner.email) && (
              <p className="text-xs text-slate-500">
                {[owner.mobile, owner.email].filter(Boolean).join(' · ')}
              </p>
            )}
            {owner.website && (
              <p className="text-xs text-slate-500">
                {owner.website}
              </p>
            )}
          </div>
        </div>
        <div className="sm:text-right">
          <div className="text-xl font-bold text-[#0B1F3A] tracking-tight">QUOTATION</div>
          <div className="text-sm font-mono-num font-semibold text-[#16A34A] mt-0.5">
            {number}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Issued: {fmtDate(date)}</div>
        </div>
      </header>

      {/* BODY */}
      <div className="p-8 print:px-2 print:py-4 print:pb-12 space-y-6 print:space-y-4">
        {/* CLIENT & META */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Quotation For
            </p>
            <p className="text-sm font-bold text-slate-900">{client.name}</p>
            {client.contactPerson && (
              <p className="text-xs text-slate-600 mt-0.5">Attn: {client.contactPerson}</p>
            )}
            {client.address && (
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{client.address}</p>
            )}
            {(client.mobile || client.email) && (
              <p className="text-xs text-slate-600 mt-0.5">
                {[client.mobile, client.email].filter(Boolean).join(' · ')}
              </p>
            )}
            {(client.gstin || client.state) && (
              <p className="text-xs font-mono-num text-slate-700 mt-1">
                {[client.gstin ? `GSTIN: ${client.gstin}` : '', client.state ? `Place of Supply: ${client.state}` : '']
                  .filter(Boolean)
                  .join(' | ')}
              </p>
            )}
          </div>

          <div className="text-xs space-y-1.5">
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Quotation No:</span>
              <span className="font-mono-num font-semibold text-slate-900">{number}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Issue Date:</span>
              <span className="font-mono-num font-medium text-slate-900">{fmtDate(date)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Valid Until:</span>
              <span className="font-mono-num font-medium text-slate-900">{fmtDate(validUntil)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Status:</span>
              <span className="font-semibold uppercase text-slate-900">{status}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Tax Regime:</span>
              <span className="font-medium text-slate-900">
                {taxMode === 'intra'
                  ? 'Intra-State (CGST + SGST)'
                  : taxMode === 'inter'
                    ? 'Inter-State (IGST)'
                    : 'Non-GST / Zero Rated'}
              </span>
            </div>
          </div>
        </div>

        {/* PROJECT */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="text-base font-bold text-[#0B1F3A]">
            {projectName}
          </h2>
          {projectDescription && (
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{projectDescription}</p>
          )}
        </div>

        {/* ITEMS TABLE */}
        <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse text-xs bg-white">
            <thead>
              <tr className="bg-[#42D975] text-[#052E16] text-[10px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-2.5 w-8">#</th>
                <th className="py-2.5 px-2.5">Item & Description</th>
                <th className="py-2.5 px-2.5 text-right">Qty</th>
                <th className="py-2.5 px-2.5">Unit</th>
                <th className="py-2.5 px-2.5 text-right">Rate</th>
                <th className="py-2.5 px-2.5 text-right">Disc</th>
                <th className="py-2.5 px-2.5 text-right">GST</th>
                <th className="py-2.5 px-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {items.map((item, idx) => (
                <tr key={item.id || idx} className="bg-white">
                  <td className="py-3 px-2.5 align-top text-slate-500 font-mono-num">{idx + 1}</td>
                  <td className="py-3 px-2.5 align-top">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    {item.description && (
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {item.description}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-2.5 align-top text-right font-mono-num">
                    {formatNumberIN(item.quantityNum, item.quantityNum % 1 === 0 ? 0 : 2)}
                  </td>
                  <td className="py-3 px-2.5 align-top text-slate-600 whitespace-nowrap">{item.unit}</td>
                  <td className="py-3 px-2.5 align-top text-right font-mono-num">
                    {formatNumberIN(item.rateNum)}
                  </td>
                  <td className="py-3 px-2.5 align-top text-right font-mono-num text-slate-600">
                    {item.discountNum > 0
                      ? item.discountType === 'percent'
                        ? `${item.discountNum}%`
                        : formatNumberIN(item.itemDiscount)
                      : '—'}
                  </td>
                  <td className="py-3 px-2.5 align-top text-right font-mono-num text-slate-600">
                    {taxMode === 'none' ? '0%' : `${item.taxPercentNum}%`}
                  </td>
                  <td className="py-3 px-2.5 align-top text-right font-mono-num font-semibold text-slate-900">
                    {formatNumberIN(item.net)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* FINANCIAL SUMMARY & WORDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Amount in Words
              </p>
              <p className="text-xs font-semibold text-slate-900 mt-1 leading-relaxed">
                {totals.amountInWords.replace(/^Indian Rupees\s+/i, '')}
              </p>
            </div>

            {taxMode !== 'none' && totals.taxBreakup.length > 0 && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  GST Tax Breakup
                </p>
                <div className="space-y-1 text-[11px] text-slate-600 font-mono-num">
                  {totals.taxBreakup.map((tb) => (
                    <div key={tb.rate}>
                      {taxMode === 'intra'
                        ? `${tb.rate}% on ${formatMoney(tb.taxableAmount, currency)}: CGST ${formatMoney(
                            tb.cgst,
                            currency,
                          )} + SGST ${formatMoney(tb.sgst, currency)}`
                        : `${tb.rate}% IGST on ${formatMoney(tb.taxableAmount, currency)}: ${formatMoney(
                            tb.igst,
                            currency,
                          )}`}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-mono-num">{formatMoney(totals.subtotal, currency)}</span>
            </div>
            {totals.itemDiscounts > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Item Discounts</span>
                <span className="font-mono-num text-red-600">
                  -{formatMoney(totals.itemDiscounts, currency)}
                </span>
              </div>
            )}
            {totals.additionalDiscount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Additional Discount</span>
                <span className="font-mono-num text-red-600">
                  -{formatMoney(totals.additionalDiscount, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-1 border-t border-slate-200 font-medium">
              <span className="text-slate-700">Taxable Amount</span>
              <span className="font-mono-num">{formatMoney(totals.taxableAmount, currency)}</span>
            </div>
            {taxMode === 'intra' && (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-600">CGST</span>
                  <span className="font-mono-num">{formatMoney(totals.cgst, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">SGST</span>
                  <span className="font-mono-num">{formatMoney(totals.sgst, currency)}</span>
                </div>
              </>
            )}
            {taxMode === 'inter' && (
              <div className="flex justify-between">
                <span className="text-slate-600">IGST</span>
                <span className="font-mono-num">{formatMoney(totals.igst, currency)}</span>
              </div>
            )}
            {totals.shipping > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Shipping / Extra Charges</span>
                <span className="font-mono-num">{formatMoney(totals.shipping, currency)}</span>
              </div>
            )}
            {totals.roundOff !== 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Round Off</span>
                <span className="font-mono-num">
                  {totals.roundOff > 0 ? '+' : ''}
                  {formatMoney(totals.roundOff, currency)}
                </span>
              </div>
            )}

            <div className="flex justify-between items-center px-3 py-2.5 rounded mt-2 bg-slate-100 text-[#0B1F3A] border border-slate-200">
              <span className="font-bold tracking-wide">GRAND TOTAL</span>
              <span className="text-sm font-bold font-mono-num text-[#16A34A]">
                {formatMoney(totals.grandTotal, currency)}
              </span>
            </div>
          </div>
        </div>

        {/* SCHEDULE & PAYMENT INFO */}
        {(paymentTerms || deliveryTimeline || includePaymentInfo) && (
          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between gap-6">
            <div className="space-y-3 text-xs flex-1">
              {(paymentTerms || deliveryTimeline) && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B1F3A] mb-1">
                    Schedule & Payment Terms
                  </p>
                  {paymentTerms && (
                    <p className="text-slate-700">
                      <span className="font-semibold">Payment Terms:</span> {paymentTerms}
                    </p>
                  )}
                  {deliveryTimeline && (
                    <p className="text-slate-700 mt-0.5">
                      <span className="font-semibold">Delivery Timeline:</span> {deliveryTimeline}
                    </p>
                  )}
                </div>
              )}

              {includePaymentInfo && paymentInfo && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B1F3A] mb-1.5">
                    Payment Information
                  </p>
                  <div className="space-y-1 text-xs text-slate-700" data-testid="payment-info-rows">
                    {paymentInfo.bankName && (
                      <div>
                        <span className="font-semibold text-slate-900">Bank:</span>{' '}
                        <span>{paymentInfo.bankName}</span>
                      </div>
                    )}
                    {paymentInfo.accountName && (
                      <div>
                        <span className="font-semibold text-slate-900">Account Name:</span>{' '}
                        <span>{paymentInfo.accountName}</span>
                      </div>
                    )}
                    {paymentInfo.accountNumber && (
                      <div>
                        <span className="font-semibold text-slate-900">A/C No:</span>{' '}
                        <span className="font-mono-num">{paymentInfo.accountNumber}</span>
                      </div>
                    )}
                    {paymentInfo.ifsc && (
                      <div>
                        <span className="font-semibold text-slate-900">IFSC:</span>{' '}
                        <span className="font-mono-num">{paymentInfo.ifsc}</span>
                      </div>
                    )}
                    {paymentInfo.upi && (
                      <div>
                        <span className="font-semibold text-slate-900">UPI ID:</span>{' '}
                        <span className="font-mono-num">{paymentInfo.upi}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {effectiveQrUrl && (
              <div className="text-center shrink-0">
                <img
                  src={effectiveQrUrl}
                  alt="Payment QR Code"
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 mx-auto border border-slate-200 p-1 bg-white object-contain"
                />
                <p className="text-[10px] text-slate-500 mt-1">Scan to Pay (UPI)</p>
              </div>
            )}
          </div>
        )}

        {/* TERMS (Starts on new page when printing) */}
        {terms.length > 0 && (
          <div className="pt-4 border-t border-slate-200 print-new-page print:border-t-0 print:pt-2">
            <div className="flex items-center justify-between border-b border-[#15803D] pb-1.5 mb-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                Terms & Conditions
              </p>
              <span className="hidden print:inline text-[10px] text-slate-500 font-mono-num">
                {owner.brandName} · {number}
              </span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-700 leading-relaxed">
              {terms.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ol>
          </div>
        )}

        {notes && (
          <div className="pt-3 border-t border-slate-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#0B1F3A] mb-1">
              Notes
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">{notes}</p>
          </div>
        )}

        {/* SIGNATURE BLOCK */}
        <div className="pt-8 print:pt-5 grid grid-cols-2 gap-8 items-end print-avoid-break">
          <div>
            <div className="h-12 border-b border-slate-300" />
            <p className="text-xs font-bold text-slate-900 mt-2">Client Acceptance</p>
            <p className="text-[11px] text-slate-500">{client.name}</p>
          </div>

          <div className="text-right">
            <div className="h-12 border-b border-slate-300 flex items-end justify-end pb-1">
              {owner.signatureUrl ? (
                <img
                  src={owner.signatureUrl}
                  alt={`${owner.name} signature`}
                  referrerPolicy="no-referrer"
                  className="max-h-10 object-contain"
                />
              ) : (
                <span className="text-base font-serif-display italic font-medium text-[#15803D]">
                  {owner.name}
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-slate-900 mt-2">{owner.name}</p>
            <p className="text-[11px] text-slate-500">
              {owner.designation} · {owner.brandName}
            </p>
          </div>
        </div>
      </div>

      {/* FOOTER (3 columns with icons, repeated on every printed page, no vertical lines) */}
      <footer
        data-testid="quotation-footer"
        className="print-running-footer border-t border-slate-200 bg-white"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3">
          <div className="px-4 py-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-600 min-w-0">
            <Globe className="w-3.5 h-3.5 text-[#16A34A] shrink-0" aria-hidden="true" />
            <span className="truncate">{owner.website || '—'}</span>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-600 min-w-0">
            <Mail className="w-3.5 h-3.5 text-[#16A34A] shrink-0" aria-hidden="true" />
            <span className="truncate">{owner.email || '—'}</span>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-center gap-2 text-[11px] text-slate-600 min-w-0">
            <Phone className="w-3.5 h-3.5 text-[#16A34A] shrink-0" aria-hidden="true" />
            <span className="truncate font-mono-num">{owner.mobile || '—'}</span>
          </div>
        </div>
      </footer>
    </article>
  );
};

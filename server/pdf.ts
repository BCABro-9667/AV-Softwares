import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { CalculatedItem, QuotationTotals, TaxMode } from '../src/lib/calc';
import { formatMoney, formatNumberIN } from '../src/lib/money';
import type { PdfTemplate, SettingsData } from '../src/schemas/index';
import { isAllowedCloudinaryUrl, toPdfFriendlyCloudinaryUrl } from './cloudinary';

export interface PdfQuotationPayload {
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
  clientSnapshot: {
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
  };
}

const FONT_PATHS = {
  sansRegular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  sansBold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  serifRegular: '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
  serifBold: '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
};

function decodeDataUrlImage(dataUrl?: string): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 2 * 1024 * 1024) return null;
  return buf;
}

const OFFICIAL_LOGO_FS_PATH = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'AV-Green-Full-HD_94b115f4.png',
);

async function resolveImageBuffer(url?: string, fallbackOfficialLogo = false): Promise<Buffer | null> {
  if ((!url || url === '/assets/aistudio/AV-Green-Full-HD_94b115f4.png') && (fallbackOfficialLogo || url)) {
    try {
      if (fs.existsSync(OFFICIAL_LOGO_FS_PATH)) {
        return fs.readFileSync(OFFICIAL_LOGO_FS_PATH);
      }
    } catch {
      return null;
    }
  }
  if (!url || typeof url !== 'string') return null;
  if (url.startsWith('data:image/')) {
    return decodeDataUrlImage(url);
  }
  if (isAllowedCloudinaryUrl(url)) {
    try {
      const targetUrl = toPdfFriendlyCloudinaryUrl(url);
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength > 2 * 1024 * 1024) return null;
      return Buffer.from(arr);
    } catch {
      return null;
    }
  }
  return null;
}

function fmtDateDisplay(iso: string): string {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[Number(parts[1]) - 1] ?? parts[1];
  return `${parts[2]} ${m} ${parts[0]}`;
}

export async function generateQuotationPdfBuffer(
  quotation: PdfQuotationPayload,
  settings: SettingsData,
): Promise<Buffer> {
  const [logoBuf, sigBuf, customQrBuf] = await Promise.all([
    resolveImageBuffer(settings.logoUrl, true),
    resolveImageBuffer(settings.signatureUrl, false),
    resolveImageBuffer(settings.paymentQrUrl, false),
  ]);

  let upiQrBuffer: Buffer | null = null;
  const upiId = quotation.paymentInfo?.upi || settings.bank.upi;
  if (quotation.includePaymentInfo) {
    if (customQrBuf) {
      upiQrBuffer = customQrBuf;
    } else if (upiId) {
      try {
        const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
          settings.profile.name,
        )}&am=${quotation.totals.grandTotal.toFixed(2)}&cu=${quotation.currency}&tn=${encodeURIComponent(
          quotation.number,
        )}`;
        upiQrBuffer = await QRCode.toBuffer(upiUri, {
          width: 140,
          margin: 1,
          color: { dark: '#0B1F3A', light: '#FFFFFF' },
        });
      } catch {
        upiQrBuffer = null;
      }
    }
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 52, left: 44, right: 44 },
      bufferPages: true,
      info: {
        Title: `${quotation.number} - ${quotation.clientSnapshot.name}`,
        Author: settings.profile.name,
        Subject: quotation.projectName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Register fonts with Rupee glyph support
    const hasSans = fs.existsSync(FONT_PATHS.sansRegular) && fs.existsSync(FONT_PATHS.sansBold);
    const hasSerif = fs.existsSync(FONT_PATHS.serifRegular) && fs.existsSync(FONT_PATHS.serifBold);
    if (hasSans) {
      doc.registerFont('Body', FONT_PATHS.sansRegular);
      doc.registerFont('BodyBold', FONT_PATHS.sansBold);
    }
    if (hasSerif) {
      doc.registerFont('Serif', FONT_PATHS.serifRegular);
      doc.registerFont('SerifBold', FONT_PATHS.serifBold);
    }

    const fBody = hasSans ? 'Body' : 'Helvetica';
    const fBold = hasSans ? 'BodyBold' : 'Helvetica-Bold';
    const fHeading = fBold;

    const NAVY = '#0B1F3A';
    const GREEN = '#16A34A';
    const TEXT = '#0F172A';
    const MUTED = '#64748B';
    const BORDER = '#CBD5E1';
    const SURFACE = '#F8FAFC';

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const left = 44;
    const right = pageWidth - 44;
    const contentW = right - left;
    const maxY = pageHeight - 62;

    const drawDraftWatermark = () => {
      if (quotation.status === 'draft') {
        doc.save();
        doc.fillColor('#94A3B8').opacity(0.11).font(fBold).fontSize(72);
        doc.translate(pageWidth / 2, pageHeight / 2);
        doc.rotate(-32);
        doc.text('DRAFT', -140, -35, { align: 'center', width: 280 });
        doc.restore();
      }
    };

    drawDraftWatermark();

    // 1. HEADER (Modern Minimal)
    let y = 40;
    if (logoBuf) {
      try {
        doc.image(logoBuf, left, y, { fit: [44, 38], align: 'center', valign: 'center' });
      } catch {}
    } else {
      doc.rect(left, y + 2, 4, 38).fill(GREEN);
    }
    const brandX = logoBuf ? left + 52 : left + 14;
    doc.fillColor(NAVY).font(fBold).fontSize(16).text(settings.profile.brandName, brandX, y);
    let headerTextY = y + 20;
    const identityHeaderLine = [settings.profile.name, settings.profile.designation]
      .filter(Boolean)
      .join(' · ');
    if (identityHeaderLine) {
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(identityHeaderLine, brandX, headerTextY);
      headerTextY += 12;
    }
    const contactHeaderLine = [settings.profile.mobile, settings.profile.email]
      .filter(Boolean)
      .join(' · ');
    if (contactHeaderLine) {
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(contactHeaderLine, brandX, headerTextY);
      headerTextY += 12;
    }
    if (settings.profile.website) {
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(settings.profile.website, brandX, headerTextY);
      headerTextY += 12;
    }

    doc.fillColor(NAVY).font(fBold).fontSize(18).text('QUOTATION', left, y, {
      width: contentW,
      align: 'right',
    });
    doc.fillColor(GREEN).font(fBold).fontSize(10).text(quotation.number, left, y + 22, {
      width: contentW,
      align: 'right',
    });
    doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(
      `Issued: ${fmtDateDisplay(quotation.date)}`,
      left,
      y + 36,
      { width: contentW, align: 'right' },
    );
    y += 64;
    doc.moveTo(left, y).lineTo(right, y).strokeColor(BORDER).lineWidth(0.75).stroke();
    y += 14;

    // 2. CLIENT & META GRID
    const halfW = (contentW - 20) / 2;
    const metaStartY = y;

    doc.fillColor(MUTED).font(fBold).fontSize(7.5).text('QUOTATION FOR', left, y);
    let cy = y + 12;
    doc.fillColor(TEXT).font(fBold).fontSize(10.5).text(quotation.clientSnapshot.name, left, cy, { width: halfW });
    cy = doc.y + 2;
    doc.fillColor(MUTED).font(fBody).fontSize(8.5);
    if (quotation.clientSnapshot.contactPerson) {
      doc.text(`Attn: ${quotation.clientSnapshot.contactPerson}`, left, cy, { width: halfW });
      cy = doc.y + 1;
    }
    if (quotation.clientSnapshot.address) {
      doc.text(quotation.clientSnapshot.address, left, cy, { width: halfW });
      cy = doc.y + 1;
    }
    const contactLine = [quotation.clientSnapshot.mobile, quotation.clientSnapshot.email]
      .filter(Boolean)
      .join('  ·  ');
    if (contactLine) {
      doc.text(contactLine, left, cy, { width: halfW });
      cy = doc.y + 1;
    }
    if (quotation.clientSnapshot.gstin || quotation.clientSnapshot.state) {
      const taxInfo = [
        quotation.clientSnapshot.gstin ? `GSTIN: ${quotation.clientSnapshot.gstin}` : '',
        quotation.clientSnapshot.state ? `Place of Supply: ${quotation.clientSnapshot.state}` : '',
      ]
        .filter(Boolean)
        .join('  |  ');
      doc.fillColor(TEXT).text(taxInfo, left, cy, { width: halfW });
      cy = doc.y + 1;
    }

    // Right column meta
    const rx = left + halfW + 20;
    let ry = metaStartY;
    const metaPairs: [string, string][] = [
      ['Quotation No:', quotation.number],
      ['Issue Date:', fmtDateDisplay(quotation.date)],
      ['Valid Until:', fmtDateDisplay(quotation.validUntil)],
      ['Status:', quotation.status.toUpperCase()],
      [
        'Tax Regime:',
        quotation.taxMode === 'intra'
          ? 'Intra-State (CGST + SGST)'
          : quotation.taxMode === 'inter'
            ? 'Inter-State (IGST)'
            : 'Non-GST / Zero Rated',
      ],
    ];
    for (const [k, v] of metaPairs) {
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(k, rx, ry, { width: 85 });
      const labelEndY = doc.y;
      doc.fillColor(TEXT).font(fBold).fontSize(8.5).text(v, rx + 85, ry, {
        width: halfW - 93,
        align: 'right',
      });
      ry = Math.max(ry + 14, labelEndY + 2, doc.y + 2);
    }

    y = Math.max(cy, ry) + 14;

    // 3. PROJECT SUMMARY
    doc.moveTo(left, y).lineTo(right, y).strokeColor(BORDER).lineWidth(0.5).stroke();
    y += 10;
    doc.fillColor(NAVY).font(fHeading).fontSize(11).text(quotation.projectName, left, y, { width: contentW });
    y = doc.y + 3;
    if (quotation.projectDescription) {
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(quotation.projectDescription, left, y, {
        width: contentW,
      });
      y = doc.y + 8;
    } else {
      y += 4;
    }

    // 4. ITEMS TABLE
    const colWidths = {
      idx: 22,
      desc: 174,
      qty: 40,
      unit: 54,
      rate: 66,
      disc: 46,
      tax: 36,
      amount: contentW - (22 + 174 + 40 + 54 + 66 + 46 + 36),
    };

    const drawTableHeader = (startY: number) => {
      doc.rect(left, startY, contentW, 24).fill('#42D975');

      let x = left + 6;
      doc.fillColor('#052E16').font(fBold).fontSize(7.5);
      doc.text('#', x, startY + 8, { width: colWidths.idx - 6 });
      x += colWidths.idx;
      doc.text('ITEM & DESCRIPTION', x, startY + 8, { width: colWidths.desc - 4 });
      x += colWidths.desc;
      doc.text('QTY', x, startY + 8, { width: colWidths.qty - 6, align: 'right' });
      x += colWidths.qty;
      doc.text('UNIT', x + 6, startY + 8, { width: colWidths.unit - 6, lineBreak: false });
      x += colWidths.unit;
      doc.text('RATE', x, startY + 8, { width: colWidths.rate - 4, align: 'right' });
      x += colWidths.rate;
      doc.text('DISC', x, startY + 8, { width: colWidths.disc - 4, align: 'right' });
      x += colWidths.disc;
      doc.text('GST', x, startY + 8, { width: colWidths.tax - 4, align: 'right' });
      x += colWidths.tax;
      doc.text('AMOUNT', x, startY + 8, { width: colWidths.amount - 8, align: 'right' });

      return startY + 26;
    };

    y = drawTableHeader(y);

    quotation.items.forEach((item, index) => {
      doc.font(fBold).fontSize(8.5);
      const nameH = doc.heightOfString(item.name, { width: colWidths.desc - 8 });
      doc.font(fBody).fontSize(7.5);
      const descH = item.description
        ? doc.heightOfString(item.description, { width: colWidths.desc - 8 }) + 2
        : 0;
      const rowH = Math.max(24, nameH + descH + 12);

      if (y + rowH > maxY) {
        doc.addPage();
        drawDraftWatermark();
        y = drawTableHeader(44);
      }

      doc.rect(left, y, contentW, rowH).fill('#FFFFFF');

      let x = left + 4;
      doc.fillColor(MUTED).font(fBody).fontSize(8).text(String(index + 1), x, y + 6, { width: colWidths.idx - 4 });
      x += colWidths.idx;

      doc.fillColor(TEXT).font(fBold).fontSize(8.5).text(item.name, x, y + 6, { width: colWidths.desc - 8 });
      if (item.description) {
        doc.fillColor(MUTED).font(fBody).fontSize(7.5).text(item.description, x, y + 6 + nameH + 2, {
          width: colWidths.desc - 8,
        });
      }
      x += colWidths.desc;

      doc.fillColor(TEXT).font(fBody).fontSize(8).text(formatNumberIN(item.quantityNum, item.quantityNum % 1 === 0 ? 0 : 2), x, y + 6, {
        width: colWidths.qty - 6,
        align: 'right',
      });
      x += colWidths.qty;
      doc.fillColor(MUTED).text(item.unit, x + 6, y + 6, {
        width: colWidths.unit - 6,
        lineBreak: false,
        ellipsis: true,
      });
      x += colWidths.unit;
      doc.fillColor(TEXT).text(formatNumberIN(item.rateNum), x, y + 6, {
        width: colWidths.rate - 4,
        align: 'right',
      });
      x += colWidths.rate;

      const discLabel =
        item.discountNum > 0
          ? item.discountType === 'percent'
            ? `${item.discountNum}%`
            : formatNumberIN(item.itemDiscount)
          : '—';
      doc.fillColor(MUTED).text(discLabel, x, y + 6, {
        width: colWidths.disc - 4,
        align: 'right',
      });
      x += colWidths.disc;

      doc.text(quotation.taxMode === 'none' ? '0%' : `${item.taxPercentNum}%`, x, y + 6, {
        width: colWidths.tax - 4,
        align: 'right',
      });
      x += colWidths.tax;

      doc.fillColor(TEXT).font(fBold).fontSize(8.5).text(formatNumberIN(item.net), x, y + 6, {
        width: colWidths.amount - 6,
        align: 'right',
      });

      y += rowH;
      doc.moveTo(left, y).lineTo(right, y).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    });

    y += 14;

    // 5. FINANCIAL SUMMARY + TAX BREAKUP (keep together)
    const totalsBlockH = 165;
    if (y + totalsBlockH > maxY) {
      doc.addPage();
      drawDraftWatermark();
      y = 44;
    }

    const summaryW = 225;
    const summaryX = right - summaryW;
    const leftNoteW = contentW - summaryW - 20;

    // Left: Amount in words & Tax breakup
    let ly = y;
    doc.fillColor(MUTED).font(fBold).fontSize(7.5).text('AMOUNT IN WORDS', left, ly);
    ly += 11;
    doc.fillColor(TEXT).font(fBold).fontSize(8.5).text(
      quotation.totals.amountInWords.replace(/^Indian Rupees\s+/i, ''),
      left,
      ly,
      { width: leftNoteW },
    );
    ly = doc.y + 12;

    if (quotation.taxMode !== 'none' && quotation.totals.taxBreakup.length > 0) {
      doc.fillColor(MUTED).font(fBold).fontSize(7.5).text('TAX BREAKUP BY GST RATE', left, ly);
      ly += 10;
      for (const tb of quotation.totals.taxBreakup) {
        const line =
          quotation.taxMode === 'intra'
            ? `${tb.rate}% GST on ${formatMoney(tb.taxableAmount, quotation.currency)}: CGST ${formatMoney(
                tb.cgst,
                quotation.currency,
              )} + SGST ${formatMoney(tb.sgst, quotation.currency)}`
            : `${tb.rate}% IGST on ${formatMoney(tb.taxableAmount, quotation.currency)}: ${formatMoney(
                tb.igst,
                quotation.currency,
              )}`;
        doc.fillColor(MUTED).font(fBody).fontSize(7.5).text(line, left, ly, { width: leftNoteW });
        ly = doc.y + 2;
      }
    }

    // Right: Totals summary box
    let sy = y;
    const summaryRows: [string, string, boolean?][] = [
      ['Subtotal', formatMoney(quotation.totals.subtotal, quotation.currency)],
    ];
    if (quotation.totals.itemDiscounts > 0) {
      summaryRows.push(['Item Discounts', `-${formatMoney(quotation.totals.itemDiscounts, quotation.currency)}`]);
    }
    if (quotation.totals.additionalDiscount > 0) {
      summaryRows.push([
        'Additional Discount',
        `-${formatMoney(quotation.totals.additionalDiscount, quotation.currency)}`,
      ]);
    }
    summaryRows.push(['Taxable Amount', formatMoney(quotation.totals.taxableAmount, quotation.currency)]);
    if (quotation.taxMode === 'intra') {
      summaryRows.push(['CGST', formatMoney(quotation.totals.cgst, quotation.currency)]);
      summaryRows.push(['SGST', formatMoney(quotation.totals.sgst, quotation.currency)]);
    } else if (quotation.taxMode === 'inter') {
      summaryRows.push(['IGST', formatMoney(quotation.totals.igst, quotation.currency)]);
    }
    if (quotation.totals.shipping > 0) {
      summaryRows.push(['Shipping / Extra Charges', formatMoney(quotation.totals.shipping, quotation.currency)]);
    }
    if (quotation.totals.roundOff !== 0) {
      const ro = quotation.totals.roundOff;
      summaryRows.push([
        'Round Off',
        `${ro > 0 ? '+' : ''}${formatMoney(ro, quotation.currency)}`,
      ]);
    }

    const boxHeight = summaryRows.length * 16 + 38;

    for (const [label, val] of summaryRows) {
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(label, summaryX + 8, sy, { width: 115 });
      doc.fillColor(TEXT).font(fBody).fontSize(8.5).text(val, summaryX + 120, sy, {
        width: summaryW - 128,
        align: 'right',
      });
      sy += 16;
    }

    sy += 4;
    doc.rect(summaryX, sy, summaryW, 26).fill(SURFACE);
    doc.fillColor(NAVY).font(fBold).fontSize(9.5).text(
      'GRAND TOTAL',
      summaryX + 8,
      sy + 8,
      { width: 95 },
    );
    doc.fillColor(GREEN).font(fBold).fontSize(10.5).text(
      formatMoney(quotation.totals.grandTotal, quotation.currency),
      summaryX + 100,
      sy + 7,
      { width: summaryW - 108, align: 'right' },
    );

    y = Math.max(ly, sy + 34) + 12;

    // 6. PAYMENT TERMS, DELIVERY TIMELINE & BANK/UPI
    if (quotation.paymentTerms || quotation.deliveryTimeline || quotation.includePaymentInfo) {
      if (y + 105 > maxY) {
        doc.addPage();
        drawDraftWatermark();
        y = 44;
      }
      doc.moveTo(left, y).lineTo(right, y).strokeColor(BORDER).lineWidth(0.5).stroke();
      y += 10;

      const infoLeftW = upiQrBuffer ? contentW - 88 : contentW;
      let iy = y;
      if (quotation.paymentTerms || quotation.deliveryTimeline) {
        doc.fillColor(NAVY).font(fBold).fontSize(8).text('SCHEDULE & PAYMENT TERMS', left, iy);
        iy += 12;
        if (quotation.paymentTerms) {
          doc.fillColor(TEXT).font(fBody).fontSize(8).text(`Payment Terms: ${quotation.paymentTerms}`, left, iy, {
            width: infoLeftW,
          });
          iy = doc.y + 2;
        }
        if (quotation.deliveryTimeline) {
          doc.fillColor(TEXT).font(fBody).fontSize(8).text(
            `Delivery Timeline: ${quotation.deliveryTimeline}`,
            left,
            iy,
            { width: infoLeftW },
          );
          iy = doc.y + 6;
        }
      }

      if (quotation.includePaymentInfo) {
        const bank = { ...settings.bank, ...(quotation.paymentInfo ?? {}) };
        doc.fillColor(NAVY).font(fBold).fontSize(8).text('PAYMENT INFORMATION', left, iy);
        iy += 12;
        const bankRows: Array<[string, string]> = [];
        if (bank.bankName) bankRows.push(['Bank:', bank.bankName]);
        if (bank.accountName) bankRows.push(['Account Name:', bank.accountName]);
        if (bank.accountNumber) bankRows.push(['A/C No:', bank.accountNumber]);
        if (bank.ifsc) bankRows.push(['IFSC:', bank.ifsc]);
        if (bank.upi) bankRows.push(['UPI ID:', bank.upi]);

        const labelColW = 86;
        const valueColW = Math.max(80, infoLeftW - labelColW);
        for (const [label, value] of bankRows) {
          doc.fillColor(TEXT).font(fBold).fontSize(8).text(label, left, iy, {
            width: labelColW - 6,
            continued: false,
          });
          const labelEndY = doc.y;
          doc.fillColor(MUTED).font(fBody).fontSize(8).text(value, left + labelColW, iy, {
            width: valueColW,
          });
          const valueEndY = doc.y;
          iy = Math.max(labelEndY, valueEndY) + 3;
        }
        iy += 3;
      }

      if (upiQrBuffer) {
        try {
          doc.image(upiQrBuffer, right - 72, y, { width: 68, height: 68 });
          doc.fillColor(MUTED).font(fBody).fontSize(6.5).text('Scan to Pay (UPI)', right - 76, y + 70, {
            width: 76,
            align: 'center',
          });
          iy = Math.max(iy, y + 82);
        } catch {}
      }

      y = iy + 10;
    }

    // 7. TERMS & CONDITIONS (Always on a dedicated new page)
    if (quotation.terms.length > 0) {
      doc.addPage();
      drawDraftWatermark();
      y = 48;
      doc.fillColor('#15803D').font(fBold).fontSize(11).text('TERMS & CONDITIONS', left, y);
      doc.fillColor(MUTED).font(fBody).fontSize(8.5).text(
        `${settings.profile.brandName} · ${quotation.number}`,
        left,
        y + 2,
        { width: contentW, align: 'right' },
      );
      y += 18;
      doc.moveTo(left, y).lineTo(right, y).strokeColor('#15803D').lineWidth(1).stroke();
      y += 14;
      doc.fillColor(MUTED).font(fBody).fontSize(8.5);
      quotation.terms.forEach((term, idx) => {
        const line = `${idx + 1}. ${term}`;
        const h = doc.heightOfString(line, { width: contentW });
        if (y + h + 6 > maxY) {
          doc.addPage();
          drawDraftWatermark();
          y = 44;
        }
        doc.fillColor(TEXT).font(fBody).fontSize(8.5).text(line, left, y, { width: contentW });
        y = doc.y + 5;
      });
      y += 10;
    }

    if (quotation.notes) {
      const h = doc.heightOfString(quotation.notes, { width: contentW });
      if (y + h + 24 > maxY) {
        doc.addPage();
        drawDraftWatermark();
        y = 44;
      }
      doc.fillColor(NAVY).font(fBold).fontSize(8).text('NOTES', left, y);
      y += 11;
      doc.fillColor(MUTED).font(fBody).fontSize(8).text(quotation.notes, left, y, { width: contentW });
      y = doc.y + 12;
    }

    // 8. SIGNATURE & ACCEPTANCE BLOCK (keep together)
    if (y + 84 > maxY) {
      doc.addPage();
      drawDraftWatermark();
      y = 44;
    }
    y += 10;
    const sigW = 190;
    // Left: Client Acceptance
    doc.moveTo(left, y + 42).lineTo(left + sigW, y + 42).strokeColor(BORDER).lineWidth(0.75).stroke();
    doc.fillColor(TEXT).font(fBold).fontSize(8).text('Client Acceptance', left, y + 48);
    doc.fillColor(MUTED).font(fBody).fontSize(7.5).text(quotation.clientSnapshot.name, left, y + 60, {
      width: sigW,
    });

    // Right: Authorized Signatory
    const authX = right - sigW;
    if (sigBuf) {
      try {
        doc.image(sigBuf, authX + 20, y + 2, { fit: [140, 36] });
      } catch {}
    } else {
      doc.fillColor('#15803D').font(hasSerif ? 'Serif' : fBold).fontSize(13).text(
        settings.profile.name,
        authX,
        y + 18,
        { width: sigW, align: 'right' },
      );
    }
    doc.moveTo(authX, y + 42).lineTo(right, y + 42).strokeColor(BORDER).lineWidth(0.75).stroke();
    doc.fillColor(TEXT).font(fBold).fontSize(8).text(settings.profile.name, authX, y + 48, {
      width: sigW,
      align: 'right',
    });
    doc.fillColor(MUTED).font(fBody).fontSize(7.5).text(
      `${settings.profile.designation} · ${settings.profile.brandName}`,
      authX,
      y + 60,
      { width: sigW, align: 'right' },
    );

    // 9. FOOTER WITH 3-BOX ICONS & PAGE NUMBERS ON EVERY PAGE
    const range = doc.bufferedPageRange();
    const boxW = contentW / 3;
    const boxY = pageHeight - 42;
    const boxH = 24;

    const drawFooterIcon = (kind: 'globe' | 'mail' | 'phone', cx: number, cy: number) => {
      doc.save();
      doc.strokeColor(GREEN).fillColor(GREEN).lineWidth(0.8);
      if (kind === 'globe') {
        doc.circle(cx, cy, 4.2).stroke();
        doc.moveTo(cx - 4.2, cy).lineTo(cx + 4.2, cy).stroke();
        doc.ellipse(cx, cy, 2, 4.2).stroke();
      } else if (kind === 'mail') {
        doc.roundedRect(cx - 4.5, cy - 3.2, 9, 6.4, 0.8).stroke();
        doc.moveTo(cx - 4.5, cy - 2.6).lineTo(cx, cy + 0.6).lineTo(cx + 4.5, cy - 2.6).stroke();
      } else {
        doc.roundedRect(cx - 3.2, cy - 4.4, 6.4, 8.8, 1.2).stroke();
        doc.moveTo(cx - 1.2, cy + 2.6).lineTo(cx + 1.2, cy + 2.6).stroke();
      }
      doc.restore();
    };

    const footerColumns: Array<{ kind: 'globe' | 'mail' | 'phone'; text: string }> = [
      { kind: 'globe', text: settings.profile.website || '—' },
      { kind: 'mail', text: settings.profile.email || '—' },
      { kind: 'phone', text: settings.profile.mobile || '—' },
    ];

    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      doc.fillColor(MUTED).font(fBody).fontSize(7).text(
        `Page ${i + 1} of ${range.count}`,
        left,
        boxY - 12,
        { width: contentW, align: 'right', lineBreak: false },
      );

      doc.moveTo(left, boxY).lineTo(right, boxY).strokeColor(BORDER).lineWidth(0.75).stroke();
      doc
        .moveTo(left, boxY + boxH)
        .lineTo(right, boxY + boxH)
        .strokeColor('#E2E8F0')
        .lineWidth(0.5)
        .stroke();

      footerColumns.forEach((col, colIdx) => {
        const bx = left + colIdx * boxW;
        drawFooterIcon(col.kind, bx + 14, boxY + boxH / 2);
        doc
          .fillColor('#475569')
          .font(fBody)
          .fontSize(7.5)
          .text(col.text, bx + 24, boxY + 8, {
            width: boxW - 28,
            lineBreak: false,
            ellipsis: true,
          });
      });

      doc.page.margins.bottom = prevBottom;
    }

    doc.end();
  });
}

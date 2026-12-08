import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuotationTotals } from '../src/lib/calc';
import { generateQuotationPdfBuffer, type PdfQuotationPayload } from './pdf';
import { DEFAULT_SETTINGS } from './seed';

test('generateQuotationPdfBuffer places Terms & Conditions on a dedicated new page', async () => {
  const calc = calculateQuotationTotals({
    items: [
      {
        id: 'i1',
        name: 'Web Application',
        description: 'Core build',
        quantity: 1,
        unit: 'lot',
        rate: 10000,
        discountType: 'percent',
        discount: 0,
        taxPercent: 18,
        order: 0,
      },
    ],
    additionalDiscount: { type: 'amount', value: 0 },
    shipping: 0,
    taxMode: 'intra',
    enableRoundOff: false,
    currency: 'INR',
  });

  const payload: PdfQuotationPayload = {
    number: 'AVQ-2026-999',
    status: 'sent',
    date: '2026-12-07',
    validUntil: '2026-12-22',
    projectName: 'Portal Modernization',
    projectDescription: 'Single-item quote with terms and UPI QR',
    paymentTerms: '50% advance',
    deliveryTimeline: '2 weeks',
    currency: 'INR',
    taxMode: 'intra',
    clientSnapshot: {
      name: 'Acme Tech Pvt Ltd',
      contactPerson: 'Neha',
      state: 'Haryana',
    },
    items: [
      {
        ...calc.items[0],
        quantityNum: 36,
        unit: 'Months',
      },
    ],
    totals: calc.totals,
    terms: ['This quotation is valid for 15 days.', 'Payment due within 7 days of milestone.'],
    notes: 'Thank you for considering our proposal.',
    template: 'modern',
    includePaymentInfo: true,
    paymentInfo: DEFAULT_SETTINGS.bank,
  };

  assert.ok(
    !calc.totals.amountInWords.includes('Indian Rupees'),
    `amountInWords should not include Indian Rupees prefix, got: ${calc.totals.amountInWords}`,
  );
  const buf = await generateQuotationPdfBuffer(payload, DEFAULT_SETTINGS);
  const raw = buf.toString('latin1');
  assert.ok(raw.startsWith('%PDF-'), 'Should emit valid PDF header');
  const pageCount = (raw.match(/\/Type \/Page\b/g) || []).length;
  assert.equal(pageCount, 2, `Expected exact 2 pages (no trailing blank footer page), got ${pageCount}`);
});

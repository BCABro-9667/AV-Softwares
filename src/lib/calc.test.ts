import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuotationTotals, deriveTaxMode } from './calc';

test('deriveTaxMode matches intra, inter, and disabled GST correctly', () => {
  assert.equal(deriveTaxMode('Haryana', 'Haryana', true), 'intra');
  assert.equal(deriveTaxMode('Haryana', 'haryana ', true), 'intra');
  assert.equal(deriveTaxMode('Haryana', 'Maharashtra', true), 'inter');
  assert.equal(deriveTaxMode('Haryana', 'Haryana', false), 'none');
});

test('calculates intra-state CGST/SGST and item/additional discounts accurately without float drift', () => {
  const result = calculateQuotationTotals({
    items: [
      {
        id: '1',
        name: 'Web App Architecture',
        quantity: 2,
        unit: 'hrs',
        rate: 1500.5,
        discountType: 'percent',
        discount: 10,
        taxPercent: 18,
      },
      {
        id: '2',
        name: 'API Integration',
        quantity: 1,
        unit: 'lot',
        rate: 2000,
        discountType: 'amount',
        discount: 200,
        taxPercent: 18,
      },
    ],
    additionalDiscount: { type: 'amount', value: 450.09 },
    shipping: 100,
    taxMode: 'intra',
    enableRoundOff: false,
    currency: 'INR',
  });

  // Line 1: gross 3001.00, 10% disc = 300.10, net = 2700.90
  // Line 2: gross 2000.00, disc = 200.00, net = 1800.00
  // Subtotal = 5001.00, itemDiscounts = 500.10, afterItemDiscount = 4500.90
  // AdditionalDiscount = 450.09 -> taxableAmount = 4050.81
  assert.equal(result.totals.subtotal, 5001);
  assert.equal(result.totals.itemDiscounts, 500.1);
  assert.equal(result.totals.afterItemDiscount, 4500.9);
  assert.equal(result.totals.additionalDiscount, 450.09);
  assert.equal(result.totals.taxableAmount, 4050.81);
  assert.equal(result.totals.cgst + result.totals.sgst, result.totals.totalTax);
  assert.equal(result.totals.igst, 0);
  assert.equal(result.totals.shipping, 100);
  assert.equal(
    result.totals.grandTotal,
    Number((result.totals.taxableAmount + result.totals.totalTax + 100).toFixed(2)),
  );
});

test('caps discounts at gross/net and computes inter-state IGST across mixed rates', () => {
  const result = calculateQuotationTotals({
    items: [
      {
        id: '1',
        name: 'Item A',
        quantity: 1,
        unit: 'nos',
        rate: 1000,
        discountType: 'amount',
        discount: 5000, // exceeds gross -> capped at 1000
        taxPercent: 18,
      },
      {
        id: '2',
        name: 'Item B',
        quantity: 1,
        unit: 'nos',
        rate: 1000,
        discountType: 'percent',
        discount: 0,
        taxPercent: 12,
      },
    ],
    additionalDiscount: { type: 'percent', value: 10 },
    shipping: 0,
    taxMode: 'inter',
    enableRoundOff: true,
  });

  assert.equal(result.items[0].net, 0);
  assert.equal(result.items[1].net, 1000);
  assert.equal(result.totals.additionalDiscount, 100);
  assert.equal(result.totals.taxableAmount, 900);
  assert.equal(result.totals.cgst, 0);
  assert.equal(result.totals.sgst, 0);
  assert.equal(result.totals.igst, 108); // 12% of 900
  assert.equal(result.totals.grandTotal, 1008);
  assert.equal(result.totals.roundOff, 0);
});

test('roundOff rounds grandTotal to nearest rupee accurately', () => {
  const result = calculateQuotationTotals({
    items: [
      {
        id: '1',
        name: 'Consulting',
        quantity: 1,
        unit: 'nos',
        rate: 100.4,
        discountType: 'amount',
        discount: 0,
        taxPercent: 18,
      },
    ],
    taxMode: 'intra',
    enableRoundOff: true,
  });
  // taxable = 100.40, tax = 18.07 -> preRound = 118.47 -> roundOff = -0.47, grandTotal = 118
  assert.equal(result.totals.totalTax, 18.07);
  assert.equal(result.totals.grandTotal, 118);
  assert.equal(result.totals.roundOff, -0.47);
});

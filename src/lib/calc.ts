import Decimal from 'decimal.js';
import { round2, toDecimal, toMoneyNumber } from './money';
import { amountInWordsINR } from './number-to-words';

export type DiscountType = 'percent' | 'amount';
export type TaxMode = 'intra' | 'inter' | 'none';

export interface CalcItemInput {
  id: string;
  name: string;
  description?: string;
  quantity: number | string;
  unit: string;
  rate: number | string;
  discountType: DiscountType;
  discount: number | string;
  taxPercent: number | string;
  order?: number;
}

export interface CalculatedItem extends CalcItemInput {
  quantityNum: number;
  rateNum: number;
  discountNum: number;
  taxPercentNum: number;
  gross: number;
  itemDiscount: number;
  net: number;
  proportionalAdditionalDiscount: number;
  taxableValue: number;
  lineTax: number;
  lineTotal: number;
}

export interface TaxBreakupRow {
  rate: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface QuotationTotals {
  subtotal: number;
  itemDiscounts: number;
  afterItemDiscount: number;
  additionalDiscount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  shipping: number;
  roundOff: number;
  grandTotal: number;
  amountInWords: string;
  taxBreakup: TaxBreakupRow[];
}

export interface CalculationResult {
  items: CalculatedItem[];
  totals: QuotationTotals;
}

export function deriveTaxMode(
  ownerState?: string | null,
  clientState?: string | null,
  gstEnabled = true,
): TaxMode {
  if (!gstEnabled) return 'none';
  if (!ownerState || !clientState) return 'intra';
  return ownerState.trim().toLowerCase() === clientState.trim().toLowerCase()
    ? 'intra'
    : 'inter';
}

export function calculateQuotationTotals(params: {
  items: CalcItemInput[];
  additionalDiscount?: { type: DiscountType; value: number | string };
  shipping?: number | string;
  taxMode?: TaxMode;
  enableRoundOff?: boolean;
  currency?: string;
}): CalculationResult {
  const {
    items,
    additionalDiscount = { type: 'amount', value: 0 },
    shipping = 0,
    taxMode = 'intra',
    enableRoundOff = false,
    currency = 'INR',
  } = params;

  const linePrelims = items.map((item, idx) => {
    const qty = Decimal.max(0, toDecimal(item.quantity));
    const rate = Decimal.max(0, toDecimal(item.rate));
    const gross = round2(qty.times(rate));

    const rawDisc = Decimal.max(0, toDecimal(item.discount));
    const itemDiscountRaw =
      item.discountType === 'percent'
        ? gross.times(Decimal.min(100, rawDisc)).div(100)
        : rawDisc;
    const itemDiscount = round2(Decimal.min(gross, itemDiscountRaw));
    const net = round2(gross.minus(itemDiscount));
    const taxPercent =
      taxMode === 'none' ? new Decimal(0) : Decimal.max(0, toDecimal(item.taxPercent));

    return {
      item,
      order: item.order ?? idx,
      qty,
      rate,
      rawDisc,
      gross,
      itemDiscount,
      net,
      taxPercent,
    };
  });

  const subtotal = round2(
    linePrelims.reduce((acc, l) => acc.plus(l.gross), new Decimal(0)),
  );
  const itemDiscounts = round2(
    linePrelims.reduce((acc, l) => acc.plus(l.itemDiscount), new Decimal(0)),
  );
  const afterItemDiscount = round2(subtotal.minus(itemDiscounts));

  const addDiscRaw = Decimal.max(0, toDecimal(additionalDiscount.value));
  const addDiscUnclamped =
    additionalDiscount.type === 'percent'
      ? afterItemDiscount.times(Decimal.min(100, addDiscRaw)).div(100)
      : addDiscRaw;
  const totalAdditionalDiscount = round2(Decimal.min(afterItemDiscount, addDiscUnclamped));
  const taxableAmount = round2(afterItemDiscount.minus(totalAdditionalDiscount));

  // Distribute additional discount proportionally across lines with net > 0
  let lastPositiveIdx = -1;
  for (let i = 0; i < linePrelims.length; i++) {
    if (linePrelims[i].net.gt(0)) lastPositiveIdx = i;
  }

  let distributedSoFar = new Decimal(0);
  const calculatedItems: CalculatedItem[] = linePrelims.map((l, idx) => {
    let propDisc = new Decimal(0);
    if (afterItemDiscount.gt(0) && l.net.gt(0) && totalAdditionalDiscount.gt(0)) {
      if (idx === lastPositiveIdx) {
        propDisc = round2(totalAdditionalDiscount.minus(distributedSoFar));
      } else {
        propDisc = round2(totalAdditionalDiscount.times(l.net).div(afterItemDiscount));
        distributedSoFar = distributedSoFar.plus(propDisc);
      }
    }
    propDisc = Decimal.max(0, Decimal.min(l.net, propDisc));
    const lineTaxable = round2(l.net.minus(propDisc));
    const lineTax =
      taxMode === 'none'
        ? new Decimal(0)
        : round2(lineTaxable.times(l.taxPercent).div(100));
    const lineTotal = round2(lineTaxable.plus(lineTax));

    return {
      ...l.item,
      order: l.order,
      quantityNum: l.qty.toNumber(),
      rateNum: l.rate.toNumber(),
      discountNum: l.rawDisc.toNumber(),
      taxPercentNum: l.taxPercent.toNumber(),
      gross: toMoneyNumber(l.gross),
      itemDiscount: toMoneyNumber(l.itemDiscount),
      net: toMoneyNumber(l.net),
      proportionalAdditionalDiscount: toMoneyNumber(propDisc),
      taxableValue: toMoneyNumber(lineTaxable),
      lineTax: toMoneyNumber(lineTax),
      lineTotal: toMoneyNumber(lineTotal),
    };
  });

  // Group tax breakup by rate
  const breakupMap = new Map<number, { taxable: Decimal; tax: Decimal }>();
  for (const ci of calculatedItems) {
    if (taxMode === 'none') continue;
    const rate = ci.taxPercentNum;
    const existing = breakupMap.get(rate) ?? {
      taxable: new Decimal(0),
      tax: new Decimal(0),
    };
    existing.taxable = existing.taxable.plus(ci.taxableValue);
    existing.tax = existing.tax.plus(ci.lineTax);
    breakupMap.set(rate, existing);
  }

  const taxBreakup: TaxBreakupRow[] = Array.from(breakupMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rate, val]) => {
      const t = round2(val.tax);
      let cgst = new Decimal(0);
      let sgst = new Decimal(0);
      let igst = new Decimal(0);
      if (taxMode === 'intra') {
        cgst = round2(t.div(2));
        sgst = round2(t.minus(cgst));
      } else if (taxMode === 'inter') {
        igst = t;
      }
      return {
        rate,
        taxableAmount: toMoneyNumber(val.taxable),
        cgst: toMoneyNumber(cgst),
        sgst: toMoneyNumber(sgst),
        igst: toMoneyNumber(igst),
        totalTax: toMoneyNumber(t),
      };
    });

  const totalTax = round2(
    taxBreakup.reduce((acc, r) => acc.plus(r.totalTax), new Decimal(0)),
  );
  const cgst = round2(
    taxBreakup.reduce((acc, r) => acc.plus(r.cgst), new Decimal(0)),
  );
  const sgst = round2(
    taxBreakup.reduce((acc, r) => acc.plus(r.sgst), new Decimal(0)),
  );
  const igst = round2(
    taxBreakup.reduce((acc, r) => acc.plus(r.igst), new Decimal(0)),
  );

  const shippingDec = round2(Decimal.max(0, toDecimal(shipping)));
  const preRoundTotal = round2(taxableAmount.plus(totalTax).plus(shippingDec));

  let roundOff = new Decimal(0);
  let grandTotal = preRoundTotal;
  if (enableRoundOff) {
    grandTotal = preRoundTotal.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    roundOff = round2(grandTotal.minus(preRoundTotal));
  }

  return {
    items: calculatedItems,
    totals: {
      subtotal: toMoneyNumber(subtotal),
      itemDiscounts: toMoneyNumber(itemDiscounts),
      afterItemDiscount: toMoneyNumber(afterItemDiscount),
      additionalDiscount: toMoneyNumber(totalAdditionalDiscount),
      taxableAmount: toMoneyNumber(taxableAmount),
      cgst: toMoneyNumber(cgst),
      sgst: toMoneyNumber(sgst),
      igst: toMoneyNumber(igst),
      totalTax: toMoneyNumber(totalTax),
      shipping: toMoneyNumber(shippingDec),
      roundOff: toMoneyNumber(roundOff),
      grandTotal: toMoneyNumber(grandTotal),
      amountInWords: amountInWordsINR(grandTotal, currency),
      taxBreakup,
    },
  };
}

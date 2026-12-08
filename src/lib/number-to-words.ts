import Decimal from 'decimal.js';
import { round2 } from './money';

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one ? `${TENS[ten]}-${ONES[one]}` : TENS[ten];
}

function threeDigitsToWords(n: number): string {
  if (n === 0) return '';
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(n: number): string {
  if (n === 0) return 'Zero';
  if (n < 0) return `Minus ${integerToIndianWords(Math.abs(n))}`;

  const crore = Math.floor(n / 10_000_000);
  const remAfterCrore = n % 10_000_000;
  const lakh = Math.floor(remAfterCrore / 100_000);
  const remAfterLakh = remAfterCrore % 100_000;
  const thousand = Math.floor(remAfterLakh / 1_000);
  const remAfterThousand = remAfterLakh % 1_000;

  const parts: string[] = [];
  if (crore > 0) {
    parts.push(`${crore >= 100 ? integerToIndianWords(crore) : twoDigitsToWords(crore)} Crore`);
  }
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  }
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  }
  if (remAfterThousand > 0) {
    parts.push(threeDigitsToWords(remAfterThousand));
  }
  return parts.join(' ').trim();
}

export function amountInWordsINR(
  value: number | string | Decimal,
  currency = 'INR',
): string {
  const rounded = round2(value);
  const negative = rounded.isNegative();
  const abs = rounded.abs();
  const whole = abs.floor().toNumber();
  const paise = abs.minus(whole).times(100).round().toNumber();

  const subUnitName = currency === 'INR' ? (paise === 1 ? 'Paisa' : 'Paise') : (paise === 1 ? 'Cent' : 'Cents');

  const wholeWords = integerToIndianWords(whole);
  const prefix = negative ? 'Minus ' : '';
  const currencyPrefix = currency === 'INR' ? '' : `${currency} `;

  if (paise > 0) {
    const paiseWords = twoDigitsToWords(paise);
    if (whole === 0) {
      return `${prefix}${currencyPrefix}Zero and ${paiseWords} ${subUnitName} Only`;
    }
    return `${prefix}${currencyPrefix}${wholeWords} and ${paiseWords} ${subUnitName} Only`;
  }

  return `${prefix}${currencyPrefix}${wholeWords} Only`;
}

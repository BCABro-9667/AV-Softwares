import type { CalculatedItem, DiscountType, QuotationTotals, TaxMode } from '../lib/calc';
import type { PdfTemplate, QuotationStatus, SettingsData } from '../schemas/index';

export interface ClientRecord {
  id: string;
  name: string;
  contactPerson: string;
  email: string;
  mobile: string;
  address: string;
  gstin: string;
  state: string;
  notes: string;
  quotationCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StatusHistoryEntry {
  status: QuotationStatus;
  at: string;
  note?: string;
}

export interface QuotationShareMeta {
  active: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string | null;
  views: number;
  lastViewedAt: string | null;
}

export interface QuotationEmailMeta {
  lastSentAt: string;
  to: string[];
  cc: string[];
  subject: string;
  status: 'sent' | 'failed';
  messageId: string | null;
  error: string | null;
}

export interface QuotationRecord {
  id: string;
  number: string;
  year: number;
  seq: number;
  status: QuotationStatus;
  statusHistory: StatusHistoryEntry[];
  date: string;
  validUntil: string;
  clientId: string;
  clientSnapshot: {
    id: string;
    name: string;
    contactPerson?: string;
    email?: string;
    mobile?: string;
    address?: string;
    gstin?: string;
    state?: string;
  };
  projectName: string;
  projectDescription: string;
  paymentTerms: string;
  deliveryTimeline: string;
  currency: string;
  items: CalculatedItem[];
  additionalDiscount: { type: DiscountType; value: number };
  shipping: number;
  totals: QuotationTotals;
  taxMode: TaxMode;
  taxModeOverride: 'auto' | TaxMode;
  enableRoundOff: boolean;
  terms: string[];
  notes: string;
  template: PdfTemplate;
  includePaymentInfo: boolean;
  paymentInfo: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    ifsc?: string;
    upi?: string;
  };
  share: QuotationShareMeta | null;
  email: QuotationEmailMeta | null;
  pdfVersion: number;
  paidAmount: number;
  balanceAmount: number;
  createdAt: string;
  updatedAt: string;
  activities?: Array<{
    id: string;
    type: string;
    meta: Record<string, unknown>;
    at: string;
  }>;
}

export interface CatalogueItemRecord {
  id: string;
  type: 'product' | 'service';
  name: string;
  description: string;
  unit: string;
  rate: number;
  taxPercent: number;
  hsnSac: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuotationTemplateRecord {
  id: string;
  name: string;
  projectDescription: string;
  items: Array<{
    id: string;
    name: string;
    description?: string;
    quantity: number;
    unit: string;
    rate: number;
    discountType: DiscountType;
    discount: number;
    taxPercent: number;
    order: number;
  }>;
  terms: string[];
  paymentTerms: string;
  deliveryTimeline: string;
  pdfTemplate: PdfTemplate;
  createdAt: string;
  updatedAt: string;
}

export interface TermsTemplateRecord {
  id: string;
  name: string;
  terms: string[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  quotationId: string;
  clientId: string;
  quotationNumber: string;
  projectName: string;
  clientName: string;
  currency: string;
  amount: number;
  date: string;
  method: string;
  reference: string;
  note: string;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: string;
  amount: number;
  date: string;
  quotationId: string;
  quotationNumber: string;
  vendor: string;
  attachmentUrl: string;
  note: string;
  createdAt: string;
}

export interface DashboardStatsData {
  counts: {
    total: number;
    draft: number;
    sent: number;
    viewed: number;
    accepted: number;
    rejected: number;
    expired: number;
    pending: number;
  };
  totalQuotedAmount: number;
  acceptedAmount: number;
  outstandingPayments: number;
  totalReceived: number;
  totalExpenses: number;
  monthlySeries: Array<{
    month: string;
    count: number;
    quotedValue: number;
    acceptedValue: number;
  }>;
  statusDistribution: Array<{
    status: QuotationStatus;
    count: number;
  }>;
  recentQuotations: Array<{
    id: string;
    number: string;
    status: QuotationStatus;
    date: string;
    validUntil: string;
    clientId: string;
    clientName: string;
    projectName: string;
    currency: string;
    grandTotal: number;
  }>;
  recentClients: Array<{
    id: string;
    name: string;
    contactPerson: string;
    email: string;
    mobile: string;
    state: string;
    createdAt: string;
  }>;
}

export type { SettingsData };

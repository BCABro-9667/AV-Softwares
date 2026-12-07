import { z } from 'zod';

export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;

export const QUOTATION_STATUSES = [
  'draft',
  'sent',
  'viewed',
  'accepted',
  'rejected',
  'expired',
] as const;

export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const PDF_TEMPLATES = ['modern'] as const;
export type PdfTemplate = (typeof PDF_TEMPLATES)[number];
const pdfTemplateSchema = z.preprocess(() => 'modern', z.enum(PDF_TEMPLATES)).default('modern');

export const clientSchema = z.object({
  name: z.string().trim().min(1, 'Client / company name is required').max(160),
  contactPerson: z.string().trim().max(120).optional().default(''),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Invalid email address')
    .optional()
    .default(''),
  mobile: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(500).optional().default(''),
  gstin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || GSTIN_REGEX.test(v), 'Invalid GSTIN format (15 characters)')
    .optional()
    .default(''),
  state: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
});

export type ClientInput = z.infer<typeof clientSchema>;

export const quotationItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, 'Item name is required').max(200),
  description: z.string().trim().max(1000).optional().default(''),
  quantity: z.coerce.number().min(0.001, 'Quantity must be > 0').max(1_000_000),
  unit: z.string().trim().min(1).max(30).default('nos'),
  rate: z.coerce.number().min(0, 'Rate cannot be negative').max(1_000_000_000),
  discountType: z.enum(['percent', 'amount']).default('percent'),
  discount: z.coerce.number().min(0).max(1_000_000_000).default(0),
  taxPercent: z.coerce.number().min(0).max(100).default(18),
  order: z.coerce.number().int().min(0).default(0),
});

export const quotationSchema = z.object({
  status: z.enum(QUOTATION_STATUSES).optional(),
  date: z.string().min(1, 'Quotation date is required'),
  validUntil: z.string().min(1, 'Valid until date is required'),
  clientId: z.string().min(1, 'Please select a client'),
  projectName: z.string().trim().min(1, 'Project name is required').max(200),
  projectDescription: z.string().trim().max(3000).optional().default(''),
  paymentTerms: z.string().trim().max(500).optional().default(''),
  deliveryTimeline: z.string().trim().max(300).optional().default(''),
  currency: z.string().trim().min(3).max(6).default('INR'),
  items: z.array(quotationItemSchema).min(1, 'Add at least one line item'),
  additionalDiscount: z
    .object({
      type: z.enum(['percent', 'amount']).default('amount'),
      value: z.coerce.number().min(0).default(0),
    })
    .default({ type: 'amount', value: 0 }),
  shipping: z.coerce.number().min(0).default(0),
  taxModeOverride: z.enum(['auto', 'intra', 'inter', 'none']).optional().default('auto'),
  enableRoundOff: z.boolean().optional().default(false),
  terms: z.array(z.string().trim().max(500)).default([]),
  notes: z.string().trim().max(3000).optional().default(''),
  template: pdfTemplateSchema,
  includePaymentInfo: z.boolean().optional().default(true),
});

export type QuotationInput = z.infer<typeof quotationSchema>;

export const catalogueItemSchema = z.object({
  type: z.enum(['product', 'service']).default('service'),
  name: z.string().trim().min(1, 'Name is required').max(180),
  description: z.string().trim().max(1000).optional().default(''),
  unit: z.string().trim().min(1).max(30).default('nos'),
  rate: z.coerce.number().min(0).max(1_000_000_000),
  taxPercent: z.coerce.number().min(0).max(100).default(18),
  hsnSac: z.string().trim().max(20).optional().default(''),
  active: z.boolean().default(true),
});

export const quotationTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Template name is required').max(160),
  projectDescription: z.string().trim().max(3000).optional().default(''),
  items: z.array(quotationItemSchema).min(1, 'At least one item is required'),
  terms: z.array(z.string().trim().max(500)).default([]),
  paymentTerms: z.string().trim().max(500).optional().default(''),
  deliveryTimeline: z.string().trim().max(300).optional().default(''),
  pdfTemplate: pdfTemplateSchema,
});

export const termsTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Template name is required').max(120),
  terms: z.array(z.string().trim().min(1).max(500)).min(1, 'At least one term is required'),
  isDefault: z.boolean().default(false),
});

export const paymentSchema = z.object({
  quotationId: z.string().min(1, 'Select a quotation'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  date: z.string().min(1, 'Date is required'),
  method: z.enum(['UPI', 'NEFT/RTGS', 'IMPS', 'Bank Transfer', 'Cash', 'Card', 'Cheque', 'Other']).default('UPI'),
  reference: z.string().trim().max(120).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
});

export const expenseSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  category: z.enum(['Hosting & Cloud', 'Software & SaaS', 'Subcontractor', 'Hardware', 'Travel', 'Office', 'Tax & Compliance', 'Other']).default('Software & SaaS'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  date: z.string().min(1, 'Date is required'),
  quotationId: z.string().optional().default(''),
  vendor: z.string().trim().max(120).optional().default(''),
  attachmentUrl: z.string().optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
});

export const settingsSchema = z.object({
  profile: z.object({
    brandName: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(120),
    designation: z.string().trim().max(120),
    mobile: z.string().trim().max(30),
    email: z.string().trim().email(),
    address: z.string().trim().max(400),
    state: z.string().trim().max(80),
    website: z.string().trim().max(200),
  }),
  logoUrl: z.string().optional().default(''),
  signatureUrl: z.string().optional().default(''),
  paymentQrUrl: z.string().optional().default(''),
  gst: z.object({
    enabled: z.boolean(),
    gstin: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => v === '' || GSTIN_REGEX.test(v), 'Invalid GSTIN format'),
    stateCode: z.string().trim().max(4),
    defaultRate: z.coerce.number().min(0).max(28),
  }),
  bank: z.object({
    bankName: z.string().trim().max(120),
    accountName: z.string().trim().max(120),
    accountNumber: z.string().trim().max(60),
    ifsc: z.string().trim().max(20),
    upi: z.string().trim().max(100),
  }),
  numbering: z.object({
    prefix: z.string().trim().min(1).max(12),
    padding: z.coerce.number().int().min(2).max(6),
  }),
  defaultCurrency: z.string().trim().min(3).max(6),
  defaultValidityDays: z.coerce.number().int().min(1).max(365),
  defaultPdfTemplate: pdfTemplateSchema,
  defaultTerms: z.array(z.string().trim().max(500)),
  enableRoundOff: z.boolean(),
  emailDefaults: z.object({
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(4000),
  }),
  theme: z.enum(['light', 'dark', 'system']),
});

export type SettingsData = z.infer<typeof settingsSchema>;

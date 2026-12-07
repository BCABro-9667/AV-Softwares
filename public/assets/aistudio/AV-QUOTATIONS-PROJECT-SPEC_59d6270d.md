# AV QUOTATIONS — Personal Quotation Management Portal

> **Owner:** Avdhesh Kumar — Software Engineer
> **Type:** Private, single-admin web application (no public signup)
> **Role for the AI/developer:** Act as a senior full-stack engineer and UI/UX designer. Build a complete, production-quality, fully working application, not a mockup.

---

## Table of Contents

1. [Project Objective](#1-project-objective)
2. [Owner / Brand Information](#2-owner--brand-information)
3. [Tech Stack](#3-tech-stack)
4. [Folder Structure](#4-folder-structure)
5. [Environment Variables](#5-environment-variables)
6. [Authentication & Security](#6-authentication--security)
7. [Data Models](#7-data-models)
8. [Financial Calculation Engine](#8-financial-calculation-engine)
9. [Modules](#9-modules)
10. [PDF Generation](#10-pdf-generation)
11. [Email & Public Sharing](#11-email--public-sharing)
12. [Design System & UI/UX](#12-design-system--uiux)
13. [API Routes](#13-api-routes)
14. [Validation, Errors & Code Quality](#14-validation-errors--code-quality)
15. [Build Phases](#15-build-phases)
16. [Testing & Acceptance Criteria](#16-testing--acceptance-criteria)
17. [Deployment](#17-deployment)
18. [README Requirements](#18-readme-requirements)

---

## 1. Project Objective

A private portal where the owner can:

- Manage clients and their contact details.
- Create, edit, duplicate and delete quotations.
- Add multiple products/services with descriptions, quantities, rates, discounts and taxes.
- Auto-calculate subtotal, discounts, GST and grand total (with amount in words, Indian numbering).
- Generate professional A4 PDF quotations in 3 templates.
- Download, print and email quotations directly to clients.
- Share quotations via secure, expiring, revocable public links.
- Track statuses and full quotation history.
- Maintain a catalogue, reusable templates, payments and expenses.

**Out of scope:** multi-user accounts, public registration, role management.

---

## 2. Owner / Brand Information

Use these details across the UI, PDF templates, emails and seed data. Store them in the `Settings` collection (editable), seeded on first run.

| Field | Value |
|---|---|
| Brand | **AV QUOTATIONS** |
| Name | Avdhesh Kumar |
| Designation | Software Engineer |
| Mobile | +91 96673 46203 |
| Email | avdhesh.softwares@gmail.com |
| Address | IMT, Manesar, Gurgaon – 122505 |
| State | Haryana (for GST place-of-supply logic) |
| Website | https://www.avdheshkumar.me |

---

## 3. Tech Stack

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router) + TypeScript (strict) |
| Styling | Tailwind CSS + shadcn/ui (heavily customised, see §12) |
| Database | MongoDB + Mongoose |
| Auth | Server-side sessions, signed JWT/session cookie via `jose` (HTTP-only) |
| Forms | React Hook Form + Zod (shared schemas client + server) |
| Charts | Recharts |
| PDF | `@react-pdf/renderer` (serverless-friendly, deterministic pagination). Alternative: Puppeteer/Playwright if HTML-to-PDF fidelity is preferred and hosting supports it |
| Email | Nodemailer (SMTP) |
| Money | `decimal.js` (or integer paise) — never native floats |
| Files | Cloudinary (logo, signature, attachments) |
| Rate limiting | `@upstash/ratelimit` or in-memory LRU fallback |
| Icons | `lucide-react` |
| Toasts | `sonner` |
| Dates | `date-fns` |
| Testing | Vitest (unit), Playwright (e2e) |

---

## 4. Folder Structure

```
av-quotations/
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/page.tsx
│  │  ├─ (dashboard)/
│  │  │  ├─ layout.tsx                 # sidebar + topbar, auth-guarded
│  │  │  ├─ dashboard/page.tsx
│  │  │  ├─ clients/                   # list, new, [id], [id]/edit
│  │  │  ├─ quotations/                # list, new, [id], [id]/edit, [id]/preview
│  │  │  ├─ catalogue/
│  │  │  ├─ templates/
│  │  │  ├─ payments/
│  │  │  ├─ expenses/
│  │  │  └─ settings/
│  │  ├─ q/[token]/page.tsx            # PUBLIC shared quotation view
│  │  ├─ api/
│  │  │  ├─ auth/{login,logout}/route.ts
│  │  │  ├─ clients/…  quotations/…  catalogue/…  templates/…
│  │  │  ├─ payments/… expenses/… settings/…
│  │  │  ├─ quotations/[id]/{pdf,send,share,duplicate,status}/route.ts
│  │  │  ├─ public/q/[token]/{route.ts,pdf/route.ts}
│  │  │  └─ export/quotations/route.ts # CSV
│  │  ├─ globals.css
│  │  └─ layout.tsx
│  ├─ components/
│  │  ├─ ui/              # shadcn primitives (restyled)
│  │  ├─ form/            # LineInput, LineTextarea, LineSelect, FormField
│  │  ├─ layout/          # Sidebar, Topbar, ThemeToggle, PageHeader
│  │  ├─ dashboard/       # StatCard, charts, RecentList
│  │  ├─ clients/  quotations/  catalogue/  settings/
│  │  ├─ common/          # EmptyState, Skeletons, StatusBadge, ConfirmDialog, DataTable
│  │  └─ pdf/             # ModernMinimal, CorporateBlue, ElegantProfessional
│  ├─ lib/
│  │  ├─ db.ts            # cached mongoose connection
│  │  ├─ auth/            # session.ts, password.ts, guards.ts
│  │  ├─ money.ts         # decimal helpers
│  │  ├─ calc.ts          # quotation totals engine
│  │  ├─ number-to-words.ts  # Indian system
│  │  ├─ numbering.ts     # atomic quotation numbers
│  │  ├─ mail.ts  pdf.ts  share.ts  csv.ts  sanitize.ts  rate-limit.ts
│  │  └─ env.ts           # zod-validated env
│  ├─ models/             # Mongoose models
│  ├─ schemas/            # Zod schemas (shared)
│  ├─ services/           # business logic (no HTTP concerns)
│  ├─ hooks/  types/  constants/
│  └─ middleware.ts       # route protection
├─ scripts/seed.ts
├─ tests/
├─ .env.example
└─ README.md
```

Rules: API route handlers stay thin → validate (Zod) → call a `service` → return JSON. Business logic never lives in components.

---

## 5. Environment Variables

`.env.example` must contain all of these with comments. Validate at boot with Zod in `lib/env.ts`; crash with a clear message if missing.

```env
# Admin credentials (server-only)
ADMIN_USER_ID=
ADMIN_PASSWORD=                 # plain OR bcrypt hash (see §6)
AUTH_SECRET=                    # 32+ random bytes: `openssl rand -base64 32`

# Database
DATABASE_URL=mongodb+srv://…

# SMTP
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM="AV Quotations <avdhesh.softwares@gmail.com>"

# Optional
NEXT_PUBLIC_APP_URL=https://your-domain.com
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

**Never** prefix secrets with `NEXT_PUBLIC_`. Never log them.

---

## 6. Authentication & Security

### 6.1 Login
- Premium, minimal login page using the bottom-border inputs (§12).
- Fields: **User ID**, **Password**. No signup, no "forgot password" (owner resets via env).
- Server action / route compares input to `ADMIN_USER_ID` and `ADMIN_PASSWORD` using **`crypto.timingSafeEqual`**.
- Support `ADMIN_PASSWORD` as a bcrypt hash (detect `$2a$/$2b$` prefix → `bcrypt.compare`). Recommend hash in production.
- Generic error message ("Invalid credentials") — never reveal which field failed.

### 6.2 Session
- On success, issue a signed token (`jose`, HS256, `AUTH_SECRET`) with `sub`, `iat`, `exp` (e.g. 8 hours; "remember me" up to 7 days).
- Cookie: `HttpOnly; Secure (prod); SameSite=Lax; Path=/`.
- `middleware.ts` verifies the cookie for every `/dashboard`, `/clients`, `/quotations`, … route and every private `/api/*` route. Unauthenticated page → redirect `/login`; API → `401 JSON`.
- Logout clears the cookie. Optionally keep a `sessions` collection with a `jti` for server-side revocation.

### 6.3 Hardening checklist
- Rate-limit `POST /api/auth/login` (e.g. 5 attempts / 15 min / IP) with a short delay on failure.
- CSRF: SameSite cookies + Origin header check on mutating requests.
- Security headers via `next.config.js`: CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
- Zod validation on **every** request body/query on the server; strip unknown keys.
- Sanitise rich text/HTML (`sanitize-html`/DOMPurify) — notes, descriptions, terms, email body.
- Escape user content in PDFs and emails (no raw HTML injection).
- Mongo: use Mongoose schemas (strict), never pass raw request objects into queries (prevents operator injection like `{ $ne: null }`).
- File uploads: allow-list MIME types (png, jpg, webp, svg-sanitised, pdf), max size, random file names.
- Public share links: see §11.2.

---

## 7. Data Models

All models: `timestamps: true`. Add the indexes listed.

### 7.1 Client
```ts
{
  name: string;            // client / company name (required)
  contactPerson?: string;
  email?: string;          // validated
  mobile?: string;
  address?: string;
  gstin?: string;          // regex: ^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$
  state?: string;          // from Indian states list (+ GST state code)
  notes?: string;
}
// indexes: text index on {name, contactPerson, email}; unique sparse on email (optional)
```

### 7.2 Quotation
```ts
{
  number: string;                 // "AVQ-2026-001" — unique index
  year: number; seq: number;      // compound unique {year, seq}
  status: 'draft'|'sent'|'viewed'|'accepted'|'rejected'|'expired';
  statusHistory: [{ status, at: Date, note?: string }];
  date: Date; validUntil: Date;
  client: ObjectId (ref Client);
  clientSnapshot: {…};            // frozen copy so old PDFs never change
  projectName: string; projectDescription?: string;
  paymentTerms?: string; deliveryTimeline?: string;
  currency: string;               // default 'INR'
  items: [{
    id: string; name: string; description?: string;
    quantity: Decimal; unit: string; rate: Decimal;
    discountType: 'percent'|'amount'; discount: Decimal;
    taxPercent: Decimal; lineTotal: Decimal;
    order: number;
  }];
  additionalDiscount: { type: 'percent'|'amount', value: Decimal };
  shipping: Decimal;                     // shipping / additional charges
  totals: {
    subtotal, itemDiscounts, additionalDiscount,
    taxableAmount, cgst, sgst, igst, totalTax,
    shipping, roundOff, grandTotal: Decimal;
    amountInWords: string;
  };
  taxMode: 'intra'|'inter'|'none';       // derived from owner state vs client state
  terms: string[];                       // editable per-quotation list
  notes?: string;
  template: 'modern'|'corporate'|'elegant';
  paymentInfo?: { bankName, accountName, accountNumber, ifsc, upi };
  share?: { tokenHash, expiresAt, revokedAt?, createdAt, views: number, lastViewedAt? };
  email?: { lastSentAt, to[], cc[], subject, status: 'sent'|'failed', messageId?, error? };
  pdfVersion: number;
}
// indexes: {number:1} unique, {client:1,createdAt:-1}, {status:1,date:-1}, {'share.tokenHash':1} sparse, text index on projectName
```

### 7.3 Other collections
- **Counter** `{ _id: 'quotation-2026', seq }` — atomic numbering (§8.4).
- **CatalogueItem** `{ type: 'product'|'service', name, description, unit, rate, taxPercent, hsnSac?, active }`.
- **QuotationTemplate** `{ name, projectDescription, items[], terms[], paymentTerms, deliveryTimeline, pdfTemplate }`.
- **TermsTemplate** `{ name, terms[], isDefault }`.
- **Payment** `{ quotation, client, amount, date, method, reference, note }`.
- **Expense** `{ title, category, amount, date, quotation?, vendor?, attachmentUrl?, note }`.
- **Settings** (singleton) `{ profile, logoUrl, signatureUrl, gst: {gstin, stateCode, defaultRate}, bank, defaultTerms[], numbering: {prefix:'AVQ', padding:3}, defaultCurrency, defaultValidityDays, defaultPdfTemplate, emailDefaults:{subject, body}, theme }`.
- **ActivityLog** `{ type, quotation?, client?, meta, at }` for history/audit.

---

## 8. Financial Calculation Engine

> **Rule:** No JavaScript floating-point math on money. Use `decimal.js`; store in MongoDB as `Decimal128` (or integer paise). Round half-up to 2 decimals at defined steps.

### 8.1 Formula (per quotation)

```
for each item:
  gross        = quantity × rate
  itemDiscount = percent ? gross × d/100 : d        (cap at gross)
  net          = gross − itemDiscount
  itemTax      = net × taxPercent/100               (before additional discount; see 8.2)

subtotal         = Σ gross
itemDiscounts    = Σ itemDiscount
afterItemDisc    = subtotal − itemDiscounts
additionalDisc   = percent ? afterItemDisc × v/100 : v
taxableAmount    = afterItemDisc − additionalDisc
```

### 8.2 GST handling
- Distribute the additional discount **proportionally** across items by net value so GST is computed on the true taxable value of each line.
- `taxMode`:
  - **intra** (client state == owner state, Haryana) → CGST = SGST = tax/2.
  - **inter** → IGST = tax.
  - **none** (unregistered / zero-rated / settings toggle) → tax = 0.
- Show tax breakup by rate (5/12/18/28 %) in the PDF.

```
grandTotal = taxableAmount + totalTax + shipping
roundOff   = round(grandTotal) − grandTotal        (optional setting)
```

### 8.3 Amount in words (Indian system)
- Convert using lakh / crore: `₹ 12,34,567.50` → *"Indian Rupees Twelve Lakh Thirty-Four Thousand Five Hundred Sixty-Seven and Fifty Paise Only"*.
- Format all INR values with `Intl.NumberFormat('en-IN')`.
- Unit-test: 0, 1, 99, 100, 1,000, 99,999, 1,00,000, 1,00,00,000, decimals.

### 8.4 Quotation numbering (no duplicates)
- Format: `{prefix}-{YYYY}-{seq padded}` → `AVQ-2026-001`.
- Use an **atomic** `findOneAndUpdate({_id:'quotation-2026'}, {$inc:{seq:1}}, {upsert:true, new:true})`.
- Reset sequence each year. Unique index on `number` as a safety net. Numbers are assigned on first save (or on "finalise"), never reused after deletion.
- Duplicating a quotation generates a **new** number.

### 8.5 Single source of truth
`lib/calc.ts` is imported by the client (live preview) **and** the server (authoritative recalculation on save/PDF). The server never trusts client-sent totals.

---

## 9. Modules

### 9.1 Dashboard
- **KPI cards:** Total, Draft, Sent, Accepted, Rejected, Pending (sent + viewed), Total quoted amount, Accepted amount, Outstanding payments.
- **Charts (Recharts):** monthly quotation count (bar), monthly quoted value (area/line), status distribution (donut), optional accepted-vs-quoted conversion.
- **Date-range filter:** this month / quarter / FY / custom.
- **Recent quotations** (last 8) and **recent clients** (last 6).
- **Primary CTA:** "Create New Quotation".
- Server-side aggregation pipelines; skeleton loaders; empty states.

### 9.2 Client Management
- Fields: name/company, contact person, email, mobile, address, GSTIN (optional), state, notes.
- List with search (debounced), state filter, sorting, pagination.
- Add / edit / delete (confirm dialog; block or warn if client has quotations — soft-delete recommended).
- Client detail page: info, quotation history table, total quoted/accepted/paid, notes.
- "Create quotation for this client" shortcut.
- Client picker in quotation builder with inline "Add new client" drawer.

### 9.3 Quotation Builder
**Sections:** Details → Client → Items → Charges & Discounts → Terms → Payment info → Notes → Preview.

- **Details:** auto number (read-only), date, valid until (default +15 days from Settings), project name, description, payment terms, delivery timeline, currency (default INR), PDF template selector.
- **Items table:** name, description, qty, unit (nos/hrs/days/months/pcs/lot…), rate, discount (₹ or %), tax %, line total. Add from catalogue or blank row, remove, **drag-and-drop reorder** (`@dnd-kit`), keyboard-friendly, mobile card layout.
- **Live totals panel** (sticky): subtotal, item discounts, additional discount, taxable, CGST/SGST/IGST, shipping, round-off, **grand total**, amount in words.
- **Actions:** Save draft, Save, Preview (full-screen PDF-like preview), Download PDF, Print, Send email, Share link, Duplicate, Delete, Load from template, Save as template, Change status.
- Autosave draft (debounced) + unsaved-changes warning.
- Edit existing quotation; editing a **sent** quotation creates a status-history note and increments `pdfVersion`.
- **Expiry:** a scheduled job/cron or on-read check marks `validUntil < today` and status in (sent, viewed) as **Expired**.

### 9.4 Quotation Status
Draft → Sent → Viewed → Accepted / Rejected / Expired.
- Auto transitions: Sent (email success), Viewed (first public-link open), Expired (date).
- Manual change with optional note.
- `statusHistory` timeline shown on quotation detail.
- Status filter chips + date range + client + amount range on the list; CSV export of the filtered view.

### 9.5 Catalogue
CRUD for products/services: name, description, unit, rate, tax %, HSN/SAC, active flag. Searchable; quick-insert into quotations.

### 9.6 Reusable Templates
- **Quotation templates:** pre-filled items, description, terms, payment terms, timeline.
- **Terms templates:** named sets of terms; one default.
- Default terms (editable in Settings, per-quotation override):
  1. This quotation is valid for the period mentioned above.
  2. Work will commence after written approval.
  3. Payment shall be made according to the agreed payment schedule.
  4. Any additional work outside the quotation will be charged separately.
  5. Project timelines depend on timely receipt of required information and approvals.
  6. Any applicable taxes will be charged as mentioned in the quotation.
  7. Delays in payment may affect project delivery.
  8. Source code, intellectual property and ownership will be transferred according to the agreed payment and delivery terms.
  9. Changes beyond the agreed scope may require a revised quotation.
  10. This quotation is subject to mutual agreement between the client and service provider.

### 9.7 Payments & Expenses
- Record payments against accepted quotations (amount, date, method, reference); show paid / balance per quotation.
- Expenses with category, amount, date, optional quotation link, attachment.
- Simple summary: income vs expenses by month.

### 9.8 Settings
Profile (name, designation, contact, address, website), logo & signature upload, GST details (GSTIN, state, default rate, enable/disable GST), bank/UPI details, numbering prefix, default validity, default terms, default PDF template, email defaults, theme.

### 9.9 Export
CSV export of quotations (number, date, client, project, status, subtotal, tax, total, validUntil) respecting current filters. UTF-8 BOM for Excel; protect against CSV/formula injection (prefix `'` for cells starting with `= + - @`).

---

## 10. PDF Generation

### 10.1 General
- A4, margins ~16–20 mm, embedded fonts (e.g. **Inter** + **Playfair Display** for Elegant), ₹ glyph verified.
- Proper pagination: item table header repeats on each page, rows never split mid-row, totals and signature blocks kept together, page numbers "Page x of y".
- Generated server-side at `GET /api/quotations/[id]/pdf` (auth) and `/api/public/q/[token]/pdf` (token). `Content-Disposition: attachment; filename="AVQ-2026-001 - Client.pdf"`; `?inline=1` for print.
- Uses frozen `clientSnapshot` and recalculated totals.

### 10.2 Content (all templates)
1. Header: logo/AV monogram, **AV QUOTATIONS**, owner details.
2. Quotation meta: number, date, valid until, status (optional watermark for Draft).
3. "Quotation For": client details incl. GSTIN & state.
4. Project name + description.
5. Items table: #, item/description, qty, unit, rate, discount, tax %, amount.
6. Financial summary: subtotal, discounts, taxable, CGST/SGST/IGST, shipping, **grand total**, amount in words.
7. Payment terms & delivery timeline.
8. Payment information (bank/UPI) + optional UPI QR.
9. Terms & conditions (numbered).
10. Signature block (uploaded signature + name/designation) and "Client acceptance" block.
11. Footer: website, email, mobile, page number.

### 10.3 Templates
| Template | Look |
|---|---|
| **Modern Minimal** | White, lots of whitespace, thin grey rules, navy text, tiny green accent line, sans-serif. |
| **Corporate Blue** | Navy header band with white text, light-blue table header, bold totals box, structured grid. |
| **Elegant Professional** | Serif headings, centered letterhead, hairline gold/green divider, refined table with no vertical lines. |

Palette: Navy `#0B1F3A` / `#12315C`, Green accent `#16A34A` (subtle `#DCFCE7`), greys `#F8FAFC … #64748B`.

---

## 11. Email & Sharing

### 11.1 Email
- "Send" dialog: To (prefilled from client), CC/BCC, **editable subject** and **message** (from Settings defaults with placeholders: `{{clientName}}`, `{{quotationNumber}}`, `{{amount}}`, `{{validUntil}}`, `{{link}}`), PDF attached automatically, optional "include share link".
- Nodemailer SMTP transport (`lib/mail.ts`), HTML + plain-text versions, branded responsive template.
- Store `email.lastSentAt`, recipients, `messageId`, status (`sent` / `failed` + error). Set quotation status to **Sent** on success. Log to ActivityLog.
- Delivery status: record SMTP acceptance; bounce/open tracking only where the provider supports webhooks (document as optional).
- Show clear toast + inline error on failure; allow retry.

### 11.2 Secure public sharing
- Generate token with `crypto.randomBytes(32).toString('base64url')`; **store only SHA-256 hash** in DB; URL: `/q/{token}`.
- Options: expiry (7/15/30 days/custom), **revoke** instantly, regenerate.
- Public page `/q/[token]`: read-only quotation view + **Download PDF**; optional Accept / Reject buttons that update status (with confirmation and timestamp).
- Exposes **only** that quotation's data (client name/billing info required on the quote); no client list, no internal notes, no other IDs, `noindex, nofollow`, `Cache-Control: no-store`.
- Rate-limit public routes; constant-time hash lookup; expired/revoked → friendly 410 page.
- First open sets status **Viewed**, increments `views`.

---

## 12. Design System & UI/UX

**Inspiration:** Linear, Stripe, Vercel — minimal, calm, precise.

### 12.1 Tokens
```css
:root {
  --primary: 217 71% 22%;        /* navy */
  --primary-foreground: 0 0% 100%;
  --accent-green: 142 71% 36%;
  --background: 0 0% 100%;
  --surface: 210 40% 98%;        /* soft grey */
  --border: 214 20% 88%;         /* light grey */
  --muted-foreground: 215 16% 47%;
  --radius: 10px;
}
.dark {
  --background: 222 40% 7%;
  --surface: 222 35% 10%;
  --border: 217 20% 20%;
  --primary: 217 91% 60%;        /* brighter blue for dark mode */
}
```
- Font: Inter (UI), tabular numerals for money. Spacing on 4/8 px scale, generous whitespace.
- Light/dark mode via `next-themes`; respects system preference.
- Smooth 150–200 ms transitions; subtle shadows; skeletons for every data view; elegant illustrated empty states; Sonner toasts; confirm dialogs for destructive actions.
- **Responsive sidebar:** fixed on desktop, collapsible icon rail on tablet, slide-over drawer on mobile. Tables become stacked cards on small screens.
- Accessible: visible focus, ARIA labels, keyboard navigation, colour contrast ≥ AA.

### 12.2 ⚠️ MANDATORY: Bottom-border-only inputs (everywhere)

No rectangular outlined inputs anywhere — login, clients, quotation builder, catalogue, search, settings, email composer, dialogs, table cell editors.

```
Client Name                 ← label above (small, muted)
___________________________ ← only a thin bottom border
Enter client name           ← placeholder
```

**Spec**
- Transparent background; **no** top/left/right border; no border-radius; no box shadow ring.
- `border-bottom: 1px solid var(--border)`; padding `8px 0`.
- Focus: bottom border → primary blue (optionally 2 px) with `transition: border-color .2s ease`.
- Error: bottom border red + small message below. Disabled: dashed/greyed.
- Textarea: same style, auto-grows. Select: same bottom line with a chevron, custom dropdown (shadcn Popover/Command) — the **menu** may have a subtle card surface.
- Search fields: bottom-line with leading magnifier icon.
- Number/currency fields: right-aligned, tabular figures, `₹` prefix.
- Browser autofill background must be neutralised.

**Reusable globals**
```css
@layer components {
  .field-line {
    @apply w-full bg-transparent px-0 py-2 text-sm text-foreground
           border-0 border-b border-[hsl(var(--border))] rounded-none shadow-none
           placeholder:text-muted-foreground/60 outline-none
           transition-colors duration-200
           focus:border-[hsl(var(--primary))] focus:ring-0;
  }
  .field-line[aria-invalid="true"] { @apply border-red-500; }
  .field-line:-webkit-autofill {
    -webkit-box-shadow: 0 0 0 1000px transparent inset;
    transition: background-color 9999s ease-in-out 0s;
  }
}
```
Build `LineInput`, `LineTextarea`, `LineSelect`, `LineDatePicker`, `LineNumber`, `LineCombobox` once and reuse them; override the shadcn `Input`, `Textarea`, `Select` styles globally so no outlined variant can leak through.

---

## 13. API Routes

All private routes: auth check → Zod validate → service → JSON `{ data } | { error: { code, message, fields? } }`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Login (rate-limited) |
| POST | `/api/auth/logout` | Logout |
| GET/POST | `/api/clients` | List (search, filter, paginate) / create |
| GET/PUT/DELETE | `/api/clients/:id` | Read / update / delete |
| GET/POST | `/api/quotations` | List (status, client, date, search) / create |
| GET/PUT/DELETE | `/api/quotations/:id` | Read / update / delete |
| POST | `/api/quotations/:id/duplicate` | Duplicate with new number |
| POST | `/api/quotations/:id/status` | Change status (+note) |
| GET | `/api/quotations/:id/pdf` | Generate/download/print PDF |
| POST | `/api/quotations/:id/send` | Email quotation with PDF |
| POST/DELETE | `/api/quotations/:id/share` | Create / revoke share link |
| GET | `/api/public/q/:token` | Public JSON/view data |
| GET | `/api/public/q/:token/pdf` | Public PDF download |
| POST | `/api/public/q/:token/respond` | Accept / reject (optional) |
| CRUD | `/api/catalogue`, `/api/templates`, `/api/terms`, `/api/payments`, `/api/expenses` | Modules |
| GET/PUT | `/api/settings` | Settings |
| POST | `/api/upload` | Signed upload (logo/signature/attachment) |
| GET | `/api/dashboard/stats` | KPIs + chart data |
| GET | `/api/export/quotations` | CSV export |

---

## 14. Validation, Errors & Code Quality

- Shared Zod schemas in `src/schemas`; infer TS types from them.
- Server re-validates everything and recalculates totals.
- Central error handler → typed `AppError`; never leak stack traces to the client; log server-side.
- Every async UI action: loading state, success toast, error toast, optimistic updates where safe.
- Reusable components, small files, no duplicated logic, consistent naming, ESLint + Prettier + `tsc --noEmit` clean.
- DB indexes as in §7; use `.lean()` for read paths; paginate all lists.
- Use MongoDB transactions (or atomic ops) where multiple documents change together.
- Date handling in **Asia/Kolkata**; store UTC.
- Accessibility and i18n-ready number/date formatting (`en-IN`).

---

## 15. Build Phases

Follow this order; each phase must be working and committed before the next.

| Phase | Deliverables |
|---|---|
| **0. Setup** | Next.js + TS + Tailwind + shadcn, ESLint/Prettier, env validation, Mongo connection, seed script |
| **1. Design system** | Tokens, dark mode, `Line*` form components, buttons, badges, cards, tables, dialogs, skeletons, empty states, toasts, app shell (responsive sidebar/topbar) |
| **2. Auth** | Login page, session cookie, middleware, logout, rate limiting, protected routes |
| **3. Dashboard** | Stats API, KPI cards, Recharts, recent lists |
| **4. Clients** | Full CRUD, search/filter, client detail + history |
| **5. Calc engine** | `money.ts`, `calc.ts`, number-to-words, numbering + unit tests |
| **6. Quotation builder** | Form, items table with reorder, live totals, draft/save, edit, duplicate, delete, list + filters, status history |
| **7. PDF** | 3 templates, pagination, download/print, preview |
| **8. Email & share** | SMTP send dialog, tracking, public link, expiry, revoke, public page |
| **9. Catalogue, templates, terms** | CRUD + integration into builder |
| **10. Payments & expenses** | Records, balances, summaries |
| **11. Settings & uploads** | Profile, logo/signature, GST, defaults |
| **12. Export, polish, QA** | CSV, responsive pass, a11y pass, e2e tests, README, deployment |

---

## 16. Testing & Acceptance Criteria

### Unit tests (Vitest)
- Money rounding, percent/amount discounts, proportional additional discount, CGST/SGST vs IGST, shipping, round-off.
- Number-to-words (Indian system) edge cases.
- Numbering concurrency: 50 parallel creations → 50 unique sequential numbers.
- Token generation/hash verification, expiry, revocation.

### E2E tests (Playwright)
- Login success/failure, rate limit, protected redirect, logout.
- Create client → create quotation → totals correct → save → edit → duplicate → delete.
- Download PDF (valid A4 file, correct number/totals), print view.
- Send email (use Ethereal/MailHog) with PDF attached; status becomes Sent.
- Share link opens without login, downloads PDF, marks Viewed; revoked/expired link returns 410.
- CSV export contents match filters.
- Dark mode and mobile viewport (375 px) on all main screens.

### Definition of Done
- [ ] Every button and form works and persists to MongoDB.
- [ ] No outlined/boxed inputs anywhere — only bottom-line fields.
- [ ] No secrets in client bundle (`grep` build output).
- [ ] Money math verified with decimal-safe arithmetic.
- [ ] PDF is paginated properly in all 3 templates with long item lists.
- [ ] Auth cannot be bypassed on any page or API route.
- [ ] Lighthouse: Performance ≥ 90, Accessibility ≥ 95 on dashboard.
- [ ] README + `.env.example` complete; deploys cleanly.

---

## 17. Deployment

- **Hosting:** Vercel (or any Node host / Docker). **DB:** MongoDB Atlas (IP allow-list / private networking). **Files:** Cloudinary.
- Set all env vars in the host dashboard; `AUTH_SECRET` unique per environment.
- If using Puppeteer for PDFs on serverless, use `@sparkpaper/chromium`/`@sparticuz/chromium`; with `@react-pdf/renderer` no browser is needed.
- Use a custom domain with HTTPS; set `NEXT_PUBLIC_APP_URL` so share links are correct.
- Expiry job: Vercel Cron hitting a secured `/api/cron/expire` (protected by a cron secret) daily.
- Backups: enable Atlas automated backups; document restore steps.
- Add `/robots.txt` disallowing everything except nothing (private app) and `noindex` meta on all pages.

---

## 18. README Requirements

Include:
1. Project overview & screenshots.
2. Features list.
3. Prerequisites (Node 20+, MongoDB, SMTP account).
4. Installation: `git clone`, `npm install`, copy `.env.example` → `.env.local`.
5. How to generate `AUTH_SECRET` and a bcrypt password hash.
6. Running: `npm run dev`, `npm run seed`, `npm run build`, `npm test`.
7. Gmail SMTP setup note (App Password, 2FA required).
8. Folder structure explanation.
9. PDF template customisation guide.
10. Deployment steps (Vercel + Atlas + Cloudinary).
11. Security notes & troubleshooting.

---

### Final Instruction to the Builder

Deliver a **fully functional** application — authentication, CRUD, calculations, PDF, email, sharing links, analytics and settings all working end-to-end. Start with the **design system → authentication → dashboard**, then implement each module in the order above, verifying each phase before moving on. Keep the code modular, typed, validated and secure.

import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import { calculateQuotationTotals, deriveTaxMode } from '../src/lib/calc';
import { buildCsv } from '../src/lib/csv';
import { formatMoney } from '../src/lib/money';
import {
  catalogueItemSchema,
  clientSchema,
  expenseSchema,
  paymentSchema,
  QUOTATION_STATUSES,
  quotationSchema,
  quotationTemplateSchema,
  settingsSchema,
  termsTemplateSchema,
} from '../src/schemas/index';
import {
  checkRateLimit,
  claimFirstRunAdmin,
  clearSessionCookie,
  extractTokenFromRequest,
  generateShareToken,
  hashShareToken,
  isSetupRequired,
  requireAuth,
  resetRateLimit,
  setSessionCookie,
  signSessionToken,
  verifyAdminCredentials,
  verifySessionToken,
} from './auth';
import { uploadImageToCloudinary } from './cloudinary';
import { getDb, logActivity, nextQuotationNumber } from './db';
import { interpolateEmailTemplate, isSmtpConfigured, sendQuotationEmail } from './mail';
import { deleteRowFromMongo, syncCollectionToMongo, syncRowToMongo } from './mongo';
import { generateQuotationPdfBuffer, type PdfQuotationPayload } from './pdf';
import { getSettings } from './seed';

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') return envUrl.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

function zodErrorResponse(res: Response, err: z.ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_form';
    if (!fields[key]) fields[key] = issue.message;
  }
  res.status(400).json({
    error: {
      code: 'VALIDATION_ERROR',
      message: err.issues[0]?.message || 'Invalid input data',
      fields,
    },
  });
}

function expireOverdueQuotations() {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT id, status_history_json FROM quotations
       WHERE status IN ('sent', 'viewed') AND valid_until < ?`,
    )
    .all(today) as { id: string; status_history_json: string }[];

  if (rows.length === 0) return;

  const nowIso = new Date().toISOString();
  const update = db.prepare(
    `UPDATE quotations SET status = 'expired', status_history_json = ?, updated_at = ? WHERE id = ?`,
  );
  for (const r of rows) {
    const history = JSON.parse(r.status_history_json) as Array<{ status: string; at: string; note?: string }>;
    history.push({ status: 'expired', at: nowIso, note: 'Automatically marked expired past validity date' });
    update.run(JSON.stringify(history), nowIso, r.id);
    logActivity('quotation_expired', { reason: 'validity_elapsed' }, r.id, null);
  }
  void syncCollectionToMongo('quotations');
}

interface RawQuotationRow {
  id: string;
  number: string;
  year: number;
  seq: number;
  status: string;
  status_history_json: string;
  date: string;
  valid_until: string;
  client_id: string;
  client_snapshot_json: string;
  project_name: string;
  project_description: string;
  payment_terms: string;
  delivery_timeline: string;
  currency: string;
  items_json: string;
  additional_discount_json: string;
  shipping: number;
  totals_json: string;
  tax_mode: 'intra' | 'inter' | 'none';
  tax_mode_override: 'auto' | 'intra' | 'inter' | 'none';
  enable_round_off: number;
  terms_json: string;
  notes: string;
  template: 'modern';
  include_payment_info: number;
  payment_info_json: string;
  share_token_hash: string | null;
  share_expires_at: string | null;
  share_revoked_at: string | null;
  share_created_at: string | null;
  share_views: number;
  share_last_viewed_at: string | null;
  email_json: string | null;
  pdf_version: number;
  created_at: string;
  updated_at: string;
}

function serializeQuotation(row: RawQuotationRow, paidAmount = 0) {
  const totals = JSON.parse(row.totals_json);
  return {
    id: row.id,
    number: row.number,
    year: row.year,
    seq: row.seq,
    status: row.status,
    statusHistory: JSON.parse(row.status_history_json),
    date: row.date,
    validUntil: row.valid_until,
    clientId: row.client_id,
    clientSnapshot: JSON.parse(row.client_snapshot_json),
    projectName: row.project_name,
    projectDescription: row.project_description,
    paymentTerms: row.payment_terms,
    deliveryTimeline: row.delivery_timeline,
    currency: row.currency,
    items: JSON.parse(row.items_json),
    additionalDiscount: JSON.parse(row.additional_discount_json),
    shipping: row.shipping,
    totals,
    taxMode: row.tax_mode,
    taxModeOverride: row.tax_mode_override,
    enableRoundOff: Boolean(row.enable_round_off),
    terms: JSON.parse(row.terms_json),
    notes: row.notes,
    template: row.template,
    includePaymentInfo: Boolean(row.include_payment_info),
    paymentInfo: JSON.parse(row.payment_info_json),
    share: row.share_token_hash
      ? {
          active:
            !row.share_revoked_at &&
            (!row.share_expires_at || new Date(row.share_expires_at) > new Date()),
          expiresAt: row.share_expires_at,
          revokedAt: row.share_revoked_at,
          createdAt: row.share_created_at,
          views: row.share_views,
          lastViewedAt: row.share_last_viewed_at,
        }
      : null,
    email: row.email_json ? JSON.parse(row.email_json) : null,
    pdfVersion: row.pdf_version,
    paidAmount,
    balanceAmount: Math.max(0, Number((totals.grandTotal - paidAmount).toFixed(2))),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createApiRouter() {
  const router = express.Router();

  // Safe HTTP cache headers: auth is always no-store; GET resources support private ETag revalidation
  router.use((req, res, next) => {
    if (req.path.startsWith('/auth')) {
      res.setHeader('Cache-Control', 'no-store');
    } else if (req.method === 'GET' && !req.path.startsWith('/public')) {
      res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
      res.setHeader('Vary', 'Cookie, Authorization');
    }
    next();
  });

  // ================= AUTH =================
  router.get('/auth/status', async (req, res) => {
    const setupRequired = isSetupRequired();
    const token = extractTokenFromRequest(req);
    const session = token ? await verifySessionToken(token) : null;
    res.json({
      data: {
        setupRequired,
        authenticated: Boolean(session),
        userId: session?.sub ?? null,
        smtpConfigured: isSmtpConfigured(),
      },
    });
  });

  router.post('/auth/setup', async (req, res) => {
    const schema = z.object({
      userId: z.string().trim().min(3, 'User ID must be at least 3 characters').max(80),
      password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const claim = claimFirstRunAdmin(parsed.data.userId, parsed.data.password);
    if (!claim.ok) {
      res.status(409).json({ error: { code: 'ALREADY_CLAIMED', message: claim.error } });
      return;
    }

    const { token, maxAgeSeconds } = await signSessionToken(parsed.data.userId, true);
    await syncRowToMongo('admin_auth', 'owner');
    setSessionCookie(req, res, token, maxAgeSeconds);
    res.json({ data: { userId: parsed.data.userId, token } });
  });

  router.post('/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`login:${ip}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Too many login attempts. Please wait ${Math.ceil(rl.retryAfterSec / 60)} minute(s).`,
        },
      });
      return;
    }

    const schema = z.object({
      userId: z.string().trim().min(1, 'User ID is required'),
      password: z.string().min(1, 'Password is required'),
      rememberMe: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid credentials' } });
      return;
    }

    const valid = verifyAdminCredentials(parsed.data.userId, parsed.data.password);
    if (!valid) {
      await new Promise((r) => setTimeout(r, 250));
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' } });
      return;
    }

    resetRateLimit(`login:${ip}`);
    const { token, maxAgeSeconds } = await signSessionToken(parsed.data.userId.trim(), parsed.data.rememberMe);
    setSessionCookie(req, res, token, maxAgeSeconds);
    res.json({ data: { userId: parsed.data.userId.trim(), token } });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ data: { ok: true } });
  });

  // ================= PUBLIC SHARE ROUTES (NO AUTH) =================
  router.use('/public/q/:token', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const ip = getClientIp(req);
    const rl = checkRateLimit(`public:${ip}`, 60, 5 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
      return;
    }
    next();
  });

  function findValidSharedQuotation(rawToken: string): { row?: RawQuotationRow; reason?: 'not_found' | 'revoked' | 'expired' } {
    if (!rawToken || rawToken.length < 16) return { reason: 'not_found' };
    const db = getDb();
    const tokenHash = hashShareToken(rawToken);
    const row = db
      .prepare('SELECT * FROM quotations WHERE share_token_hash = ?')
      .get(tokenHash) as RawQuotationRow | undefined;

    if (!row) return { reason: 'not_found' };
    if (row.share_revoked_at) return { reason: 'revoked' };
    if (row.share_expires_at && new Date(row.share_expires_at) <= new Date()) {
      return { reason: 'expired' };
    }
    return { row };
  }

  router.get('/public/q/:token', (req, res) => {
    expireOverdueQuotations();
    const found = findValidSharedQuotation(req.params.token);
    if (!found.row) {
      res.status(410).json({
        error: {
          code: 'LINK_UNAVAILABLE',
          message:
            found.reason === 'revoked'
              ? 'This quotation link has been revoked by the sender.'
              : found.reason === 'expired'
                ? 'This shared quotation link has expired.'
                : 'This quotation link is invalid or no longer available.',
        },
      });
      return;
    }

    const db = getDb();
    const row = found.row;
    const nowIso = new Date().toISOString();
    const history = JSON.parse(row.status_history_json) as Array<{ status: string; at: string; note?: string }>;
    let nextStatus = row.status;
    if (row.status === 'sent' || row.status === 'draft') {
      nextStatus = 'viewed';
      history.push({ status: 'viewed', at: nowIso, note: 'Viewed via public share link' });
      logActivity('quotation_viewed', { via: 'share_link' }, row.id, row.client_id);
    }

    db.prepare(
      `UPDATE quotations
       SET status = ?, status_history_json = ?, share_views = share_views + 1, share_last_viewed_at = ?
       WHERE id = ?`,
    ).run(nextStatus, JSON.stringify(history), nowIso, row.id);
    void syncRowToMongo('quotations', row.id);

    const settings = getSettings();
    const clientSnap = JSON.parse(row.client_snapshot_json);
    res.json({
      data: {
        number: row.number,
        status: nextStatus,
        date: row.date,
        validUntil: row.valid_until,
        projectName: row.project_name,
        projectDescription: row.project_description,
        paymentTerms: row.payment_terms,
        deliveryTimeline: row.delivery_timeline,
        currency: row.currency,
        taxMode: row.tax_mode,
        client: {
          name: clientSnap.name,
          contactPerson: clientSnap.contactPerson,
          address: clientSnap.address,
          gstin: clientSnap.gstin,
          state: clientSnap.state,
        },
        items: JSON.parse(row.items_json),
        additionalDiscount: JSON.parse(row.additional_discount_json),
        shipping: row.shipping,
        totals: JSON.parse(row.totals_json),
        terms: JSON.parse(row.terms_json),
        template: row.template,
        includePaymentInfo: Boolean(row.include_payment_info),
        paymentInfo: Boolean(row.include_payment_info) ? JSON.parse(row.payment_info_json) : null,
        owner: {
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
        },
      },
    });
  });

  router.get('/public/q/:token/pdf', async (req, res) => {
    const found = findValidSharedQuotation(req.params.token);
    if (!found.row) {
      res.status(410).json({ error: { code: 'LINK_UNAVAILABLE', message: 'Share link unavailable' } });
      return;
    }
    const row = found.row;
    const settings = getSettings();
    const clientSnap = JSON.parse(row.client_snapshot_json);
    const payload: PdfQuotationPayload = {
      number: row.number,
      status: row.status,
      date: row.date,
      validUntil: row.valid_until,
      projectName: row.project_name,
      projectDescription: row.project_description,
      paymentTerms: row.payment_terms,
      deliveryTimeline: row.delivery_timeline,
      currency: row.currency,
      taxMode: row.tax_mode,
      clientSnapshot: clientSnap,
      items: JSON.parse(row.items_json),
      totals: JSON.parse(row.totals_json),
      terms: JSON.parse(row.terms_json),
      notes: '', // Do not expose internal notes on public PDF
      template: row.template,
      includePaymentInfo: Boolean(row.include_payment_info),
      paymentInfo: JSON.parse(row.payment_info_json),
    };
    const buf = await generateQuotationPdfBuffer(payload, settings);
    const safeName = `${row.number} - ${clientSnap.name}`.replace(/[^a-zA-Z0-9 _.-]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename="${safeName}.pdf"`,
    );
    res.send(buf);
  });

  router.post('/public/q/:token/respond', async (req, res) => {
    const found = findValidSharedQuotation(req.params.token);
    if (!found.row) {
      res.status(410).json({ error: { code: 'LINK_UNAVAILABLE', message: 'Share link unavailable' } });
      return;
    }
    const schema = z.object({
      decision: z.enum(['accepted', 'rejected']),
      note: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const row = found.row;
    if (row.status === 'expired') {
      res.status(409).json({ error: { code: 'EXPIRED', message: 'Cannot respond to an expired quotation.' } });
      return;
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const history = JSON.parse(row.status_history_json) as Array<{ status: string; at: string; note?: string }>;
    history.push({
      status: parsed.data.decision,
      at: nowIso,
      note: parsed.data.note ? `Client response: ${parsed.data.note}` : 'Client responded via shared link',
    });

    db.prepare('UPDATE quotations SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.decision,
      JSON.stringify(history),
      nowIso,
      row.id,
    );
    logActivity(
      `quotation_${parsed.data.decision}`,
      { via: 'public_link', note: parsed.data.note },
      row.id,
      row.client_id,
    );
    await syncRowToMongo('quotations', row.id);

    res.json({ data: { status: parsed.data.decision, updatedAt: nowIso } });
  });

  // ================= PROTECTED ROUTES BELOW =================
  router.use(requireAuth);

  // ================= DASHBOARD =================
  router.get('/dashboard/stats', (req, res) => {
    expireOverdueQuotations();
    const db = getDb();
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';

    const whereClauses: string[] = [];
    const params: string[] = [];
    if (from) {
      whereClauses.push('date >= ?');
      params.push(from);
    }
    if (to) {
      whereClauses.push('date <= ?');
      params.push(to);
    }
    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const quotes = db
      .prepare(`SELECT id, number, status, date, valid_until, client_id, client_snapshot_json, project_name, currency, totals_json, created_at FROM quotations ${whereSql} ORDER BY date DESC, created_at DESC`)
      .all(...params) as Array<{
        id: string;
        number: string;
        status: string;
        date: string;
        valid_until: string;
        client_id: string;
        client_snapshot_json: string;
        project_name: string;
        currency: string;
        totals_json: string;
        created_at: string;
      }>;

    const counts: Record<string, number> = {
      total: quotes.length,
      draft: 0,
      sent: 0,
      viewed: 0,
      accepted: 0,
      rejected: 0,
      expired: 0,
      pending: 0,
    };

    let totalQuotedAmount = 0;
    let acceptedAmount = 0;
    const monthlyMap = new Map<string, { month: string; count: number; quotedValue: number; acceptedValue: number }>();

    for (const q of quotes) {
      counts[q.status] = (counts[q.status] || 0) + 1;
      if (q.status === 'sent' || q.status === 'viewed') counts.pending += 1;
      const totals = JSON.parse(q.totals_json) as { grandTotal: number };
      totalQuotedAmount += totals.grandTotal;
      if (q.status === 'accepted') acceptedAmount += totals.grandTotal;

      const monthKey = q.date.slice(0, 7); // YYYY-MM
      const entry = monthlyMap.get(monthKey) ?? {
        month: monthKey,
        count: 0,
        quotedValue: 0,
        acceptedValue: 0,
      };
      entry.count += 1;
      entry.quotedValue = Number((entry.quotedValue + totals.grandTotal).toFixed(2));
      if (q.status === 'accepted') {
        entry.acceptedValue = Number((entry.acceptedValue + totals.grandTotal).toFixed(2));
      }
      monthlyMap.set(monthKey, entry);
    }

    const paymentsAll = db.prepare('SELECT quotation_id, amount, date FROM payments').all() as Array<{
      quotation_id: string;
      amount: number;
      date: string;
    }>;
    const paidByQuote = new Map<string, number>();
    let totalReceived = 0;
    for (const p of paymentsAll) {
      paidByQuote.set(p.quotation_id, (paidByQuote.get(p.quotation_id) || 0) + p.amount);
      if ((!from || p.date >= from) && (!to || p.date <= to)) {
        totalReceived += p.amount;
      }
    }

    const acceptedQuotes = db
      .prepare("SELECT id, totals_json FROM quotations WHERE status = 'accepted'")
      .all() as Array<{ id: string; totals_json: string }>;
    let outstandingPayments = 0;
    for (const aq of acceptedQuotes) {
      const gt = (JSON.parse(aq.totals_json) as { grandTotal: number }).grandTotal;
      const paid = paidByQuote.get(aq.id) || 0;
      outstandingPayments += Math.max(0, gt - paid);
    }

    const expensesAll = db.prepare('SELECT amount, date FROM expenses').all() as Array<{
      amount: number;
      date: string;
    }>;
    let totalExpenses = 0;
    for (const e of expensesAll) {
      if ((!from || e.date >= from) && (!to || e.date <= to)) {
        totalExpenses += e.amount;
      }
    }

    const recentQuotations = quotes.slice(0, 8).map((q) => ({
      id: q.id,
      number: q.number,
      status: q.status,
      date: q.date,
      validUntil: q.valid_until,
      clientId: q.client_id,
      clientName: JSON.parse(q.client_snapshot_json).name,
      projectName: q.project_name,
      currency: q.currency,
      grandTotal: JSON.parse(q.totals_json).grandTotal,
    }));

    const recentClients = db
      .prepare(
        `SELECT id, name, contact_person, email, mobile, state, created_at
         FROM clients WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 6`,
      )
      .all() as Array<{
        id: string;
        name: string;
        contact_person: string;
        email: string;
        mobile: string;
        state: string;
        created_at: string;
      }>;

    const statusDistribution = QUOTATION_STATUSES.map((s) => ({
      status: s,
      count: counts[s] || 0,
    })).filter((d) => d.count > 0);

    const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    res.json({
      data: {
        counts,
        totalQuotedAmount: Number(totalQuotedAmount.toFixed(2)),
        acceptedAmount: Number(acceptedAmount.toFixed(2)),
        outstandingPayments: Number(outstandingPayments.toFixed(2)),
        totalReceived: Number(totalReceived.toFixed(2)),
        totalExpenses: Number(totalExpenses.toFixed(2)),
        monthlySeries,
        statusDistribution,
        recentQuotations,
        recentClients: recentClients.map((c) => ({
          id: c.id,
          name: c.name,
          contactPerson: c.contact_person,
          email: c.email,
          mobile: c.mobile,
          state: c.state,
          createdAt: c.created_at,
        })),
      },
    });
  });

  // ================= CLIENTS =================
  router.get('/clients', (req, res) => {
    const db = getDb();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const sortBy = req.query.sort === 'name' ? 'name ASC' : 'created_at DESC';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const offset = (page - 1) * limit;

    const clauses = ['deleted_at IS NULL'];
    const params: Array<string | number> = [];
    if (search) {
      clauses.push(
        '(LOWER(name) LIKE ? OR LOWER(contact_person) LIKE ? OR LOWER(email) LIKE ? OR LOWER(mobile) LIKE ?)',
      );
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }
    if (state) {
      clauses.push('state = ?');
      params.push(state);
    }
    const whereSql = `WHERE ${clauses.join(' AND ')}`;

    const totalRow = db.prepare(`SELECT COUNT(*) as c FROM clients ${whereSql}`).get(...params) as { c: number };
    const rows = db
      .prepare(`SELECT * FROM clients ${whereSql} ORDER BY ${sortBy} LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as Array<{
        id: string;
        name: string;
        contact_person: string;
        email: string;
        mobile: string;
        address: string;
        gstin: string;
        state: string;
        notes: string;
        created_at: string;
        updated_at: string;
      }>;

    // Attach quotation counts per client
    const quoteStats = db
      .prepare('SELECT client_id, COUNT(*) as cnt FROM quotations GROUP BY client_id')
      .all() as Array<{ client_id: string; cnt: number }>;
    const countMap = new Map(quoteStats.map((s) => [s.client_id, s.cnt]));

    res.json({
      data: {
        items: rows.map((c) => ({
          id: c.id,
          name: c.name,
          contactPerson: c.contact_person,
          email: c.email,
          mobile: c.mobile,
          address: c.address,
          gstin: c.gstin,
          state: c.state,
          notes: c.notes,
          quotationCount: countMap.get(c.id) || 0,
          createdAt: c.created_at,
          updatedAt: c.updated_at,
        })),
        total: totalRow.c,
        page,
        limit,
      },
    });
  });

  router.post('/clients', async (req, res) => {
    const parsed = clientSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const id = `cli-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const d = parsed.data;
    db.prepare(
      `INSERT INTO clients (id, name, contact_person, email, mobile, address, gstin, state, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, d.name, d.contactPerson, d.email, d.mobile, d.address, d.gstin, d.state, d.notes, now, now);

    logActivity('client_created', { name: d.name }, null, id);
    await syncRowToMongo('clients', id);
    res.status(201).json({
      data: { id, ...d, quotationCount: 0, createdAt: now, updatedAt: now },
    });
  });

  router.get('/clients/:id', (req, res) => {
    expireOverdueQuotations();
    const db = getDb();
    const c = db
      .prepare('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(req.params.id) as
      | {
          id: string;
          name: string;
          contact_person: string;
          email: string;
          mobile: string;
          address: string;
          gstin: string;
          state: string;
          notes: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!c) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Client not found' } });
      return;
    }

    const quotes = db
      .prepare('SELECT * FROM quotations WHERE client_id = ? ORDER BY date DESC, created_at DESC')
      .all(c.id) as unknown as RawQuotationRow[];

    const payments = db
      .prepare('SELECT quotation_id, amount FROM payments WHERE client_id = ?')
      .all(c.id) as Array<{ quotation_id: string; amount: number }>;

    const paidByQuote = new Map<string, number>();
    let totalPaid = 0;
    for (const p of payments) {
      paidByQuote.set(p.quotation_id, (paidByQuote.get(p.quotation_id) || 0) + p.amount);
      totalPaid += p.amount;
    }

    let totalQuoted = 0;
    let totalAccepted = 0;
    const serializedQuotes = quotes.map((q) => {
      const sq = serializeQuotation(q, paidByQuote.get(q.id) || 0);
      totalQuoted += sq.totals.grandTotal;
      if (sq.status === 'accepted') totalAccepted += sq.totals.grandTotal;
      return sq;
    });

    res.json({
      data: {
        client: {
          id: c.id,
          name: c.name,
          contactPerson: c.contact_person,
          email: c.email,
          mobile: c.mobile,
          address: c.address,
          gstin: c.gstin,
          state: c.state,
          notes: c.notes,
          createdAt: c.created_at,
          updatedAt: c.updated_at,
        },
        quotations: serializedQuotes,
        summary: {
          totalQuoted: Number(totalQuoted.toFixed(2)),
          totalAccepted: Number(totalAccepted.toFixed(2)),
          totalPaid: Number(totalPaid.toFixed(2)),
          quotationCount: serializedQuotes.length,
        },
      },
    });
  });

  router.put('/clients/:id', async (req, res) => {
    const parsed = clientSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Client not found' } });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE clients SET name = ?, contact_person = ?, email = ?, mobile = ?, address = ?, gstin = ?, state = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
    ).run(d.name, d.contactPerson, d.email, d.mobile, d.address, d.gstin, d.state, d.notes, now, req.params.id);

    await syncRowToMongo('clients', req.params.id);
    res.json({ data: { id: req.params.id, ...d, updatedAt: now } });
  });

  router.delete('/clients/:id', async (req, res) => {
    const db = getDb();
    const existing = db
      .prepare('SELECT id, name FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(req.params.id) as { id: string; name: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Client not found' } });
      return;
    }
    const qCount = db
      .prepare('SELECT COUNT(*) as c FROM quotations WHERE client_id = ?')
      .get(req.params.id) as { c: number };

    if (qCount.c > 0) {
      db.prepare('UPDATE clients SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        new Date().toISOString(),
        req.params.id,
      );
      await syncRowToMongo('clients', req.params.id);
    } else {
      db.prepare('DELETE FROM clients WHERE id = ?').run(req.params.id);
      await deleteRowFromMongo('clients', req.params.id);
    }
    logActivity('client_deleted', { name: existing.name, soft: qCount.c > 0 }, null, req.params.id);
    res.json({ data: { ok: true, softDeleted: qCount.c > 0 } });
  });

  // ================= QUOTATIONS =================
  function buildQuotationFilterQuery(query: Request['query']) {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (typeof query.status === 'string' && query.status && query.status !== 'all') {
      clauses.push('status = ?');
      params.push(query.status);
    }
    if (typeof query.clientId === 'string' && query.clientId) {
      clauses.push('client_id = ?');
      params.push(query.clientId);
    }
    if (typeof query.from === 'string' && query.from) {
      clauses.push('date >= ?');
      params.push(query.from);
    }
    if (typeof query.to === 'string' && query.to) {
      clauses.push('date <= ?');
      params.push(query.to);
    }
    if (typeof query.search === 'string' && query.search.trim()) {
      const s = `%${query.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(number) LIKE ? OR LOWER(project_name) LIKE ? OR LOWER(client_snapshot_json) LIKE ?)');
      params.push(s, s, s);
    }
    return {
      whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
      params,
    };
  }

  router.get('/quotations', (req, res) => {
    expireOverdueQuotations();
    const db = getDb();
    const { whereSql, params } = buildQuotationFilterQuery(req.query);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const offset = (page - 1) * limit;

    const totalRow = db
      .prepare(`SELECT COUNT(*) as c FROM quotations ${whereSql}`)
      .get(...params) as { c: number };
    const rows = db
      .prepare(`SELECT * FROM quotations ${whereSql} ORDER BY date DESC, created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as unknown as RawQuotationRow[];

    const paymentRows = db
      .prepare('SELECT quotation_id, SUM(amount) as paid FROM payments GROUP BY quotation_id')
      .all() as Array<{ quotation_id: string; paid: number }>;
    const paidMap = new Map(paymentRows.map((p) => [p.quotation_id, p.paid]));

    res.json({
      data: {
        items: rows.map((r) => serializeQuotation(r, paidMap.get(r.id) || 0)),
        total: totalRow.c,
        page,
        limit,
      },
    });
  });

  router.post('/quotations', async (req, res) => {
    const parsed = quotationSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const d = parsed.data;
    const db = getDb();
    const client = db
      .prepare('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(d.clientId) as
      | {
          id: string;
          name: string;
          contact_person: string;
          email: string;
          mobile: string;
          address: string;
          gstin: string;
          state: string;
        }
      | undefined;

    if (!client) {
      res.status(404).json({ error: { code: 'CLIENT_NOT_FOUND', message: 'Selected client was not found' } });
      return;
    }

    const settings = getSettings();
    const clientSnapshot = {
      id: client.id,
      name: client.name,
      contactPerson: client.contact_person,
      email: client.email,
      mobile: client.mobile,
      address: client.address,
      gstin: client.gstin,
      state: client.state,
    };

    const taxMode =
      d.taxModeOverride && d.taxModeOverride !== 'auto'
        ? d.taxModeOverride
        : deriveTaxMode(settings.profile.state, client.state, settings.gst.enabled);

    const calc = calculateQuotationTotals({
      items: d.items,
      additionalDiscount: d.additionalDiscount,
      shipping: d.shipping,
      taxMode,
      enableRoundOff: d.enableRoundOff,
      currency: d.currency,
    });

    const year = Number(d.date.slice(0, 4)) || new Date().getFullYear();
    const num = nextQuotationNumber(settings.numbering.prefix, settings.numbering.padding, year);
    const id = `quo-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const status = d.status ?? 'draft';
    const history = [{ status, at: nowIso, note: status === 'draft' ? 'Draft created' : 'Quotation created' }];

    db.prepare(
      `INSERT INTO quotations (
        id, number, year, seq, status, status_history_json, date, valid_until,
        client_id, client_snapshot_json, project_name, project_description,
        payment_terms, delivery_timeline, currency, items_json,
        additional_discount_json, shipping, totals_json, tax_mode, tax_mode_override,
        enable_round_off, terms_json, notes, template, include_payment_info,
        payment_info_json, pdf_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      id,
      num.number,
      num.year,
      num.seq,
      status,
      JSON.stringify(history),
      d.date,
      d.validUntil,
      client.id,
      JSON.stringify(clientSnapshot),
      d.projectName,
      d.projectDescription,
      d.paymentTerms,
      d.deliveryTimeline,
      d.currency,
      JSON.stringify(calc.items),
      JSON.stringify(d.additionalDiscount),
      d.shipping,
      JSON.stringify(calc.totals),
      taxMode,
      d.taxModeOverride ?? 'auto',
      d.enableRoundOff ? 1 : 0,
      JSON.stringify(d.terms),
      d.notes,
      d.template,
      d.includePaymentInfo ? 1 : 0,
      JSON.stringify(settings.bank),
      nowIso,
      nowIso,
    );

    logActivity('quotation_created', { number: num.number, total: calc.totals.grandTotal }, id, client.id);
    await syncRowToMongo('quotations', id);

    const created = db.prepare('SELECT * FROM quotations WHERE id = ?').get(id) as unknown as RawQuotationRow;
    res.status(201).json({ data: serializeQuotation(created, 0) });
  });

  router.get('/quotations/:id', (req, res) => {
    expireOverdueQuotations();
    const db = getDb();
    const row = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as unknown as RawQuotationRow | undefined;
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }
    const paidRow = db
      .prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE quotation_id = ?')
      .get(row.id) as { paid: number };
    const activities = db
      .prepare('SELECT * FROM activity_logs WHERE quotation_id = ? ORDER BY at DESC LIMIT 30')
      .all(row.id) as Array<{ id: string; type: string; meta_json: string; at: string }>;

    res.json({
      data: {
        ...serializeQuotation(row, paidRow.paid),
        activities: activities.map((a) => ({
          id: a.id,
          type: a.type,
          meta: JSON.parse(a.meta_json),
          at: a.at,
        })),
      },
    });
  });

  router.put('/quotations/:id', async (req, res) => {
    const parsed = quotationSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const existing = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as unknown as
      | RawQuotationRow
      | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }

    const d = parsed.data;
    const client = db
      .prepare('SELECT * FROM clients WHERE id = ?')
      .get(d.clientId) as
      | {
          id: string;
          name: string;
          contact_person: string;
          email: string;
          mobile: string;
          address: string;
          gstin: string;
          state: string;
        }
      | undefined;
    if (!client) {
      res.status(404).json({ error: { code: 'CLIENT_NOT_FOUND', message: 'Client not found' } });
      return;
    }

    const settings = getSettings();
    const clientSnapshot = {
      id: client.id,
      name: client.name,
      contactPerson: client.contact_person,
      email: client.email,
      mobile: client.mobile,
      address: client.address,
      gstin: client.gstin,
      state: client.state,
    };

    const taxMode =
      d.taxModeOverride && d.taxModeOverride !== 'auto'
        ? d.taxModeOverride
        : deriveTaxMode(settings.profile.state, client.state, settings.gst.enabled);

    const calc = calculateQuotationTotals({
      items: d.items,
      additionalDiscount: d.additionalDiscount,
      shipping: d.shipping,
      taxMode,
      enableRoundOff: d.enableRoundOff,
      currency: d.currency,
    });

    const nowIso = new Date().toISOString();
    const history = JSON.parse(existing.status_history_json) as Array<{ status: string; at: string; note?: string }>;
    let pdfVersion = existing.pdf_version;
    const nextStatus = d.status ?? existing.status;

    if (existing.status === 'sent' || existing.status === 'viewed') {
      pdfVersion += 1;
      history.push({
        status: nextStatus,
        at: nowIso,
        note: `Quotation revised (PDF v${pdfVersion})`,
      });
    } else if (nextStatus !== existing.status) {
      history.push({ status: nextStatus, at: nowIso, note: 'Status updated' });
    }

    db.prepare(
      `UPDATE quotations SET
        status = ?, status_history_json = ?, date = ?, valid_until = ?,
        client_id = ?, client_snapshot_json = ?, project_name = ?, project_description = ?,
        payment_terms = ?, delivery_timeline = ?, currency = ?, items_json = ?,
        additional_discount_json = ?, shipping = ?, totals_json = ?, tax_mode = ?,
        tax_mode_override = ?, enable_round_off = ?, terms_json = ?, notes = ?,
        template = ?, include_payment_info = ?, pdf_version = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      nextStatus,
      JSON.stringify(history),
      d.date,
      d.validUntil,
      client.id,
      JSON.stringify(clientSnapshot),
      d.projectName,
      d.projectDescription,
      d.paymentTerms,
      d.deliveryTimeline,
      d.currency,
      JSON.stringify(calc.items),
      JSON.stringify(d.additionalDiscount),
      d.shipping,
      JSON.stringify(calc.totals),
      taxMode,
      d.taxModeOverride ?? 'auto',
      d.enableRoundOff ? 1 : 0,
      JSON.stringify(d.terms),
      d.notes,
      d.template,
      d.includePaymentInfo ? 1 : 0,
      pdfVersion,
      nowIso,
      existing.id,
    );

    logActivity('quotation_updated', { number: existing.number, pdfVersion }, existing.id, client.id);
    await syncRowToMongo('quotations', existing.id);

    const updated = db.prepare('SELECT * FROM quotations WHERE id = ?').get(existing.id) as unknown as RawQuotationRow;
    const paidRow = db
      .prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE quotation_id = ?')
      .get(existing.id) as { paid: number };
    res.json({ data: serializeQuotation(updated, paidRow.paid) });
  });

  router.delete('/quotations/:id', async (req, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT id, number FROM quotations WHERE id = ?').get(req.params.id) as
      | { id: string; number: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }
    db.prepare('DELETE FROM quotations WHERE id = ?').run(req.params.id);
    await deleteRowFromMongo('quotations', req.params.id);
    logActivity('quotation_deleted', { number: existing.number }, null, null);
    res.json({ data: { ok: true } });
  });

  router.post('/quotations/:id/duplicate', async (req, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as unknown as
      | RawQuotationRow
      | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }

    const settings = getSettings();
    const today = new Date().toISOString().slice(0, 10);
    const validUntil = new Date(Date.now() + settings.defaultValidityDays * 86400_000)
      .toISOString()
      .slice(0, 10);
    const year = Number(today.slice(0, 4));
    const num = nextQuotationNumber(settings.numbering.prefix, settings.numbering.padding, year);
    const newId = `quo-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const history = [{ status: 'draft', at: nowIso, note: `Duplicated from ${existing.number}` }];

    db.prepare(
      `INSERT INTO quotations (
        id, number, year, seq, status, status_history_json, date, valid_until,
        client_id, client_snapshot_json, project_name, project_description,
        payment_terms, delivery_timeline, currency, items_json,
        additional_discount_json, shipping, totals_json, tax_mode, tax_mode_override,
        enable_round_off, terms_json, notes, template, include_payment_info,
        payment_info_json, pdf_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      newId,
      num.number,
      num.year,
      num.seq,
      JSON.stringify(history),
      today,
      validUntil,
      existing.client_id,
      existing.client_snapshot_json,
      `${existing.project_name} (Copy)`,
      existing.project_description,
      existing.payment_terms,
      existing.delivery_timeline,
      existing.currency,
      existing.items_json,
      existing.additional_discount_json,
      existing.shipping,
      existing.totals_json,
      existing.tax_mode,
      existing.tax_mode_override,
      existing.enable_round_off,
      existing.terms_json,
      existing.notes,
      existing.template,
      existing.include_payment_info,
      JSON.stringify(settings.bank),
      nowIso,
      nowIso,
    );

    logActivity('quotation_duplicated', { from: existing.number, to: num.number }, newId, existing.client_id);
    await syncRowToMongo('quotations', newId);
    const dup = db.prepare('SELECT * FROM quotations WHERE id = ?').get(newId) as unknown as RawQuotationRow;
    res.status(201).json({ data: serializeQuotation(dup, 0) });
  });

  router.post('/quotations/:id/status', async (req, res) => {
    const schema = z.object({
      status: z.enum(QUOTATION_STATUSES),
      note: z.string().trim().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const existing = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as unknown as
      | RawQuotationRow
      | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }

    const nowIso = new Date().toISOString();
    const history = JSON.parse(existing.status_history_json) as Array<{ status: string; at: string; note?: string }>;
    history.push({
      status: parsed.data.status,
      at: nowIso,
      note: parsed.data.note || `Marked as ${parsed.data.status}`,
    });

    db.prepare('UPDATE quotations SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.status,
      JSON.stringify(history),
      nowIso,
      existing.id,
    );
    logActivity(
      'quotation_status_changed',
      { from: existing.status, to: parsed.data.status, note: parsed.data.note },
      existing.id,
      existing.client_id,
    );
    await syncRowToMongo('quotations', existing.id);

    const updated = db.prepare('SELECT * FROM quotations WHERE id = ?').get(existing.id) as unknown as RawQuotationRow;
    res.json({ data: serializeQuotation(updated, 0) });
  });

  router.get('/quotations/:id/pdf', async (req, res) => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as unknown as RawQuotationRow | undefined;
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }
    const settings = getSettings();
    const clientSnap = JSON.parse(row.client_snapshot_json);
    const tplOverride = 'modern' as const;

    const payload: PdfQuotationPayload = {
      number: row.number,
      status: row.status,
      date: row.date,
      validUntil: row.valid_until,
      projectName: row.project_name,
      projectDescription: row.project_description,
      paymentTerms: row.payment_terms,
      deliveryTimeline: row.delivery_timeline,
      currency: row.currency,
      taxMode: row.tax_mode,
      clientSnapshot: clientSnap,
      items: JSON.parse(row.items_json),
      totals: JSON.parse(row.totals_json),
      terms: JSON.parse(row.terms_json),
      notes: row.notes,
      template: tplOverride,
      includePaymentInfo: Boolean(row.include_payment_info),
      paymentInfo: JSON.parse(row.payment_info_json),
    };

    const buf = await generateQuotationPdfBuffer(payload, settings);
    const safeName = `${row.number} - ${clientSnap.name}`.replace(/[^a-zA-Z0-9 _.-]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename="${safeName}.pdf"`,
    );
    res.send(buf);
  });

  router.post('/quotations/:id/share', async (req, res) => {
    const schema = z.object({
      expiryDays: z.coerce.number().int().min(1).max(365).default(15),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const existing = db.prepare('SELECT id, number, client_id FROM quotations WHERE id = ?').get(req.params.id) as
      | { id: string; number: string; client_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }

    const { token, tokenHash } = generateShareToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + parsed.data.expiryDays * 86400_000).toISOString();
    const nowIso = now.toISOString();

    db.prepare(
      `UPDATE quotations SET
        share_token_hash = ?, share_expires_at = ?, share_revoked_at = NULL,
        share_created_at = ?, share_views = 0, share_last_viewed_at = NULL, updated_at = ?
       WHERE id = ?`,
    ).run(tokenHash, expiresAt, nowIso, nowIso, existing.id);

    logActivity('share_link_created', { expiryDays: parsed.data.expiryDays }, existing.id, existing.client_id);
    await syncRowToMongo('quotations', existing.id);

    const url = `${getAppBaseUrl(req)}/q/${token}`;
    res.json({
      data: {
        token,
        url,
        expiresAt,
        createdAt: nowIso,
      },
    });
  });

  router.delete('/quotations/:id/share', async (req, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT id, client_id FROM quotations WHERE id = ?').get(req.params.id) as
      | { id: string; client_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE quotations SET share_revoked_at = ?, updated_at = ? WHERE id = ?').run(
      nowIso,
      nowIso,
      existing.id,
    );
    logActivity('share_link_revoked', {}, existing.id, existing.client_id);
    await syncRowToMongo('quotations', existing.id);
    res.json({ data: { revokedAt: nowIso } });
  });

  router.post('/quotations/:id/send', async (req, res) => {
    const schema = z.object({
      to: z.array(z.string().trim().email()).min(1, 'At least one recipient email is required'),
      cc: z.array(z.string().trim().email()).optional().default([]),
      bcc: z.array(z.string().trim().email()).optional().default([]),
      subject: z.string().trim().min(1, 'Subject is required').max(240),
      body: z.string().trim().min(1, 'Email body is required').max(8000),
      includeShareLink: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const row = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as unknown as RawQuotationRow | undefined;
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }

    const settings = getSettings();
    const clientSnap = JSON.parse(row.client_snapshot_json);
    const totals = JSON.parse(row.totals_json) as { grandTotal: number };

    let shareUrl = '';
    if (parsed.data.includeShareLink) {
      const { token, tokenHash } = generateShareToken();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + settings.defaultValidityDays * 86400_000).toISOString();
      db.prepare(
        `UPDATE quotations SET
          share_token_hash = ?, share_expires_at = ?, share_revoked_at = NULL,
          share_created_at = ?, share_views = 0, share_last_viewed_at = NULL
         WHERE id = ?`,
      ).run(tokenHash, expiresAt, now.toISOString(), row.id);
      shareUrl = `${getAppBaseUrl(req)}/q/${token}`;
    }

    const vars = {
      clientName: clientSnap.contactPerson || clientSnap.name,
      quotationNumber: row.number,
      amount: formatMoney(totals.grandTotal, row.currency),
      validUntil: row.valid_until,
      link: shareUrl || getAppBaseUrl(req),
    };

    const resolvedSubject = interpolateEmailTemplate(parsed.data.subject, vars);
    const resolvedBody = interpolateEmailTemplate(parsed.data.body, vars);

    const pdfPayload: PdfQuotationPayload = {
      number: row.number,
      status: row.status === 'draft' ? 'sent' : row.status,
      date: row.date,
      validUntil: row.valid_until,
      projectName: row.project_name,
      projectDescription: row.project_description,
      paymentTerms: row.payment_terms,
      deliveryTimeline: row.delivery_timeline,
      currency: row.currency,
      taxMode: row.tax_mode,
      clientSnapshot: clientSnap,
      items: JSON.parse(row.items_json),
      totals: JSON.parse(row.totals_json),
      terms: JSON.parse(row.terms_json),
      notes: row.notes,
      template: row.template,
      includePaymentInfo: Boolean(row.include_payment_info),
      paymentInfo: JSON.parse(row.payment_info_json),
    };

    const pdfBuffer = await generateQuotationPdfBuffer(pdfPayload, settings);
    const safeFilename = `${row.number} - ${clientSnap.name}`.replace(/[^a-zA-Z0-9 _.-]/g, '') + '.pdf';

    const result = await sendQuotationEmail({
      to: parsed.data.to,
      cc: parsed.data.cc,
      bcc: parsed.data.bcc,
      subject: resolvedSubject,
      bodyText: resolvedBody,
      quotationNumber: row.number,
      clientName: clientSnap.name,
      grandTotal: totals.grandTotal,
      currency: row.currency,
      validUntil: row.valid_until,
      shareUrl: shareUrl || undefined,
      pdfBuffer,
      pdfFilename: safeFilename,
      settings,
    });

    const nowIso = new Date().toISOString();
    const emailRecord = {
      lastSentAt: nowIso,
      to: parsed.data.to,
      cc: parsed.data.cc,
      subject: resolvedSubject,
      status: result.ok ? 'sent' : 'failed',
      messageId: result.messageId ?? null,
      error: result.error ?? null,
    };

    if (!result.ok) {
      db.prepare('UPDATE quotations SET email_json = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(emailRecord),
        nowIso,
        row.id,
      );
      logActivity('email_failed', { to: parsed.data.to, error: result.error }, row.id, row.client_id);
      await syncRowToMongo('quotations', row.id);
      res.status(502).json({
        error: {
          code: 'EMAIL_FAILED',
          message: result.error || 'Failed to send email',
        },
        data: { email: emailRecord, shareUrl },
      });
      return;
    }

    const history = JSON.parse(row.status_history_json) as Array<{ status: string; at: string; note?: string }>;
    let nextStatus = row.status;
    if (row.status === 'draft') {
      nextStatus = 'sent';
      history.push({ status: 'sent', at: nowIso, note: `Emailed to ${parsed.data.to.join(', ')}` });
    }

    db.prepare(
      'UPDATE quotations SET status = ?, status_history_json = ?, email_json = ?, updated_at = ? WHERE id = ?',
    ).run(nextStatus, JSON.stringify(history), JSON.stringify(emailRecord), nowIso, row.id);

    logActivity('email_sent', { to: parsed.data.to, messageId: result.messageId }, row.id, row.client_id);
    await syncRowToMongo('quotations', row.id);
    res.json({ data: { email: emailRecord, status: nextStatus, shareUrl } });
  });

  // ================= EXPORT CSV =================
  router.get('/export/quotations', (req, res) => {
    expireOverdueQuotations();
    const db = getDb();
    const { whereSql, params } = buildQuotationFilterQuery(req.query);
    const rows = db
      .prepare(`SELECT * FROM quotations ${whereSql} ORDER BY date DESC, created_at DESC`)
      .all(...params) as unknown as RawQuotationRow[];

    const headers = [
      'Quotation Number',
      'Date',
      'Client',
      'Project',
      'Status',
      'Currency',
      'Subtotal',
      'Total Tax',
      'Grand Total',
      'Valid Until',
    ];
    const csvRows = rows.map((r) => {
      const clientSnap = JSON.parse(r.client_snapshot_json);
      const totals = JSON.parse(r.totals_json);
      return [
        r.number,
        r.date,
        clientSnap.name,
        r.project_name,
        r.status.toUpperCase(),
        r.currency,
        totals.subtotal.toFixed(2),
        totals.totalTax.toFixed(2),
        totals.grandTotal.toFixed(2),
        r.valid_until,
      ];
    });

    const csv = buildCsv(headers, csvRows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="av-quotations-export.csv"');
    res.send(csv);
  });

  // ================= CATALOGUE =================
  router.get('/catalogue', (req, res) => {
    const db = getDb();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const activeOnly = req.query.active === '1';
    const clauses: string[] = [];
    const params: string[] = [];
    if (search) {
      clauses.push('(LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(hsn_sac) LIKE ?)');
      const s = `%${search}%`;
      params.push(s, s, s);
    }
    if (activeOnly) clauses.push('active = 1');
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM catalogue_items ${whereSql} ORDER BY created_at DESC`)
      .all(...params) as Array<{
        id: string;
        type: 'product' | 'service';
        name: string;
        description: string;
        unit: string;
        rate: number;
        tax_percent: number;
        hsn_sac: string;
        active: number;
        created_at: string;
        updated_at: string;
      }>;

    res.json({
      data: rows.map((r) => ({
        id: r.id,
        type: r.type,
        name: r.name,
        description: r.description,
        unit: r.unit,
        rate: r.rate,
        taxPercent: r.tax_percent,
        hsnSac: r.hsn_sac,
        active: Boolean(r.active),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/catalogue', async (req, res) => {
    const parsed = catalogueItemSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO catalogue_items (id, type, name, description, unit, rate, tax_percent, hsn_sac, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, d.type, d.name, d.description, d.unit, d.rate, d.taxPercent, d.hsnSac, d.active ? 1 : 0, now, now);
    await syncRowToMongo('catalogue_items', id);
    res.status(201).json({ data: { id, ...d, createdAt: now, updatedAt: now } });
  });

  router.put('/catalogue/:id', async (req, res) => {
    const parsed = catalogueItemSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const existing = db.prepare('SELECT id FROM catalogue_items WHERE id = ?').get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Catalogue item not found' } });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE catalogue_items SET type = ?, name = ?, description = ?, unit = ?, rate = ?, tax_percent = ?, hsn_sac = ?, active = ?, updated_at = ?
       WHERE id = ?`,
    ).run(d.type, d.name, d.description, d.unit, d.rate, d.taxPercent, d.hsnSac, d.active ? 1 : 0, now, req.params.id);
    await syncRowToMongo('catalogue_items', req.params.id);
    res.json({ data: { id: req.params.id, ...d, updatedAt: now } });
  });

  router.delete('/catalogue/:id', async (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM catalogue_items WHERE id = ?').run(req.params.id);
    await deleteRowFromMongo('catalogue_items', req.params.id);
    res.json({ data: { ok: true } });
  });

  // ================= QUOTATION TEMPLATES =================
  router.get('/templates', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM quotation_templates ORDER BY created_at DESC')
      .all() as Array<{
        id: string;
        name: string;
        project_description: string;
        items_json: string;
        terms_json: string;
        payment_terms: string;
        delivery_timeline: string;
        pdf_template: string;
        created_at: string;
        updated_at: string;
      }>;
    res.json({
      data: rows.map((r) => ({
        id: r.id,
        name: r.name,
        projectDescription: r.project_description,
        items: JSON.parse(r.items_json),
        terms: JSON.parse(r.terms_json),
        paymentTerms: r.payment_terms,
        deliveryTimeline: r.delivery_timeline,
        pdfTemplate: r.pdf_template,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/templates', async (req, res) => {
    const parsed = quotationTemplateSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const id = `qtpl-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO quotation_templates (id, name, project_description, items_json, terms_json, payment_terms, delivery_timeline, pdf_template, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      d.name,
      d.projectDescription,
      JSON.stringify(d.items),
      JSON.stringify(d.terms),
      d.paymentTerms,
      d.deliveryTimeline,
      d.pdfTemplate,
      now,
      now,
    );
    await syncRowToMongo('quotation_templates', id);
    res.status(201).json({ data: { id, ...d, createdAt: now, updatedAt: now } });
  });

  router.put('/templates/:id', async (req, res) => {
    const parsed = quotationTemplateSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE quotation_templates SET name = ?, project_description = ?, items_json = ?, terms_json = ?, payment_terms = ?, delivery_timeline = ?, pdf_template = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      d.name,
      d.projectDescription,
      JSON.stringify(d.items),
      JSON.stringify(d.terms),
      d.paymentTerms,
      d.deliveryTimeline,
      d.pdfTemplate,
      now,
      req.params.id,
    );
    await syncRowToMongo('quotation_templates', req.params.id);
    res.json({ data: { id: req.params.id, ...d, updatedAt: now } });
  });

  router.delete('/templates/:id', async (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM quotation_templates WHERE id = ?').run(req.params.id);
    await deleteRowFromMongo('quotation_templates', req.params.id);
    res.json({ data: { ok: true } });
  });

  // ================= TERMS TEMPLATES =================
  router.get('/terms', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM terms_templates ORDER BY is_default DESC, created_at DESC')
      .all() as Array<{
        id: string;
        name: string;
        terms_json: string;
        is_default: number;
        created_at: string;
        updated_at: string;
      }>;
    res.json({
      data: rows.map((r) => ({
        id: r.id,
        name: r.name,
        terms: JSON.parse(r.terms_json),
        isDefault: Boolean(r.is_default),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/terms', async (req, res) => {
    const parsed = termsTemplateSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const id = `terms-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    if (d.isDefault) {
      db.prepare('UPDATE terms_templates SET is_default = 0').run();
    }
    db.prepare(
      `INSERT INTO terms_templates (id, name, terms_json, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, d.name, JSON.stringify(d.terms), d.isDefault ? 1 : 0, now, now);
    await syncCollectionToMongo('terms_templates');
    res.status(201).json({ data: { id, ...d, createdAt: now, updatedAt: now } });
  });

  router.put('/terms/:id', async (req, res) => {
    const parsed = termsTemplateSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const now = new Date().toISOString();
    if (d.isDefault) {
      db.prepare('UPDATE terms_templates SET is_default = 0').run();
    }
    db.prepare(
      `UPDATE terms_templates SET name = ?, terms_json = ?, is_default = ?, updated_at = ? WHERE id = ?`,
    ).run(d.name, JSON.stringify(d.terms), d.isDefault ? 1 : 0, now, req.params.id);
    await syncCollectionToMongo('terms_templates');
    res.json({ data: { id: req.params.id, ...d, updatedAt: now } });
  });

  router.delete('/terms/:id', async (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM terms_templates WHERE id = ?').run(req.params.id);
    await deleteRowFromMongo('terms_templates', req.params.id);
    res.json({ data: { ok: true } });
  });

  // ================= PAYMENTS =================
  router.get('/payments', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT p.*, q.number as quotation_number, q.project_name, q.totals_json, q.currency, c.name as client_name
         FROM payments p
         LEFT JOIN quotations q ON q.id = p.quotation_id
         LEFT JOIN clients c ON c.id = p.client_id
         ORDER BY p.date DESC, p.created_at DESC`,
      )
      .all() as Array<{
        id: string;
        quotation_id: string;
        client_id: string;
        amount: number;
        date: string;
        method: string;
        reference: string;
        note: string;
        quotation_number: string;
        project_name: string;
        currency: string;
        client_name: string;
        created_at: string;
      }>;

    res.json({
      data: rows.map((r) => ({
        id: r.id,
        quotationId: r.quotation_id,
        clientId: r.client_id,
        quotationNumber: r.quotation_number || '—',
        projectName: r.project_name || '',
        clientName: r.client_name || '—',
        currency: r.currency || 'INR',
        amount: r.amount,
        date: r.date,
        method: r.method,
        reference: r.reference,
        note: r.note,
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/payments', async (req, res) => {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const quo = db.prepare('SELECT id, client_id, number FROM quotations WHERE id = ?').get(d.quotationId) as
      | { id: string; client_id: string; number: string }
      | undefined;
    if (!quo) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Quotation not found' } });
      return;
    }
    const id = `pay-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO payments (id, quotation_id, client_id, amount, date, method, reference, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, quo.id, quo.client_id, d.amount, d.date, d.method, d.reference, d.note, now, now);

    logActivity('payment_recorded', { amount: d.amount, method: d.method, quotationNumber: quo.number }, quo.id, quo.client_id);
    await syncRowToMongo('payments', id);
    res.status(201).json({ data: { id, ...d, clientId: quo.client_id, createdAt: now } });
  });

  router.delete('/payments/:id', async (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM payments WHERE id = ?').run(req.params.id);
    await deleteRowFromMongo('payments', req.params.id);
    res.json({ data: { ok: true } });
  });

  // ================= EXPENSES =================
  router.get('/expenses', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT e.*, q.number as quotation_number
         FROM expenses e
         LEFT JOIN quotations q ON q.id = e.quotation_id
         ORDER BY e.date DESC, e.created_at DESC`,
      )
      .all() as Array<{
        id: string;
        title: string;
        category: string;
        amount: number;
        date: string;
        quotation_id: string;
        quotation_number: string | null;
        vendor: string;
        attachment_url: string;
        note: string;
        created_at: string;
      }>;

    res.json({
      data: rows.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        amount: r.amount,
        date: r.date,
        quotationId: r.quotation_id,
        quotationNumber: r.quotation_number || '',
        vendor: r.vendor,
        attachmentUrl: r.attachment_url,
        note: r.note,
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/expenses', async (req, res) => {
    const parsed = expenseSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);
    const d = parsed.data;
    const db = getDb();
    const id = `exp-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO expenses (id, title, category, amount, date, quotation_id, vendor, attachment_url, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, d.title, d.category, d.amount, d.date, d.quotationId, d.vendor, d.attachmentUrl, d.note, now, now);
    await syncRowToMongo('expenses', id);
    res.status(201).json({ data: { id, ...d, createdAt: now } });
  });

  router.delete('/expenses/:id', async (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
    await deleteRowFromMongo('expenses', req.params.id);
    res.json({ data: { ok: true } });
  });

  // ================= SETTINGS & UPLOAD =================
  router.get('/settings', (_req, res) => {
    res.json({ data: getSettings() });
  });

  router.put('/settings', async (req, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO settings (id, data_json, updated_at) VALUES ('singleton', ?, ?)
       ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
    ).run(JSON.stringify(parsed.data), now);

    await syncRowToMongo('settings', 'singleton');
    res.json({ data: parsed.data });
  });

  router.post('/upload', async (req, res) => {
    const schema = z.object({
      dataUrl: z
        .string()
        .refine(
          (val) => /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
          'Only PNG, JPEG, or WebP images are permitted',
        ),
      folder: z.enum(['assets', 'expenses']).optional().default('assets'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return zodErrorResponse(res, parsed.error);

    const base64Part = parsed.data.dataUrl.split(',')[1] || '';
    const sizeBytes = Buffer.byteLength(base64Part, 'base64');
    if (sizeBytes > 1.5 * 1024 * 1024) {
      res.status(400).json({
        error: { code: 'FILE_TOO_LARGE', message: 'Image must be smaller than 1.5 MB' },
      });
      return;
    }

    try {
      const uploaded = await uploadImageToCloudinary(parsed.data.dataUrl, parsed.data.folder);
      res.json({ data: { url: uploaded.url, publicId: uploaded.publicId, provider: uploaded.provider } });
    } catch (err) {
      res.status(502).json({
        error: {
          code: 'UPLOAD_FAILED',
          message: err instanceof Error ? err.message : 'Failed to upload image to cloud storage',
        },
      });
    }
  });

  return router;
}

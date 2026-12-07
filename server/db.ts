import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { syncRowToMongo } from './mongo';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.join(DATA_DIR, 'av-quotations.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS admin_auth (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS counters (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact_person TEXT DEFAULT '',
      email TEXT DEFAULT '',
      mobile TEXT DEFAULT '',
      address TEXT DEFAULT '',
      gstin TEXT DEFAULT '',
      state TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      deleted_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(name);
    CREATE INDEX IF NOT EXISTS idx_clients_state ON clients(state);

    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      number TEXT UNIQUE NOT NULL,
      year INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      status TEXT NOT NULL,
      status_history_json TEXT NOT NULL,
      date TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      client_id TEXT NOT NULL,
      client_snapshot_json TEXT NOT NULL,
      project_name TEXT NOT NULL,
      project_description TEXT DEFAULT '',
      payment_terms TEXT DEFAULT '',
      delivery_timeline TEXT DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'INR',
      items_json TEXT NOT NULL,
      additional_discount_json TEXT NOT NULL,
      shipping REAL NOT NULL DEFAULT 0,
      totals_json TEXT NOT NULL,
      tax_mode TEXT NOT NULL,
      tax_mode_override TEXT NOT NULL DEFAULT 'auto',
      enable_round_off INTEGER NOT NULL DEFAULT 0,
      terms_json TEXT NOT NULL,
      notes TEXT DEFAULT '',
      template TEXT NOT NULL DEFAULT 'modern',
      include_payment_info INTEGER NOT NULL DEFAULT 1,
      payment_info_json TEXT NOT NULL,
      share_token_hash TEXT DEFAULT NULL,
      share_expires_at TEXT DEFAULT NULL,
      share_revoked_at TEXT DEFAULT NULL,
      share_created_at TEXT DEFAULT NULL,
      share_views INTEGER NOT NULL DEFAULT 0,
      share_last_viewed_at TEXT DEFAULT NULL,
      email_json TEXT DEFAULT NULL,
      pdf_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(year, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_quotations_client ON quotations(client_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations(status, date);
    CREATE INDEX IF NOT EXISTS idx_quotations_share ON quotations(share_token_hash);

    CREATE TABLE IF NOT EXISTS catalogue_items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'service',
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'nos',
      rate REAL NOT NULL DEFAULT 0,
      tax_percent REAL NOT NULL DEFAULT 18,
      hsn_sac TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quotation_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      project_description TEXT DEFAULT '',
      items_json TEXT NOT NULL,
      terms_json TEXT NOT NULL,
      payment_terms TEXT DEFAULT '',
      delivery_timeline TEXT DEFAULT '',
      pdf_template TEXT NOT NULL DEFAULT 'modern',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS terms_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      terms_json TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      quotation_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      method TEXT NOT NULL,
      reference TEXT DEFAULT '',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_payments_quotation ON payments(quotation_id);

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      quotation_id TEXT DEFAULT '',
      vendor TEXT DEFAULT '',
      attachment_url TEXT DEFAULT '',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      quotation_id TEXT DEFAULT NULL,
      client_id TEXT DEFAULT NULL,
      meta_json TEXT NOT NULL,
      at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_activity_quotation ON activity_logs(quotation_id, at);
  `);

  dbInstance = db;
  return db;
}

export function nextQuotationNumber(prefix: string, padding: number, year: number): {
  number: string;
  year: number;
  seq: number;
} {
  const db = getDb();
  const counterId = `quotation-${year}`;
  const row = db
    .prepare(
      `INSERT INTO counters (id, seq) VALUES (?, 1)
       ON CONFLICT(id) DO UPDATE SET seq = seq + 1
       RETURNING seq`,
    )
    .get(counterId) as { seq: number };
  const seq = row.seq;
  const padded = String(seq).padStart(padding, '0');
  void syncRowToMongo('counters', counterId);
  return {
    number: `${prefix}-${year}-${padded}`,
    year,
    seq,
  };
}

export function logActivity(
  type: string,
  meta: Record<string, unknown>,
  quotationId?: string | null,
  clientId?: string | null,
) {
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO activity_logs (id, type, quotation_id, client_id, meta_json, at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, type, quotationId ?? null, clientId ?? null, JSON.stringify(meta), new Date().toISOString());
  void syncRowToMongo('activity_logs', id);
}

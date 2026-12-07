import { MongoClient, type Db, type AnyBulkWriteOperation } from 'mongodb';
import { getDb } from './db';

export const MONGO_COLLECTIONS = [
  'admin_auth',
  'counters',
  'clients',
  'quotations',
  'catalogue_items',
  'quotation_templates',
  'terms_templates',
  'payments',
  'expenses',
  'settings',
  'activity_logs',
] as const;

export type MongoCollectionName = (typeof MONGO_COLLECTIONS)[number];

export interface MongoStoredDoc {
  _id: string;
  [key: string]: unknown;
}

const JSON_FIELDS_BY_COLLECTION: Record<MongoCollectionName, string[]> = {
  admin_auth: [],
  counters: [],
  clients: [],
  quotations: [
    'status_history_json',
    'client_snapshot_json',
    'items_json',
    'additional_discount_json',
    'totals_json',
    'terms_json',
    'payment_info_json',
    'email_json',
  ],
  catalogue_items: [],
  quotation_templates: ['items_json', 'terms_json'],
  terms_templates: ['terms_json'],
  payments: [],
  expenses: [],
  settings: ['data_json'],
  activity_logs: ['meta_json'],
};

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let mongoConnecting: Promise<Db | null> | null = null;

export function getMongoUri(): string {
  return process.env.MONGO_URI?.trim() || '';
}

export function isMongoConfigured(): boolean {
  const uri = getMongoUri();
  return uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://');
}

export function resolveDbNameFromUri(uri: string): string {
  try {
    const clean = uri.replace(/^mongodb(\+srv)?:\/\//, 'https://');
    const url = new URL(clean);
    const pathname = url.pathname.replace(/^\/+/, '').split('/')[0];
    return pathname || 'AV_Softwares';
  } catch {
    return 'AV_Softwares';
  }
}

export function buildMongoDocFromSqliteRow(
  collection: MongoCollectionName,
  row: Record<string, unknown>,
): MongoStoredDoc {
  const doc: MongoStoredDoc = { ...row, _id: String(row.id) };
  const jsonCols = JSON_FIELDS_BY_COLLECTION[collection] || [];
  for (const col of jsonCols) {
    const rawVal = row[col];
    if (typeof rawVal === 'string' && rawVal.length > 0) {
      try {
        doc[col.replace(/_json$/, '')] = JSON.parse(rawVal);
      } catch {}
    }
  }
  return doc;
}

export function buildSqliteRowFromMongoDoc(
  collection: MongoCollectionName,
  doc: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...doc };
  if (!out.id && out._id) {
    out.id = String(out._id);
  }
  delete out._id;

  const jsonCols = JSON_FIELDS_BY_COLLECTION[collection] || [];
  for (const col of jsonCols) {
    const cleanKey = col.replace(/_json$/, '');
    if (out[col] === undefined && out[cleanKey] !== undefined) {
      out[col] = out[cleanKey] === null ? null : JSON.stringify(out[cleanKey]);
    }
    delete out[cleanKey];
  }
  return out;
}

export async function getMongoDb(): Promise<Db | null> {
  if (!isMongoConfigured()) return null;
  if (mongoDb) return mongoDb;
  if (mongoConnecting) return mongoConnecting;

  mongoConnecting = (async () => {
    try {
      const uri = getMongoUri();
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 6000,
        connectTimeoutMS: 6000,
        maxPoolSize: 10,
      });
      await client.connect();
      const dbName = resolveDbNameFromUri(uri);
      const db = client.db(dbName);
      mongoClient = client;
      mongoDb = db;
      return db;
    } catch (err) {
      console.error('[mongo] Connection unavailable, using local SQLite:', (err as Error).message);
      return null;
    } finally {
      mongoConnecting = null;
    }
  })();

  return mongoConnecting;
}

export async function syncRowToMongo(collection: MongoCollectionName, id: string): Promise<void> {
  if (!isMongoConfigured()) return;
  try {
    const mdb = await getMongoDb();
    if (!mdb) return;
    const sqlite = getDb();
    const row = sqlite.prepare(`SELECT * FROM ${collection} WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return;
    const doc = buildMongoDocFromSqliteRow(collection, row);
    await mdb.collection<MongoStoredDoc>(collection).replaceOne(
      { _id: String(row.id) },
      doc,
      { upsert: true },
    );
  } catch (err) {
    console.error(`[mongo] Failed to sync ${collection}/${id}:`, (err as Error).message);
  }
}

export async function deleteRowFromMongo(collection: MongoCollectionName, id: string): Promise<void> {
  if (!isMongoConfigured()) return;
  try {
    const mdb = await getMongoDb();
    if (!mdb) return;
    await mdb.collection<MongoStoredDoc>(collection).deleteOne({ _id: id });
  } catch (err) {
    console.error(`[mongo] Failed to delete ${collection}/${id}:`, (err as Error).message);
  }
}

export async function syncCollectionToMongo(collection: MongoCollectionName): Promise<void> {
  if (!isMongoConfigured()) return;
  try {
    const mdb = await getMongoDb();
    if (!mdb) return;
    const sqlite = getDb();
    const rows = sqlite.prepare(`SELECT * FROM ${collection}`).all() as Array<Record<string, unknown>>;
    if (rows.length === 0) return;
    const ops: AnyBulkWriteOperation<MongoStoredDoc>[] = rows.map((row) => {
      const doc = buildMongoDocFromSqliteRow(collection, row);
      return {
        replaceOne: {
          filter: { _id: String(row.id) },
          replacement: doc,
          upsert: true,
        },
      };
    });
    await mdb.collection<MongoStoredDoc>(collection).bulkWrite(ops, { ordered: false });
  } catch (err) {
    console.error(`[mongo] Failed bulk sync for ${collection}:`, (err as Error).message);
  }
}

export async function hydrateSqliteFromMongo(): Promise<boolean> {
  const mdb = await getMongoDb();
  if (!mdb) return false;

  try {
    const [settingsCount, clientsCount, quotationsCount] = await Promise.all([
      mdb.collection('settings').countDocuments(),
      mdb.collection('clients').countDocuments(),
      mdb.collection('quotations').countDocuments(),
    ]);

    const hasRemoteData = settingsCount > 0 || clientsCount > 0 || quotationsCount > 0;
    if (!hasRemoteData) {
      return false;
    }

    const sqlite = getDb();
    sqlite.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
    try {
      for (const col of MONGO_COLLECTIONS) {
        const docs = await mdb
          .collection<MongoStoredDoc>(col)
          .find({})
          .toArray();
        if (docs.length === 0) continue;

        const tableInfo = sqlite.prepare(`PRAGMA table_info(${col})`).all() as Array<{ name: string }>;
        const validCols = tableInfo.map((c) => c.name);
        if (validCols.length === 0) continue;

        const placeholders = validCols.map(() => '?').join(', ');
        const stmt = sqlite.prepare(
          `INSERT OR REPLACE INTO ${col} (${validCols.join(', ')}) VALUES (${placeholders})`,
        );

        for (const rawDoc of docs) {
          const row = buildSqliteRowFromMongoDoc(col, rawDoc);
          const values = validCols.map((colName) => {
            const v = row[colName];
            if (v === undefined) return null;
            return v as string | number | null;
          });
          stmt.run(...values);
        }
      }
      sqlite.exec('COMMIT; PRAGMA foreign_keys = ON;');
      return true;
    } catch (err) {
      sqlite.exec('ROLLBACK; PRAGMA foreign_keys = ON;');
      throw err;
    }
  } catch (err) {
    console.error('[mongo] Failed hydrating from MongoDB:', (err as Error).message);
    return false;
  }
}

export async function pushAllCollectionsToMongo(): Promise<void> {
  if (!isMongoConfigured()) return;
  for (const col of MONGO_COLLECTIONS) {
    await syncCollectionToMongo(col);
  }
}

export async function closeMongo(): Promise<void> {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    mongoDb = null;
  }
}

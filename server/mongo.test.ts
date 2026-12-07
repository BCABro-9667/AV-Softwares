import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMongoDocFromSqliteRow,
  buildSqliteRowFromMongoDoc,
  resolveDbNameFromUri,
} from './mongo';
import {
  isAllowedCloudinaryUrl,
  toPdfFriendlyCloudinaryUrl,
} from './cloudinary';

test('resolveDbNameFromUri extracts database name safely', () => {
  assert.equal(
    resolveDbNameFromUri('mongodb+srv://user:pass@cluster0.example.mongodb.net/AV_Softwares'),
    'AV_Softwares',
  );
  assert.equal(
    resolveDbNameFromUri('mongodb+srv://user:pass@cluster0.example.mongodb.net/?retryWrites=true'),
    'AV_Softwares',
  );
});

test('MongoDB document mapping round-trips SQLite quotation rows losslessly', () => {
  const sqliteRow = {
    id: 'quo-1',
    number: 'AVQ-2026-001',
    year: 2026,
    seq: 1,
    status: 'accepted',
    status_history_json: JSON.stringify([{ status: 'accepted', at: '2026-12-01T00:00:00Z' }]),
    client_snapshot_json: JSON.stringify({ name: 'Acme Ltd', state: 'Haryana' }),
    items_json: JSON.stringify([{ id: 'i1', name: 'Web App', quantity: 1, rate: 50000 }]),
    additional_discount_json: JSON.stringify({ type: 'amount', value: 0 }),
    totals_json: JSON.stringify({ grandTotal: 59000 }),
    terms_json: JSON.stringify(['Valid for 15 days']),
    payment_info_json: JSON.stringify({ upi: 'test@okhdfcbank' }),
    email_json: null,
  };

  const mongoDoc = buildMongoDocFromSqliteRow('quotations', sqliteRow);
  assert.equal(mongoDoc._id, 'quo-1');
  assert.deepEqual(mongoDoc.totals, { grandTotal: 59000 });
  assert.deepEqual(mongoDoc.items, [{ id: 'i1', name: 'Web App', quantity: 1, rate: 50000 }]);

  // Simulate reconstructing SQLite row when only clean objects are present
  const cleanedDoc = { ...mongoDoc };
  delete cleanedDoc.totals_json;
  delete cleanedDoc.items_json;
  const restored = buildSqliteRowFromMongoDoc('quotations', cleanedDoc);
  assert.equal(restored.id, 'quo-1');
  assert.equal(restored.totals_json, JSON.stringify({ grandTotal: 59000 }));
  assert.equal(restored.items_json, JSON.stringify([{ id: 'i1', name: 'Web App', quantity: 1, rate: 50000 }]));
});

test('Cloudinary URL allowlist blocks SSRF and converts webp delivery for PDFs', () => {
  assert.equal(
    isAllowedCloudinaryUrl('https://res.cloudinary.com/demo-cloud/image/upload/v1/logo.png'),
    true,
  );
  assert.equal(isAllowedCloudinaryUrl('http://127.0.0.1:8080/secret'), false);
  assert.equal(isAllowedCloudinaryUrl('https://evil.example.com/logo.png'), false);

  assert.equal(
    toPdfFriendlyCloudinaryUrl('https://res.cloudinary.com/demo-cloud/image/upload/v1/logo.webp'),
    'https://res.cloudinary.com/demo-cloud/image/upload/f_png,q_auto/v1/logo.webp',
  );
});

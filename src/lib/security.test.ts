import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsv, sanitizeCsvCell } from './csv';
import { generateShareToken, hashShareToken, timingSafeStringMatch } from '../../server/auth';
import { getDb, nextQuotationNumber } from '../../server/db';

test('CSV formula injection protection prefixes dangerous leading characters', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
  assert.equal(sanitizeCsvCell('+cmd|calc'), '"\'+cmd|calc"');
  assert.equal(sanitizeCsvCell('-1+1'), '"\'-1+1"');
  assert.equal(sanitizeCsvCell('@SUM(1,2)'), '"\'@SUM(1,2)"');
  assert.equal(sanitizeCsvCell('Normal "Text"'), '"Normal ""Text"""');

  const csv = buildCsv(['Col1', 'Col2'], [['=EVIL()', 'Safe']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=EVIL()"'));
});

test('share token generation hashes deterministically and matches timing-safely', () => {
  const { token, tokenHash } = generateShareToken();
  assert.ok(token.length >= 32);
  assert.equal(hashShareToken(token), tokenHash);
  assert.notEqual(hashShareToken(token + 'x'), tokenHash);
  assert.equal(timingSafeStringMatch('avdhesh', 'avdhesh'), true);
  assert.equal(timingSafeStringMatch('avdhesh', 'avdhesh2'), false);
});

test('atomic quotation numbering generates 50 unique sequential numbers concurrently', async () => {
  const db = getDb();
  const testYear = 2099;
  const results = await Promise.all(
    Array.from({ length: 50 }, () =>
      Promise.resolve().then(() => nextQuotationNumber('TEST', 3, testYear)),
    ),
  );
  const numbers = new Set(results.map((r) => r.number));
  assert.equal(numbers.size, 50);
  const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
  for (let i = 1; i < seqs.length; i++) {
    assert.equal(seqs[i], seqs[i - 1] + 1);
  }
  db.prepare('DELETE FROM counters WHERE id = ?').run(`quotation-${testYear}`);
});

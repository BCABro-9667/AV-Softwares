import test from 'node:test';
import assert from 'node:assert/strict';
import { addUnitOption, DEFAULT_UNITS, removeUnitOption, renameUnitOption } from './units';

test('unit helpers support adding, capitalizing/renaming, and removing units cleanly', () => {
  const base = [...DEFAULT_UNITS];
  const withYear = addUnitOption(base, 'Year');
  assert.ok(withYear.includes('Year'));
  assert.equal(addUnitOption(withYear, 'Year').length, withYear.length);

  const capitalized = renameUnitOption(withYear, 'months', 'Months');
  assert.ok(capitalized.includes('Months'));
  assert.ok(!capitalized.includes('months'));

  const removed = removeUnitOption(capitalized, 'pcs');
  assert.ok(!removed.includes('pcs'));
  // Never deletes down to an empty list
  assert.deepEqual(removeUnitOption(['Only'], 'Only'), ['Only']);
});

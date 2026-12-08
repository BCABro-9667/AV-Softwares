import test from 'node:test';
import assert from 'node:assert/strict';
import { amountInWordsINR } from './number-to-words';

test('converts Indian currency numbers to words across edge cases', () => {
  assert.equal(amountInWordsINR(0), 'Zero Only');
  assert.equal(amountInWordsINR(1), 'One Only');
  assert.equal(amountInWordsINR(99), 'Ninety-Nine Only');
  assert.equal(amountInWordsINR(100), 'One Hundred Only');
  assert.equal(amountInWordsINR(1000), 'One Thousand Only');
  assert.equal(
    amountInWordsINR(99999),
    'Ninety-Nine Thousand Nine Hundred Ninety-Nine Only',
  );
  assert.equal(amountInWordsINR(100000), 'One Lakh Only');
  assert.equal(
    amountInWordsINR(1234567.5),
    'Twelve Lakh Thirty-Four Thousand Five Hundred Sixty-Seven and Fifty Paise Only',
  );
  assert.equal(amountInWordsINR(10000000), 'One Crore Only');
  assert.equal(amountInWordsINR(0.01), 'Zero and One Paisa Only');
  assert.equal(amountInWordsINR(0.5), 'Zero and Fifty Paise Only');
});

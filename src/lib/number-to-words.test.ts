import test from 'node:test';
import assert from 'node:assert/strict';
import { amountInWordsINR } from './number-to-words';

test('converts Indian currency numbers to words across edge cases', () => {
  assert.equal(amountInWordsINR(0), 'Indian Rupees Zero Only');
  assert.equal(amountInWordsINR(1), 'Indian Rupees One Only');
  assert.equal(amountInWordsINR(99), 'Indian Rupees Ninety-Nine Only');
  assert.equal(amountInWordsINR(100), 'Indian Rupees One Hundred Only');
  assert.equal(amountInWordsINR(1000), 'Indian Rupees One Thousand Only');
  assert.equal(
    amountInWordsINR(99999),
    'Indian Rupees Ninety-Nine Thousand Nine Hundred Ninety-Nine Only',
  );
  assert.equal(amountInWordsINR(100000), 'Indian Rupees One Lakh Only');
  assert.equal(
    amountInWordsINR(1234567.5),
    'Indian Rupees Twelve Lakh Thirty-Four Thousand Five Hundred Sixty-Seven and Fifty Paise Only',
  );
  assert.equal(amountInWordsINR(10000000), 'Indian Rupees One Crore Only');
  assert.equal(amountInWordsINR(0.01), 'Indian Rupees Zero and One Paisa Only');
  assert.equal(amountInWordsINR(0.5), 'Indian Rupees Zero and Fifty Paise Only');
});

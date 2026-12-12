import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SELECTORS,
  isAddress,
  encodeAddress,
  encodeUint,
  decodeUint,
  decodeAddress,
  decodeString,
  decodeReserves,
  parseUnits,
  formatUnits,
} from '../src/abi.js';

test('selector anchors match well-known values', () => {
  assert.equal(SELECTORS.balanceOf, '0x70a08231');
  assert.equal(SELECTORS.owner, '0x8da5cb5b');
  assert.equal(SELECTORS.name, '0x06fdde03');
  assert.equal(SELECTORS.getPair, '0xe6a43905');
});

test('isAddress accepts checksummed and rejects junk', () => {
  assert.ok(isAddress('0x55d398326f99059fF775485246999027B3197955'));
  assert.ok(!isAddress('0x123'));
  assert.ok(!isAddress('hello'));
  assert.ok(!isAddress(''));
});

test('encodeAddress pads to a 32-byte word', () => {
  const word = encodeAddress('0x000000000000000000000000000000000000dEaD');
  assert.equal(word.length, 64);
  assert.ok(word.endsWith('dead'));
});

test('encodeUint / decodeUint round-trip', () => {
  const hex = '0x' + encodeUint(123456789n);
  assert.equal(decodeUint(hex), 123456789n);
  assert.equal(decodeUint(hex, 1), null);
});

test('decodeAddress returns null for zero word', () => {
  assert.equal(decodeAddress('0x' + '0'.repeat(64)), null);
  const word = '0'.repeat(24) + '55d398326f99059ff775485246999027b3197955';
  assert.equal(
    decodeAddress('0x' + word),
    '0x55d398326f99059ff775485246999027b3197955'
  );
});

test('decodeString reads ABI dynamic string', () => {
  // offset=32, length=4, "CAKE"
  const hex =
    '0x' +
    encodeUint(32) +
    encodeUint(4) +
    Buffer.from('CAKE').toString('hex').padEnd(64, '0');
  assert.equal(decodeString(hex), 'CAKE');
});

test('decodeString reads bytes32 string (old tokens)', () => {
  const hex = '0x' + Buffer.from('MKR').toString('hex').padEnd(64, '0');
  assert.equal(decodeString(hex), 'MKR');
  assert.equal(decodeString('0x'), null);
});

test('decodeReserves reads both reserves', () => {
  const hex = '0x' + encodeUint(1000n) + encodeUint(2000n) + encodeUint(42n);
  assert.deepEqual(decodeReserves(hex), { reserve0: 1000n, reserve1: 2000n });
});

test('parseUnits is exact', () => {
  assert.equal(parseUnits('0.05'), 50000000000000000n);
  assert.equal(parseUnits('1'), 1000000000000000000n);
  assert.equal(parseUnits('0.000001', 6), 1n);
  assert.throws(() => parseUnits('1.2.3'));
  assert.throws(() => parseUnits('abc'));
});

test('formatUnits trims trailing zeros', () => {
  assert.equal(formatUnits(1500000000000000000n), '1.5');
  assert.equal(formatUnits(1000000n, 6), '1');
  assert.equal(formatUnits(123456789n, 6, 2), '123.45');
});

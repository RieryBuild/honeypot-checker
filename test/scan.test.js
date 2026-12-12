import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanBytecode, isRenounced, POWER_GROUPS } from '../src/scan.js';

// Fake runtime bytecode: PUSH4 <selector> EQ ... for the selectors we embed.
function fakeCode(...selectors) {
  return (
    '0x6080604052' +
    selectors.map((s) => '63' + s.replace(/^0x/, '') + '14').join('') +
    '00'
  );
}

test('scan finds mint and blacklist powers', () => {
  const found = scanBytecode(fakeCode('0x40c10f19', '0xf9f92be4'));
  const ids = found.map((f) => f.id);
  assert.ok(ids.includes('mint'));
  assert.ok(ids.includes('blacklist'));
  const mint = found.find((f) => f.id === 'mint');
  assert.deepEqual(mint.signatures, ['mint(address,uint256)']);
  assert.equal(mint.severity, 'high');
});

test('scan finds fee setters and trading switch', () => {
  const found = scanBytecode(fakeCode('0x8cd09d50', '0x8a8c523c', '0xec28438a'));
  const ids = found.map((f) => f.id);
  assert.ok(ids.includes('fee-setters'));
  assert.ok(ids.includes('trading-switch'));
  assert.ok(ids.includes('tx-limits'));
});

test('clean bytecode finds nothing', () => {
  assert.deepEqual(scanBytecode('0x6080604052348015600f57600080fd5b50'), []);
  assert.deepEqual(scanBytecode('0x'), []);
  assert.deepEqual(scanBytecode(null), []);
});

test('every power group has at least one signature', () => {
  for (const g of POWER_GROUPS) {
    assert.ok(Object.keys(g.signatures).length >= 1, g.id);
    for (const sel of Object.values(g.signatures)) {
      assert.match(sel, /^0x[0-9a-f]{8}$/);
    }
  }
});

test('isRenounced recognizes zero and dead owners only', () => {
  assert.ok(isRenounced('0x0000000000000000000000000000000000000000'));
  assert.ok(isRenounced('0x000000000000000000000000000000000000dEaD'));
  assert.ok(!isRenounced('0x55d398326f99059ff775485246999027b3197955'));
  assert.ok(!isRenounced(null));
});

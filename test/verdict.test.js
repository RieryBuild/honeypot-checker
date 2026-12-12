import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, taxBps, bpsToPercent, EXIT_CODES } from '../src/verdict.js';

const base = {
  isContract: true,
  hasPair: true,
  liquidityNative: 100,
  lowLiquidityNative: 2,
  powers: [],
  hasOwner: true,
  ownerRenounced: true,
};

test('taxBps measures the shortfall', () => {
  assert.equal(taxBps(1000n, 1000n), 0);
  assert.equal(taxBps(1000n, 900n), 1000); // 10%
  assert.equal(taxBps(1000n, 0n), 10000); // 100%
  assert.equal(taxBps(0n, 0n), null);
  assert.equal(taxBps(1000n, 1100n), 0); // got more than expected
  assert.equal(bpsToPercent(1050), 10.5);
});

test('clean token with working simulation is SAFE', () => {
  const v = evaluate({
    ...base,
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 25 },
  });
  assert.equal(v.level, 'SAFE');
  assert.ok(v.score >= 85);
});

test('sell revert in simulation is HONEYPOT', () => {
  const v = evaluate({ ...base, sim: { ok: true, stage: 2 } });
  assert.equal(v.level, 'HONEYPOT');
  assert.equal(v.score, 0);
});

test('approve revert and zero-bought are HONEYPOT', () => {
  assert.equal(evaluate({ ...base, sim: { ok: true, stage: 4 } }).level, 'HONEYPOT');
  assert.equal(evaluate({ ...base, sim: { ok: true, stage: 3 } }).level, 'HONEYPOT');
});

test('sell tax 95% is effectively a honeypot', () => {
  const v = evaluate({
    ...base,
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 9500 },
  });
  assert.equal(v.level, 'HONEYPOT');
});

test('high sell tax is DANGER, moderate tax is CAUTION', () => {
  const danger = evaluate({
    ...base,
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 4000 },
  });
  assert.equal(danger.level, 'DANGER');
  const caution = evaluate({
    ...base,
    sim: { ok: true, stage: 0, buyTaxBps: 500, sellTaxBps: 1000 },
  });
  assert.equal(caution.level, 'CAUTION');
});

test('buy revert is heavily penalized but not labeled honeypot', () => {
  const v = evaluate({ ...base, sim: { ok: true, stage: 1 } });
  assert.notEqual(v.level, 'HONEYPOT');
  assert.ok(v.score <= 40);
});

test('active owner with mint+blacklist+pause powers drops the score', () => {
  const v = evaluate({
    ...base,
    ownerRenounced: false,
    powers: [
      { id: 'mint', severity: 'high' },
      { id: 'blacklist', severity: 'high' },
      { id: 'pause', severity: 'high' },
    ],
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 0 },
  });
  assert.equal(v.level, 'CAUTION');
  assert.ok(v.reasons.some((r) => r.includes('owner powers')));
});

test('renounced owner neutralizes static powers', () => {
  const v = evaluate({
    ...base,
    ownerRenounced: true,
    powers: [{ id: 'mint', severity: 'high' }],
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 0 },
  });
  assert.equal(v.level, 'SAFE');
});

test('thin liquidity is penalized', () => {
  const v = evaluate({
    ...base,
    liquidityNative: 0.5,
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 0 },
  });
  assert.ok(v.reasons.some((r) => r.includes('thin liquidity')));
  assert.ok(v.score < 100);
});

test('drained pool is DANGER even when simulation round-trips', () => {
  const v = evaluate({
    ...base,
    liquidityNative: 0.000082,
    sim: { ok: true, stage: 0, buyTaxBps: 0, sellTaxBps: 0 },
  });
  assert.equal(v.level, 'DANGER');
  assert.ok(v.reasons.some((r) => r.includes('effectively zero')));
});

test('no simulation means never SAFE', () => {
  const v = evaluate({ ...base, sim: { ok: false, unavailable: true } });
  assert.equal(v.level, 'CAUTION');
});

test('not a contract and no pair are UNKNOWN', () => {
  assert.equal(evaluate({ isContract: false }).level, 'UNKNOWN');
  assert.equal(
    evaluate({ ...base, hasPair: false, sim: null }).level,
    'UNKNOWN'
  );
});

test('exit codes cover every level', () => {
  assert.deepEqual(EXIT_CODES, {
    SAFE: 0,
    CAUTION: 1,
    DANGER: 2,
    HONEYPOT: 3,
    UNKNOWN: 4,
  });
});

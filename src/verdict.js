// Tax math and verdict logic. Pure functions, unit-tested with fixtures.
//
// Levels: SAFE / CAUTION / DANGER / HONEYPOT / UNKNOWN.
// The simulation result dominates: a sell that reverts in simulation is a
// honeypot no matter how clean the static scan looks. Static owner powers
// only move the verdict when an owner actually exists to use them.

// Basis points of tax: 10000 = 100%. Returns null when expected is zero.
export function taxBps(expected, actual) {
  const e = BigInt(expected);
  const a = BigInt(actual);
  if (e === 0n) return null;
  if (a >= e) return 0;
  return Number(((e - a) * 10000n) / e);
}

export function bpsToPercent(bps) {
  if (bps === null || bps === undefined) return null;
  return Math.round(bps) / 100;
}

const HIGH_POWERS = ['mint', 'blacklist', 'pause', 'fee-setters', 'trading-switch'];

// input: {
//   isContract, hasPair, liquidityNative (number|null), lowLiquidityNative,
//   sim: null | { ok, unavailable, stage, buyTaxBps, sellTaxBps },
//   powers: [{id, severity}], hasOwner, ownerRenounced
// }
export function evaluate(input) {
  const reasons = [];
  let score = 100;

  if (!input.isContract) {
    return {
      level: 'UNKNOWN',
      score: 0,
      reasons: ['no contract code at this address on this chain'],
    };
  }

  if (!input.hasPair) {
    return {
      level: 'UNKNOWN',
      score: 0,
      reasons: [
        'no V2 liquidity pair against the wrapped native token, simulation not possible (token may trade on V3 or another DEX)',
      ],
    };
  }

  const sim = input.sim;
  if (sim && sim.ok) {
    if (sim.stage === 2) {
      reasons.push('SIMULATED sell reverted: you can buy but cannot sell (classic honeypot)');
      return { level: 'HONEYPOT', score: 0, reasons };
    }
    if (sim.stage === 4) {
      reasons.push('SIMULATED approve reverted: router cannot be approved, selling is blocked');
      return { level: 'HONEYPOT', score: 0, reasons };
    }
    if (sim.stage === 3) {
      reasons.push('SIMULATED buy returned zero tokens (100% buy tax or blocked transfer)');
      return { level: 'HONEYPOT', score: 0, reasons };
    }
    if (sim.stage === 1) {
      reasons.push('SIMULATED buy reverted (trading disabled, anti-bot, or max-tx below the simulated amount)');
      score -= 60;
    }
    if (sim.stage === 5) {
      reasons.push('SIMULATED swap path reverted in getAmountsOut (no usable liquidity)');
      score -= 60;
    }
    if (sim.stage === 0) {
      const buy = sim.buyTaxBps ?? 0;
      const sell = sim.sellTaxBps ?? 0;
      if (sell >= 9000) {
        reasons.push(`SIMULATED sell tax ${bpsToPercent(sell)}%: effectively unsellable`);
        return { level: 'HONEYPOT', score: 0, reasons };
      }
      if (sell >= 3000) { reasons.push(`SIMULATED sell tax is high: ${bpsToPercent(sell)}%`); score -= 50; }
      else if (sell >= 1000) { reasons.push(`SIMULATED sell tax: ${bpsToPercent(sell)}%`); score -= 30; }
      else if (sell >= 500) { reasons.push(`SIMULATED sell tax: ${bpsToPercent(sell)}%`); score -= 15; }
      else if (sell > 50) { reasons.push(`SIMULATED sell tax: ${bpsToPercent(sell)}%`); score -= 5; }
      else reasons.push(`SIMULATED sell worked, sell tax ${bpsToPercent(sell)}%`);

      if (buy >= 3000) { reasons.push(`SIMULATED buy tax is high: ${bpsToPercent(buy)}%`); score -= 40; }
      else if (buy >= 1000) { reasons.push(`SIMULATED buy tax: ${bpsToPercent(buy)}%`); score -= 25; }
      else if (buy >= 500) { reasons.push(`SIMULATED buy tax: ${bpsToPercent(buy)}%`); score -= 10; }
      else if (buy > 50) { reasons.push(`SIMULATED buy tax: ${bpsToPercent(buy)}%`); score -= 5; }
      else reasons.push(`SIMULATED buy worked, buy tax ${bpsToPercent(buy)}%`);
    }
  } else {
    reasons.push('simulation unavailable on this RPC, verdict is static-only');
    score -= 25;
  }

  if (
    input.liquidityNative !== null &&
    input.liquidityNative !== undefined &&
    input.liquidityNative < input.lowLiquidityNative / 20
  ) {
    // Drained pool: the round-trip simulation is meaningless at this depth
    // (buying into an empty pool always "works"), so never call it safe.
    reasons.push(
      `liquidity effectively zero: pair holds ${input.liquidityNative} native (pool drained or never funded)`
    );
    score -= 55;
  } else if (
    input.liquidityNative !== null &&
    input.liquidityNative !== undefined &&
    input.liquidityNative < input.lowLiquidityNative
  ) {
    reasons.push(
      `thin liquidity: pair holds ${input.liquidityNative} native (below ${input.lowLiquidityNative})`
    );
    score -= 15;
  }

  const powerIds = new Set((input.powers || []).map((p) => p.id));
  if (input.hasOwner && !input.ownerRenounced) {
    const high = HIGH_POWERS.filter((id) => powerIds.has(id));
    if (high.length > 0) {
      reasons.push(`owner is active and bytecode contains owner powers: ${high.join(', ')}`);
      score -= Math.min(40, high.length * 12);
    } else {
      reasons.push('owner is active, no high-risk owner powers found in bytecode');
      score -= 5;
    }
  } else if (input.hasOwner && input.ownerRenounced) {
    reasons.push('ownership renounced (owner is zero/dead address)');
  } else {
    reasons.push('no owner() function found');
  }

  score = Math.max(0, Math.min(100, score));
  let level;
  if (score >= 85) level = 'SAFE';
  else if (score >= 55) level = 'CAUTION';
  else level = 'DANGER';

  // Without a simulation we never claim SAFE.
  if ((!sim || !sim.ok) && level === 'SAFE') level = 'CAUTION';

  return { level, score, reasons };
}

export const EXIT_CODES = {
  SAFE: 0,
  CAUTION: 1,
  DANGER: 2,
  HONEYPOT: 3,
  UNKNOWN: 4,
};

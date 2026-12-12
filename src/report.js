// Human-readable report. SIMULATED results (real buy/sell executed inside
// an eth_call) are always labeled separately from STATIC signals (bytecode
// selector scan), so the reader knows what was proven vs inferred.

const STAGE_TEXT = {
  0: 'buy and sell both worked',
  1: 'buy reverted',
  2: 'sell reverted (classic honeypot)',
  3: 'buy returned zero tokens',
  4: 'approve reverted, selling blocked',
  5: 'no usable liquidity path',
};

export function formatReport(r) {
  const lines = [];
  const title = r.symbol
    ? `${r.symbol}${r.name ? ` (${r.name})` : ''}`
    : 'Unknown token';
  lines.push(`Honeypot check: ${title}`);
  lines.push(`Token:  ${r.token}`);
  lines.push(`Chain:  ${r.chainName} (${r.chain})`);
  if (r.decimals !== null && r.decimals !== undefined) {
    lines.push(
      `Supply: ${r.totalSupplyFormatted ?? r.totalSupply} (decimals ${r.decimals})`
    );
  }
  if (r.hasOwner) {
    lines.push(
      `Owner:  ${r.owner ?? 'zero address'}${r.ownerRenounced ? ' (renounced)' : ''}`
    );
  } else if (r.isContract) {
    lines.push('Owner:  no owner() function');
  }
  lines.push('');

  if (r.hasPair && r.liquidity) {
    lines.push(
      `Liquidity (V2 pair ${r.pair}): ${r.liquidity.nativeReserveFormatted} ${r.liquidity.nativeSymbol}` +
        (r.liquidity.tokenReserveFormatted
          ? ` / ${r.liquidity.tokenReserveFormatted} ${r.symbol ?? 'tokens'}`
          : '')
    );
    lines.push('');
  } else if (r.isContract) {
    lines.push('Liquidity: no V2 pair against the wrapped native token.');
    lines.push('');
  }

  lines.push('SIMULATED (real buy + sell inside eth_call, no transaction sent):');
  const sim = r.simulation;
  if (!sim) {
    lines.push('  not run (no V2 pair to simulate against)');
  } else if (!sim.ok) {
    lines.push(`  unavailable: ${sim.reason}`);
    lines.push('  verdict below is static-only, treat with extra caution');
  } else {
    lines.push(
      `  simulated buy of ${sim.amountNative} ${sim.nativeSymbol}: ${STAGE_TEXT[sim.stage]}`
    );
    if (sim.buyTaxPercent !== null && sim.stage !== 1 && sim.stage !== 5) {
      lines.push(`  buy tax:  ${sim.buyTaxPercent}%`);
    }
    if (sim.stage === 0) {
      lines.push(`  sell tax: ${sim.sellTaxPercent}%`);
      lines.push(
        `  round trip returned ${sim.ethBackFormatted} ${sim.nativeSymbol} of ${sim.amountNative} ${sim.nativeSymbol} (before price impact of a real trade)`
      );
    }
  }
  lines.push('');

  lines.push('STATIC (bytecode selector scan, signals not proof):');
  if (!r.powers || r.powers.length === 0) {
    lines.push('  no known owner-power functions found');
  } else {
    for (const p of r.powers) {
      lines.push(`  [${p.severity}] can ${p.label}: ${p.signatures.join(', ')}`);
    }
  }
  lines.push('');

  lines.push(`Verdict: ${r.verdict.level} (score ${r.verdict.score}/100)`);
  for (const reason of r.verdict.reasons) {
    lines.push(`  - ${reason}`);
  }
  lines.push('');
  lines.push(
    'Note: simulation uses a contract buyer inside eth_call. Tokens that block contract buyers or only allow whitelisted wallets can behave differently for a real wallet. Always re-check before a large buy.'
  );
  return lines.join('\n');
}

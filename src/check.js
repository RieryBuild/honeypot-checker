// Orchestration: metadata, owner, pair/liquidity, static scan, simulation,
// verdict. Returns a plain JSON-serializable result (BigInts as strings).

import { ethCallSoft, getCode } from './rpc.js';
import {
  SELECTORS,
  callData,
  encodeAddress,
  decodeUint,
  decodeAddress,
  decodeString,
  decodeReserves,
  formatUnits,
  parseUnits,
  normalizeAddress,
} from './abi.js';
import { scanBytecode, isRenounced } from './scan.js';
import { runSimulation } from './simulator.js';
import { evaluate, taxBps, bpsToPercent } from './verdict.js';

export async function checkToken({
  rpcUrl,
  chain,
  chainKey,
  token,
  amountNative,
  fetchImpl = fetch,
}) {
  const address = normalizeAddress(token);
  const result = {
    token: address,
    chain: chainKey,
    chainName: chain.name,
    rpc: rpcUrl,
    checkedAt: new Date().toISOString(),
  };

  // Public RPCs rate-limit under burst (BSC dataseed returned HTTP 403
  // during live testing). Probe candidates with eth_getCode and stick with
  // the first endpoint that answers for the rest of the check.
  const candidates = [...new Set([rpcUrl, ...(chain.rpcFallbacks || [])])];
  let code = null;
  let lastError = null;
  for (const candidate of candidates) {
    try {
      code = await getCode(candidate, address, fetchImpl);
      result.rpc = candidate;
      result.rpcFallbackUsed = candidate !== rpcUrl;
      break;
    } catch (e) {
      lastError = e;
    }
  }
  if (code === null) throw lastError;
  rpcUrl = result.rpc;
  result.isContract = Boolean(code && code !== '0x');
  result.bytecodeBytes = result.isContract ? (code.length - 2) / 2 : 0;
  if (!result.isContract) {
    result.verdict = evaluate({ isContract: false });
    return result;
  }

  // ERC20 metadata (soft: any of these may be missing on weird tokens)
  const [nameRaw, symbolRaw, decimalsRaw, supplyRaw, ownerRaw] =
    await Promise.all([
      ethCallSoft(rpcUrl, address, SELECTORS.name, fetchImpl),
      ethCallSoft(rpcUrl, address, SELECTORS.symbol, fetchImpl),
      ethCallSoft(rpcUrl, address, SELECTORS.decimals, fetchImpl),
      ethCallSoft(rpcUrl, address, SELECTORS.totalSupply, fetchImpl),
      ethCallSoft(rpcUrl, address, SELECTORS.owner, fetchImpl),
    ]);
  result.name = decodeString(nameRaw);
  result.symbol = decodeString(symbolRaw);
  result.decimals =
    decimalsRaw !== null ? Number(decodeUint(decimalsRaw)) : null;
  result.totalSupply =
    supplyRaw !== null ? decodeUint(supplyRaw).toString() : null;
  if (result.totalSupply !== null && result.decimals !== null) {
    result.totalSupplyFormatted = formatUnits(
      BigInt(result.totalSupply),
      result.decimals,
      2
    );
  }
  // decodeAddress returns null for the zero word; a renounced owner IS the
  // zero address, so restore it explicitly instead of losing the signal.
  result.owner =
    ownerRaw !== null
      ? (decodeAddress(ownerRaw) ??
        '0x0000000000000000000000000000000000000000')
      : null;
  result.hasOwner = ownerRaw !== null;
  result.ownerRenounced = isRenounced(result.owner);

  // Static owner-power scan
  result.powers = scanBytecode(code);

  // V2 pair + liquidity
  const pairRaw = await ethCallSoft(
    rpcUrl,
    chain.factory,
    callData(
      SELECTORS.getPair,
      encodeAddress(address),
      encodeAddress(chain.wrapped)
    ),
    fetchImpl
  );
  result.pair = pairRaw !== null ? decodeAddress(pairRaw) : null;
  result.hasPair = Boolean(result.pair);

  let liquidityNative = null;
  if (result.hasPair) {
    const [token0Raw, reservesRaw] = await Promise.all([
      ethCallSoft(rpcUrl, result.pair, SELECTORS.token0, fetchImpl),
      ethCallSoft(rpcUrl, result.pair, SELECTORS.getReserves, fetchImpl),
    ]);
    const token0 = token0Raw !== null ? decodeAddress(token0Raw) : null;
    if (reservesRaw !== null && token0) {
      const { reserve0, reserve1 } = decodeReserves(reservesRaw);
      const tokenIsToken0 = token0 === address;
      const nativeReserve = tokenIsToken0 ? reserve1 : reserve0;
      const tokenReserve = tokenIsToken0 ? reserve0 : reserve1;
      liquidityNative = Number(formatUnits(nativeReserve, 18, 6));
      result.liquidity = {
        nativeReserve: nativeReserve.toString(),
        nativeReserveFormatted: formatUnits(nativeReserve, 18, 6),
        nativeSymbol: chain.nativeSymbol,
        tokenReserve: tokenReserve.toString(),
        tokenReserveFormatted:
          result.decimals !== null
            ? formatUnits(tokenReserve, result.decimals, 2)
            : null,
      };
    }
  }

  // Buy/sell simulation (only meaningful with a pair)
  let sim = null;
  if (result.hasPair) {
    const amountWei = parseUnits(amountNative ?? chain.simAmount, 18);
    const raw = await runSimulation(rpcUrl, chain, address, amountWei, fetchImpl);
    if (raw.ok) {
      const buyTaxBps = taxBps(raw.expectedBought, raw.bought);
      const sellTaxBps =
        raw.stage === 0 ? taxBps(raw.expectedEthBack, raw.ethBack) : null;
      sim = {
        ok: true,
        stage: raw.stage,
        amountNative: amountNative ?? chain.simAmount,
        nativeSymbol: chain.nativeSymbol,
        expectedBought: raw.expectedBought.toString(),
        bought: raw.bought.toString(),
        expectedEthBack: raw.expectedEthBack.toString(),
        ethBack: raw.ethBack.toString(),
        ethBackFormatted: formatUnits(raw.ethBack, 18, 6),
        buyTaxBps,
        buyTaxPercent: bpsToPercent(buyTaxBps),
        sellTaxBps,
        sellTaxPercent: bpsToPercent(sellTaxBps),
      };
    } else {
      sim = { ok: false, unavailable: true, reason: raw.reason };
    }
  }
  result.simulation = sim;

  result.verdict = evaluate({
    isContract: true,
    hasPair: result.hasPair,
    liquidityNative,
    lowLiquidityNative: chain.lowLiquidityNative,
    sim,
    powers: result.powers,
    hasOwner: result.hasOwner,
    ownerRenounced: result.ownerRenounced,
  });

  return result;
}

# honeypot-checker

**Honeypot checker CLI: check if a token is a honeypot before you buy.**
Given a token address on BSC, Ethereum, or Base, this tool simulates a real
buy and a real sell through the V2 router, measures the actual **buy tax**
and **sell tax**, and answers the only question that matters: **can I sell
this token?** It also scans the contract bytecode for owner powers (mint,
blacklist, pause, tax setters, trading switch) and prints a clear verdict:
`SAFE`, `CAUTION`, `DANGER`, or `HONEYPOT`. Zero dependencies, read-only,
no wallet needed, no transaction ever sent.

## Run it in one minute

Requires Node 18+. No install step, no dependencies.

```bash
git clone https://github.com/RieryBuild/honeypot-checker
cd honeypot-checker

# BSC is the default chain
node src/cli.js 0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82

# Ethereum and Base
node src/cli.js 0x6982508145454Ce325dDbE47a25d4ec3d2311933 --chain eth
node src/cli.js 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 --chain base

# Machine-readable output, custom RPC, custom simulated amount
node src/cli.js <tokenAddress> --chain bsc --json
node src/cli.js <tokenAddress> --rpc https://your-rpc.example --amount 0.1
```

Exit codes for scripting: `0` SAFE, `1` CAUTION, `2` DANGER, `3` HONEYPOT,
`4` UNKNOWN, `64` usage/error.

## Real examples (live runs, 2026-12-12)

Full JSON for each run is in [`examples/`](examples/).

### CAKE on BSC: SAFE, 0% tax

```text
Honeypot check: Cake (PancakeSwap Token)
Chain:  BNB Smart Chain (bsc)
Liquidity (V2 pair): 15073.256626 BNB / 4983381.67 Cake

SIMULATED (real buy + sell inside eth_call, no transaction sent):
  simulated buy of 0.05 BNB: buy and sell both worked
  buy tax:  0%
  sell tax: 0%
  round trip returned 0.04975 BNB of 0.05 BNB

STATIC (bytecode selector scan, signals not proof):
  [high] can mint new supply: mint(address,uint256), mint(uint256)

Verdict: SAFE (score 88/100)
```

### SAFERMOON on BSC: CAUTION, 9.99% buy tax and 9.99% sell tax

The project advertises 10% / 10% tax. The simulation measured 9.99% / 9.99%:

```text
SIMULATED (real buy + sell inside eth_call, no transaction sent):
  simulated buy of 0.05 BNB: buy and sell both worked
  buy tax:  9.99%
  sell tax: 9.99%
  round trip returned 0.040299 BNB of 0.05 BNB

Verdict: CAUTION (score 70/100)
```

### SAFEMOON on BSC: HONEYPOT, sell reverted, 99.99% buy tax

```text
SIMULATED (real buy + sell inside eth_call, no transaction sent):
  simulated buy of 0.05 BNB: sell reverted (classic honeypot)
  buy tax:  99.99%

Verdict: HONEYPOT (score 0/100)
  - SIMULATED sell reverted: you can buy but cannot sell (classic honeypot)
```

Also verified live the same day: PEPE on Ethereum (SAFE 100/100, ownership
renounced, 0% tax) and USDC on Base (SAFE 95/100, 0% tax).

## How the simulation works

Most honeypot checkers guess from contract source or holder lists. This one
executes the trade:

1. A tiny simulator contract ([`contracts/HoneypotSimulator.sol`](contracts/HoneypotSimulator.sol),
   compiled bytecode embedded in [`src/simulator.js`](src/simulator.js)) is
   injected as code at a throwaway address using `eth_call` **state
   overrides**. Nothing is deployed.
2. A fake buyer address gets a balance that exists only inside that call.
3. The simulator buys through the chain's V2 router
   (PancakeSwap on BSC, Uniswap V2 on Ethereum and Base), measures how many
   tokens actually arrived versus the router quote (that difference is the
   buy tax), approves the router, sells everything back, and measures what
   returned (the sell tax). Each leg is wrapped in try/catch, so a reverting
   sell is reported as data, not as a crashed check.
4. Separately, the token bytecode is scanned for owner-power function
   selectors. The report labels these **STATIC** signals and keeps them apart
   from the **SIMULATED** result, because selector presence is a hint, not
   proof.

If your RPC does not support state overrides, the tool says so in the output
and the verdict degrades to static-only (never SAFE). Public RPCs rate-limit
under burst, so the checker automatically falls back to alternate endpoints
per chain.

## Supported chains

| Chain | Router | Default RPC | Simulated buy |
|---|---|---|---|
| `bsc` (default) | PancakeSwap V2 | bsc-dataseed.binance.org | 0.05 BNB |
| `eth` | Uniswap V2 | ethereum-rpc.publicnode.com | 0.01 ETH |
| `base` | Uniswap V2 | mainnet.base.org | 0.01 ETH |

Router, factory, and wrapped-native addresses were verified on-chain by
calling `router.factory()` and `router.WETH()` on each chain.

## Limitations, honestly

- **V2 pairs only.** Tokens that only trade on V3, V4, or another DEX return
  UNKNOWN (no V2 pair to simulate against), not a false SAFE.
- **Contract buyer.** The simulation buys from a contract inside `eth_call`.
  Tokens that block contract buyers or only allow whitelisted wallets can
  behave differently for a real wallet. A buy revert is reported as such,
  not automatically labeled honeypot.
- **Proxy tokens hide their logic.** The static scan reads the token's own
  bytecode; for proxy tokens (USDC, USDT) the owner powers live in the
  implementation contract and will not show. The simulation result is still
  authoritative. Pair this with
  [proxy-upgrade-inspector](https://github.com/RieryBuild/proxy-upgrade-inspector)
  to see who can change a proxy's logic.
- **One pair, one moment.** Taxes and trading switches can be changed by the
  owner after you check. Re-check before a large buy, and treat a drained
  pool (near-zero liquidity) as DANGER even when the round trip "works":
  this tool does exactly that.
- Selector matches can false-positive when the 4 selector bytes appear inside
  constants. Static findings move the score only when an active owner exists
  to use them.

## Tests

```bash
node --test test/*.test.js
```

43 tests: ABI encode/decode, selector scan, tax math, verdict logic
(including sell-revert honeypot, drained-pool, and no-simulation cases),
simulator encoding, RPC retry/fallback, and end-to-end checks against a
mocked RPC.

## License

MIT

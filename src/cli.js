#!/usr/bin/env node
// honeypot-checker: is this token a honeypot, and can I sell it?
// Simulates a real buy and sell through the V2 router inside eth_call
// (state overrides), measures buy tax and sell tax, scans the bytecode for
// owner powers, and prints a verdict. Read-only: no transaction is sent,
// no wallet is needed. Zero dependencies, Node 18+.

import { getChain, CHAINS } from './chains.js';
import { isAddress } from './abi.js';
import { checkToken } from './check.js';
import { formatReport } from './report.js';
import { EXIT_CODES } from './verdict.js';

const HELP = `honeypot-checker: check if a token is a honeypot before you buy

Usage:
  node src/cli.js <tokenAddress> [--chain bsc|eth|base] [--rpc <url>]
                                 [--amount <native>] [--json]

Options:
  --chain   chain to check on (default: bsc; supported: ${Object.keys(CHAINS).join(', ')})
  --rpc     custom RPC URL (must support eth_call state overrides for the
            buy/sell simulation; without it the verdict is static-only)
  --amount  native amount for the simulated buy (default per chain:
            bsc 0.05 BNB, eth/base 0.01 ETH)
  --json    print the full result as JSON
  --help    this text

Exit codes: 0 SAFE, 1 CAUTION, 2 DANGER, 3 HONEYPOT, 4 UNKNOWN, 64 usage/error
`;

function parseArgs(argv) {
  const args = { chain: 'bsc', json: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--json') args.json = true;
    else if (a === '--chain') args.chain = argv[++i];
    else if (a === '--rpc') args.rpc = argv[++i];
    else if (a === '--amount') args.amount = argv[++i];
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else positional.push(a);
  }
  args.token = positional[0];
  return args;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    console.error(HELP);
    process.exit(64);
  }
  if (args.help || !args.token) {
    console.log(HELP);
    process.exit(args.help ? 0 : 64);
  }
  if (!isAddress(args.token)) {
    console.error(`not a valid token address: ${args.token}`);
    process.exit(64);
  }

  let chain;
  try {
    chain = getChain(args.chain);
  } catch (e) {
    console.error(e.message);
    process.exit(64);
  }

  const result = await checkToken({
    rpcUrl: args.rpc || chain.rpc,
    chain,
    chainKey: args.chain.toLowerCase(),
    token: args.token,
    amountNative: args.amount,
  });

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatReport(result));
  }
  process.exit(EXIT_CODES[result.verdict.level] ?? 64);
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(64);
});

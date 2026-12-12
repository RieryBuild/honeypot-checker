import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SIMULATOR_RUNTIME_BYTECODE,
  SIM_ADDRESS,
  encodeCheckCall,
  decodeCheckResult,
  runSimulation,
} from '../src/simulator.js';
import { encodeUint } from '../src/abi.js';
import { getChain } from '../src/chains.js';

test('simulator bytecode contains the check() dispatcher', () => {
  // check(address,address,address) selector df4b31b1 must be in the runtime
  assert.ok(SIMULATOR_RUNTIME_BYTECODE.includes('df4b31b1'));
  assert.equal((SIMULATOR_RUNTIME_BYTECODE.length - 2) / 2, 2122);
});

test('encodeCheckCall is selector + 3 address words', () => {
  const data = encodeCheckCall(
    '0x10ED43C718714eb63d5aA57B78B54704E256024E',
    '0x55d398326f99059fF775485246999027B3197955',
    '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c'
  );
  assert.ok(data.startsWith('0xdf4b31b1'));
  assert.equal(data.length, 2 + 8 + 64 * 3);
  assert.ok(data.includes('55d398326f99059ff775485246999027b3197955'));
});

test('decodeCheckResult reads the 5 return words', () => {
  const hex =
    '0x' +
    encodeUint(0) +
    encodeUint(1000n) +
    encodeUint(900n) +
    encodeUint(500n) +
    encodeUint(450n);
  assert.deepEqual(decodeCheckResult(hex), {
    stage: 0,
    expectedBought: 1000n,
    bought: 900n,
    expectedEthBack: 500n,
    ethBack: 450n,
  });
  assert.equal(decodeCheckResult('0x'), null);
});

function mockFetch(handler) {
  return async (url, opts) => {
    const body = JSON.parse(opts.body);
    const result = handler(body);
    return {
      ok: true,
      status: 200,
      json: async () =>
        result && result.__error
          ? { jsonrpc: '2.0', id: 1, error: result.__error }
          : { jsonrpc: '2.0', id: 1, result },
    };
  };
}

test('runSimulation sends code+balance overrides and decodes stage', async () => {
  let seenParams;
  const fetchImpl = mockFetch((body) => {
    seenParams = body.params;
    return (
      '0x' +
      encodeUint(2) + // sell reverted
      encodeUint(1000n) +
      encodeUint(1000n) +
      encodeUint(500n) +
      encodeUint(0n)
    );
  });
  const sim = await runSimulation(
    'http://rpc.test',
    getChain('bsc'),
    '0x55d398326f99059fF775485246999027B3197955',
    50000000000000000n,
    fetchImpl
  );
  assert.equal(sim.ok, true);
  assert.equal(sim.stage, 2);
  const overrides = seenParams[2];
  assert.equal(overrides[SIM_ADDRESS].code, SIMULATOR_RUNTIME_BYTECODE);
  assert.ok(seenParams[0].value.startsWith('0x'));
});

test('runSimulation degrades gracefully when RPC rejects overrides', async () => {
  const fetchImpl = mockFetch(() => ({
    __error: { code: -32602, message: 'invalid argument: state override not supported' },
  }));
  const sim = await runSimulation(
    'http://rpc.test',
    getChain('bsc'),
    '0x55d398326f99059fF775485246999027B3197955',
    50000000000000000n,
    fetchImpl
  );
  assert.equal(sim.ok, false);
  assert.equal(sim.unavailable, true);
  assert.match(sim.reason, /state override/);
});

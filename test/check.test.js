import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkToken } from '../src/check.js';
import { getChain } from '../src/chains.js';
import { encodeUint, encodeAddress } from '../src/abi.js';

const TOKEN = '0x1111111111111111111111111111111111111111';
const PAIR = '0x2222222222222222222222222222222222222222';
const OWNER = '0x3333333333333333333333333333333333333333';

function abiString(text) {
  return (
    '0x' +
    encodeUint(32) +
    encodeUint(text.length) +
    Buffer.from(text).toString('hex').padEnd(64, '0')
  );
}
const abiUint = (v) => '0x' + encodeUint(v);
const abiAddr = (a) => '0x' + encodeAddress(a);

function makeMock({ code, owner, simStage, buyTaxBps = 0, sellTaxBps = 0 }) {
  const chain = getChain('bsc');
  return async (url, opts) => {
    const body = JSON.parse(opts.body);
    let result;
    if (body.method === 'eth_getCode') {
      result = code;
    } else if (body.method === 'eth_call' && body.params.length === 3) {
      // simulation with overrides
      const expectedBought = 1000000n;
      const bought = (expectedBought * BigInt(10000 - buyTaxBps)) / 10000n;
      const expectedEthBack = 49000000000000000n;
      const ethBack = (expectedEthBack * BigInt(10000 - sellTaxBps)) / 10000n;
      result =
        '0x' +
        encodeUint(simStage) +
        encodeUint(expectedBought) +
        encodeUint(bought) +
        encodeUint(expectedEthBack) +
        encodeUint(simStage === 0 ? ethBack : 0n);
    } else if (body.method === 'eth_call') {
      const { to, data } = body.params[0];
      const selector = data.slice(0, 10);
      if (to.toLowerCase() === TOKEN) {
        if (selector === '0x06fdde03') result = abiString('Test Token');
        else if (selector === '0x95d89b41') result = abiString('TEST');
        else if (selector === '0x313ce567') result = abiUint(18);
        else if (selector === '0x18160ddd') result = abiUint(1000000n * 10n ** 18n);
        else if (selector === '0x8da5cb5b') result = abiAddr(owner);
      } else if (to.toLowerCase() === chain.factory.toLowerCase()) {
        result = abiAddr(PAIR); // getPair
      } else if (to.toLowerCase() === PAIR) {
        if (selector === '0x0dfe1681') result = abiAddr(TOKEN); // token0
        else if (selector === '0x0902f1ac') {
          // reserves: token side, then 50 BNB native side
          result =
            '0x' +
            encodeUint(500000n * 10n ** 18n) +
            encodeUint(50n * 10n ** 18n) +
            encodeUint(0);
        }
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ jsonrpc: '2.0', id: 1, result }),
    };
  };
}

test('clean renounced token end-to-end is SAFE', async () => {
  const fetchImpl = makeMock({
    code: '0x6080604052',
    owner: '0x0000000000000000000000000000000000000000',
    simStage: 0,
  });
  const r = await checkToken({
    rpcUrl: 'http://rpc.test',
    chain: getChain('bsc'),
    chainKey: 'bsc',
    token: TOKEN,
    fetchImpl,
  });
  assert.equal(r.symbol, 'TEST');
  assert.equal(r.ownerRenounced, true);
  assert.equal(r.hasPair, true);
  assert.equal(r.simulation.stage, 0);
  assert.equal(r.simulation.buyTaxPercent, 0);
  assert.equal(r.simulation.sellTaxPercent, 0);
  assert.equal(r.verdict.level, 'SAFE');
});

test('sell-reverting token end-to-end is HONEYPOT', async () => {
  const fetchImpl = makeMock({
    code: '0x60806040526340c10f1914', // contains mint selector
    owner: OWNER,
    simStage: 2,
  });
  const r = await checkToken({
    rpcUrl: 'http://rpc.test',
    chain: getChain('bsc'),
    chainKey: 'bsc',
    token: TOKEN,
    fetchImpl,
  });
  assert.equal(r.verdict.level, 'HONEYPOT');
  assert.ok(r.powers.some((p) => p.id === 'mint'));
});

test('taxed token reports measured buy/sell tax', async () => {
  const fetchImpl = makeMock({
    code: '0x6080604052',
    owner: OWNER,
    simStage: 0,
    buyTaxBps: 500, // 5%
    sellTaxBps: 1000, // 10%
  });
  const r = await checkToken({
    rpcUrl: 'http://rpc.test',
    chain: getChain('bsc'),
    chainKey: 'bsc',
    token: TOKEN,
    fetchImpl,
  });
  assert.equal(r.simulation.buyTaxPercent, 5);
  assert.equal(r.simulation.sellTaxPercent, 10);
  assert.equal(r.verdict.level, 'CAUTION');
});

test('falls back to the next RPC when the first is rate-limited', async () => {
  const good = makeMock({
    code: '0x6080604052',
    owner: '0x0000000000000000000000000000000000000000',
    simStage: 0,
  });
  const fetchImpl = async (url, opts) => {
    if (url.includes('limited')) {
      return { ok: false, status: 403, json: async () => ({}) };
    }
    return good(url, opts);
  };
  const chain = { ...getChain('bsc'), rpcFallbacks: ['http://rpc-good.test'] };
  const r = await checkToken({
    rpcUrl: 'http://rpc-limited.test',
    chain,
    chainKey: 'bsc',
    token: TOKEN,
    fetchImpl,
  });
  assert.equal(r.rpc, 'http://rpc-good.test');
  assert.equal(r.rpcFallbackUsed, true);
  assert.equal(r.verdict.level, 'SAFE');
});

test('address with no code is UNKNOWN', async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ jsonrpc: '2.0', id: 1, result: '0x' }),
  });
  const r = await checkToken({
    rpcUrl: 'http://rpc.test',
    chain: getChain('bsc'),
    chainKey: 'bsc',
    token: TOKEN,
    fetchImpl,
  });
  assert.equal(r.isContract, false);
  assert.equal(r.verdict.level, 'UNKNOWN');
});

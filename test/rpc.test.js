import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ethCallSoft } from '../src/rpc.js';

function mockSequence(responses) {
  let i = 0;
  const calls = { count: 0 };
  const fetchImpl = async () => {
    calls.count++;
    const r = responses[Math.min(i++, responses.length - 1)];
    return {
      ok: true,
      status: 200,
      json: async () =>
        r.error
          ? { jsonrpc: '2.0', id: 1, error: r.error }
          : { jsonrpc: '2.0', id: 1, result: r.result },
    };
  };
  return { fetchImpl, calls };
}

test('ethCallSoft returns result on success', async () => {
  const { fetchImpl } = mockSequence([{ result: '0x1234' }]);
  assert.equal(await ethCallSoft('http://rpc.test', '0xabc', '0x', fetchImpl), '0x1234');
});

test('ethCallSoft returns null on revert without retrying', async () => {
  const { fetchImpl, calls } = mockSequence([
    { error: { code: 3, message: 'execution reverted' } },
  ]);
  assert.equal(await ethCallSoft('http://rpc.test', '0xabc', '0x', fetchImpl), null);
  assert.equal(calls.count, 1);
});

test('ethCallSoft retries rate-limit errors then succeeds', async () => {
  const { fetchImpl, calls } = mockSequence([
    { error: { code: -32005, message: 'rate limit exceeded' } },
    { result: '0xbeef' },
  ]);
  assert.equal(await ethCallSoft('http://rpc.test', '0xabc', '0x', fetchImpl), '0xbeef');
  assert.equal(calls.count, 2);
});

test('ethCallSoft gives up after 3 transport failures', async () => {
  const { fetchImpl, calls } = mockSequence([
    { error: { code: -32005, message: 'rate limit exceeded' } },
  ]);
  assert.equal(await ethCallSoft('http://rpc.test', '0xabc', '0x', fetchImpl), null);
  assert.equal(calls.count, 3);
});

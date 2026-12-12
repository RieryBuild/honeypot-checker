// Minimal JSON-RPC client over fetch. No dependencies.
// Retries cover the 429/5xx behaviour public RPCs show under load. Every
// helper takes an injectable fetch so tests can run against a canned mock.

export class RpcError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RpcError';
  }
}

async function postJson(rpcUrl, body, fetchImpl) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        lastError = new RpcError(`RPC HTTP ${res.status} from ${rpcUrl}`);
      } else if (!res.ok) {
        throw new RpcError(`RPC HTTP ${res.status} from ${rpcUrl}`);
      } else {
        return res.json();
      }
    } catch (e) {
      if (e instanceof RpcError && !/HTTP (429|5\d\d)/.test(e.message)) throw e;
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw lastError;
}

function unwrap(json, method) {
  if (json.error) {
    const err = new RpcError(`${method} failed: ${json.error.message}`);
    err.code = json.error.code;
    throw err;
  }
  return json.result;
}

// One eth_call, raw hex result. Reverts throw RpcError.
export async function ethCall(rpcUrl, to, data, fetchImpl = fetch) {
  const json = await postJson(
    rpcUrl,
    { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] },
    fetchImpl
  );
  return unwrap(json, 'eth_call');
}

// eth_call that returns null instead of throwing when the call reverts or
// returns empty (function does not exist on the target, etc.). Transport and
// rate-limit errors are retried: a flaky public RPC must not masquerade as
// "function missing" and flip a verdict.
export async function ethCallSoft(rpcUrl, to, data, fetchImpl = fetch) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await ethCall(rpcUrl, to, data, fetchImpl);
      if (!result || result === '0x') return null;
      return result;
    } catch (e) {
      if (/revert/i.test(e.message)) return null;
      if (attempt === 2) return null;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  return null;
}

// eth_call with state overrides: { address: { code, balance, nonce, state,
// stateDiff } }. This is what makes the buy/sell simulation possible without
// sending a real transaction. Not every RPC supports it; callers must handle
// RpcError and degrade gracefully.
export async function ethCallWithOverrides(
  rpcUrl,
  call,
  overrides,
  fetchImpl = fetch
) {
  const json = await postJson(
    rpcUrl,
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [call, 'latest', overrides],
    },
    fetchImpl
  );
  return unwrap(json, 'eth_call');
}

export async function getCode(rpcUrl, address, fetchImpl = fetch) {
  const json = await postJson(
    rpcUrl,
    { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [address, 'latest'] },
    fetchImpl
  );
  return unwrap(json, 'eth_getCode');
}

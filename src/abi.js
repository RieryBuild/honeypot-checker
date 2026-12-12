// Tiny ABI encode/decode helpers for the exact calls this tool makes.
// Selectors are hardcoded (computed with keccak256 at build time) so the
// runtime stays dependency-free. Known anchors: transfer 0xa9059cbb,
// approve 0x095ea7b3, balanceOf 0x70a08231, owner 0x8da5cb5b.

export const SELECTORS = {
  check: '0xdf4b31b1', // check(address,address,address) on the simulator
  name: '0x06fdde03',
  symbol: '0x95d89b41',
  decimals: '0x313ce567',
  totalSupply: '0x18160ddd',
  balanceOf: '0x70a08231',
  owner: '0x8da5cb5b',
  getPair: '0xe6a43905', // getPair(address,address)
  getReserves: '0x0902f1ac',
  token0: '0x0dfe1681',
  token1: '0xd21220a7',
};

export function isAddress(value) {
  return /^0x[0-9a-fA-F]{40}$/.test(value || '');
}

export function normalizeAddress(value) {
  return value.toLowerCase();
}

// ABI word for an address argument.
export function encodeAddress(address) {
  return address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

export function encodeUint(value) {
  return BigInt(value).toString(16).padStart(64, '0');
}

export function callData(selector, ...encodedArgs) {
  return selector + encodedArgs.join('');
}

function wordAt(hex, index) {
  const clean = hex.replace(/^0x/, '');
  return clean.slice(index * 64, index * 64 + 64);
}

export function decodeUint(hex, index = 0) {
  const word = wordAt(hex, index);
  if (!word) return null;
  return BigInt('0x' + word);
}

export function decodeAddress(hex, index = 0) {
  const word = wordAt(hex, index);
  if (!word || /^0+$/.test(word)) return null;
  return '0x' + word.slice(-40).toLowerCase();
}

// ERC20 name/symbol: usually ABI dynamic string, sometimes bytes32
// (old tokens like MKR). Handle both, return null when undecodable.
export function decodeString(hex) {
  if (!hex || hex === '0x') return null;
  const clean = hex.replace(/^0x/, '');
  try {
    if (clean.length === 64) {
      // bytes32
      const bytes = Buffer.from(clean, 'hex');
      const end = bytes.indexOf(0);
      const text = bytes.subarray(0, end === -1 ? 32 : end).toString('utf8');
      return text || null;
    }
    const offset = Number(BigInt('0x' + clean.slice(0, 64)));
    const lenPos = offset * 2;
    const length = Number(BigInt('0x' + clean.slice(lenPos, lenPos + 64)));
    const dataHex = clean.slice(lenPos + 64, lenPos + 64 + length * 2);
    return Buffer.from(dataHex, 'hex').toString('utf8') || null;
  } catch {
    return null;
  }
}

// Pair getReserves() -> (uint112 reserve0, uint112 reserve1, uint32 ts)
export function decodeReserves(hex) {
  return {
    reserve0: decodeUint(hex, 0),
    reserve1: decodeUint(hex, 1),
  };
}

// Parse a decimal native amount like "0.05" into wei BigInt, exactly.
export function parseUnits(text, decimals = 18) {
  if (!/^\d+(\.\d+)?$/.test(String(text))) {
    throw new Error(`invalid amount "${text}"`);
  }
  const [whole, frac = ''] = String(text).split('.');
  const fracPadded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fracPadded || '0');
}

// Format a wei/token BigInt as a trimmed decimal string.
export function formatUnits(value, decimals = 18, maxFrac = 6) {
  const v = BigInt(value);
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  let frac = (v % base).toString().padStart(decimals, '0');
  frac = frac.slice(0, maxFrac).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}

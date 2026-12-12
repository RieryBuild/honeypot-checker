// Static bytecode scan for owner powers. Selector presence is a SIGNAL,
// not proof: the 4 selector bytes can appear inside constants, and a
// function can exist but be guarded or dead. That is why the report labels
// these STATIC and keeps them separate from the SIMULATED buy/sell result.
// Selectors computed with keccak256 at build time and hardcoded.

export const POWER_GROUPS = [
  {
    id: 'mint',
    label: 'mint new supply',
    severity: 'high',
    signatures: {
      'mint(address,uint256)': '0x40c10f19',
      'mint(uint256)': '0xa0712d68',
      'mint()': '0x1249c58b',
    },
  },
  {
    id: 'blacklist',
    label: 'blacklist wallets',
    severity: 'high',
    signatures: {
      'blacklist(address)': '0xf9f92be4',
      'addBlacklist(address)': '0x9cfe42da',
      'addToBlacklist(address)': '0x44337ea1',
      'setBlacklisted(address,bool)': '0xd01dd6d2',
      'setBlacklist(address,bool)': '0x153b0d1e',
    },
  },
  {
    id: 'pause',
    label: 'pause transfers',
    severity: 'high',
    signatures: {
      'pause()': '0x8456cb59',
      'unpause()': '0x3f4ba83a',
      'setPaused(bool)': '0x16c38b3c',
    },
  },
  {
    id: 'fee-setters',
    label: 'change buy/sell tax',
    severity: 'high',
    signatures: {
      'setFee(uint256)': '0x69fe0e2d',
      'setFees(uint256,uint256)': '0x0b78f9c0',
      'setTax(uint256)': '0x2e5bb6ff',
      'setTaxes(uint256,uint256)': '0xc647b20e',
      'setBuyTax(uint256)': '0xdc1052e2',
      'setSellTax(uint256)': '0x8cd09d50',
      'updateFee(uint256)': '0x9012c4a8',
      'setFeePercent(uint256)': '0x7ce3489b',
      'setBuyFee(uint256)': '0x0cc835a3',
      'setSellFee(uint256)': '0x8b4cee08',
    },
  },
  {
    id: 'exclude-from-fee',
    label: 'exclude wallets from fees',
    severity: 'medium',
    signatures: {
      'excludeFromFee(address,bool)': '0xdf8408fe',
      'excludeFromFees(address,bool)': '0xc0246668',
      'setExcludedFromFee(address,bool)': '0x6612e66f',
    },
  },
  {
    id: 'tx-limits',
    label: 'set max transaction / max wallet',
    severity: 'medium',
    signatures: {
      'setMaxTxAmount(uint256)': '0xec28438a',
      'setMaxTx(uint256)': '0xbc337182',
      'setMaxWallet(uint256)': '0x5d0044ca',
      'setMaxWalletAmount(uint256)': '0x27a14fc2',
      'setTransactionLimit(uint256)': '0x64bfa546',
    },
  },
  {
    id: 'trading-switch',
    label: 'enable/disable trading',
    severity: 'high',
    signatures: {
      'enableTrading()': '0x8a8c523c',
      'disableTrading()': '0x17700f01',
      'setTradingEnabled(bool)': '0xc2e5ec04',
      'openTrading()': '0xc9567bf9',
      'startTrading()': '0x293230b8',
    },
  },
  {
    id: 'withdraw',
    label: 'withdraw / rescue funds',
    severity: 'medium',
    signatures: {
      'withdraw()': '0x3ccfd60b',
      'withdrawETH()': '0xe086e5ec',
      'rescueTokens(address)': '0x00ae3bf8',
    },
  },
  {
    id: 'ownership',
    label: 'ownership controls',
    severity: 'info',
    signatures: {
      'transferOwnership(address)': '0xf2fde38b',
      'renounceOwnership()': '0x715018a6',
    },
  },
];

// Scan runtime bytecode hex for each power group. Returns only the groups
// found, each with the exact signatures matched.
export function scanBytecode(codeHex) {
  const code = (codeHex || '').toLowerCase().replace(/^0x/, '');
  const found = [];
  for (const group of POWER_GROUPS) {
    const matched = Object.entries(group.signatures)
      .filter(([, selector]) => code.includes(selector.replace(/^0x/, '')))
      .map(([signature]) => signature);
    if (matched.length > 0) {
      found.push({
        id: group.id,
        label: group.label,
        severity: group.severity,
        signatures: matched,
      });
    }
  }
  return found;
}

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
export const DEAD_ADDRESS = '0x000000000000000000000000000000000000dead';

export function isRenounced(owner) {
  if (!owner) return false;
  const o = owner.toLowerCase();
  return o === ZERO_ADDRESS || o === DEAD_ADDRESS;
}

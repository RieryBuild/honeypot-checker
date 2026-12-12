// Chain configs. Router/factory/wrapped addresses verified on-chain
// 2026-12-12 by calling router.factory() and router.WETH() on each chain.
// Default RPCs verified to support eth_call state overrides (the buy/sell
// simulation depends on them); fallbacks listed for --rpc users.

export const CHAINS = {
  bsc: {
    name: 'BNB Smart Chain',
    nativeSymbol: 'BNB',
    rpc: 'https://bsc-dataseed.binance.org',
    rpcFallbacks: [
      'https://bsc-dataseed1.bnbchain.org',
      'https://bsc-dataseed2.bnbchain.org',
      'https://bsc-dataseed3.bnbchain.org',
      'https://bsc-dataseed4.bnbchain.org',
    ],
    router: '0x10ED43C718714eb63d5aA57B78B54704E256024E', // PancakeSwap V2
    factory: '0xca143Ce32Fe78f1f7019d7d551a6402fC5350c73',
    wrapped: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', // WBNB
    simAmount: '0.05', // native units spent in the simulated buy
    lowLiquidityNative: 2, // pair native reserve below this = thin
    explorer: 'https://bscscan.com',
  },
  eth: {
    name: 'Ethereum',
    nativeSymbol: 'ETH',
    rpc: 'https://ethereum-rpc.publicnode.com',
    rpcFallbacks: [],
    router: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D', // Uniswap V2
    factory: '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f',
    wrapped: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', // WETH
    simAmount: '0.01',
    lowLiquidityNative: 0.5,
    explorer: 'https://etherscan.io',
  },
  base: {
    name: 'Base',
    nativeSymbol: 'ETH',
    rpc: 'https://mainnet.base.org',
    rpcFallbacks: ['https://base.publicnode.com'],
    router: '0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24', // Uniswap V2 on Base
    factory: '0x8909dc15e40173Ff4699343b6eb8132c65e18ec6',
    wrapped: '0x4200000000000000000000000000000000000006', // WETH
    simAmount: '0.01',
    lowLiquidityNative: 0.5,
    explorer: 'https://basescan.org',
  },
};

export function getChain(key) {
  const chain = CHAINS[String(key).toLowerCase()];
  if (!chain) {
    throw new Error(
      `unknown chain "${key}" (supported: ${Object.keys(CHAINS).join(', ')})`
    );
  }
  return chain;
}

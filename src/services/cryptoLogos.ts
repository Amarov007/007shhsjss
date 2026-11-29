export interface OfficialCryptoLogoEntry {
  symbol: string;
  coinId: string;
  primaryUrl: string;
  fallbackUrls: string[];
}

const SIMPLR_HIGHRES_BASE = 'https://cdn.jsdelivr.net/gh/simplr-sh/coin-logos/images';
const SPOTHQ_SVG_BASE = 'https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color';
const COINCAP_2X_BASE = 'https://assets.coincap.io/assets/icons';

/**
 * Centralized mapping of official high-resolution cryptocurrency logos
 * aligned with Binance & BingX spot/futures markets.
 */
const COINGECKO_ID_MAP: Record<string, string> = {
  PAXG: 'pax-gold',
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  XRP: 'ripple',
  SUI: 'sui',
  LINK: 'chainlink',
  AVAX: 'avalanche-2',
  TON: 'the-open-network',
  ADA: 'cardano',
  NEAR: 'near',
  TAO: 'bittensor',
  INJ: 'injective-protocol',
  AAVE: 'aave',
  RENDER: 'render-token',
  RNDR: 'render-token',
  ONDO: 'ondo-finance',
  LTC: 'litecoin',
  APT: 'aptos',
  ARB: 'arbitrum',
  OP: 'optimism',
  FET: 'fetch-ai',
  HBAR: 'hedera-hashgraph',
  BCH: 'bitcoin-cash',
  DOGE: 'dogecoin',
  PEPE: 'pepe',
  SHIB: 'shiba-inu',
  WIF: 'dogwifcoin',
  ENA: 'ethena',
  BONK: 'bonk',
  FLOKI: 'floki',
  NOT: 'notcoin',
  WLD: 'worldcoin-wld',
  TIA: 'celestia',
  SEI: 'sei-network',
  JUP: 'jupiter-exchange-solana',
  PYTH: 'pyth-network',
  DOT: 'polkadot',
  TRX: 'tron',
  XLM: 'stellar',
  ATOM: 'cosmos',
  FIL: 'filecoin',
  ICP: 'internet-computer',
  ETC: 'ethereum-classic',
  VET: 'vechain',
  MKR: 'maker',
  UNI: 'uniswap',
  POL: 'polygon-ecosystem-token',
  MATIC: 'matic-network',
  KAS: 'kaspa',
  RUNE: 'thorchain',
  STX: 'blockstack',
  LDO: 'lido-dao',
  GRT: 'the-graph',
  IMX: 'immutable-x',
  PENDLE: 'pendle',
  EIGEN: 'eigenlayer',
  STRK: 'starknet',
  ZK: 'zksync',
  ALGO: 'algorand',
  SAND: 'the-sandbox',
  MANA: 'decentraland',
  AXS: 'axie-infinity',
  GALA: 'gala',
  CRV: 'curve-dao-token',
  SNX: 'havven',
  COMP: 'compound-governance-token',
  DYDX: 'dydx-chain',
  GMX: 'gmx',
  CAKE: 'pancakeswap-token',
  FTM: 'fantom',
  ENS: 'ethereum-name-service',
  CHZ: 'chiliz',
  EOS: 'eos',
  XTZ: 'tezos',
  FLOW: 'flow',
  KAVA: 'kava',
  ROSE: 'oasis-network',
  ZIL: 'zilliqa',
  ONE: 'harmony',
  DASH: 'dash',
  ZEC: 'zcash',
  XMR: 'monero',
};

export function extractBaseCryptoSymbol(pair: string): string {
  const clean = pair.toUpperCase().replace(/-USDT$|USDT$|BUSD$|USDC$|USD$/, '');
  if (clean === 'PAXG') return 'XAU';
  return clean.replace(/^1000/, '');
}

function buildOfficialEntry(baseSymbol: string): OfficialCryptoLogoEntry {
  const normalized = baseSymbol === 'XAU' ? 'PAXG' : baseSymbol;
  const lower = normalized.toLowerCase();
  const coinId = COINGECKO_ID_MAP[normalized];

  const primaryUrl = coinId
    ? `${SIMPLR_HIGHRES_BASE}/${coinId}/large.png`
    : `${SPOTHQ_SVG_BASE}/${lower}.svg`;

  const fallbackUrls: string[] = [];
  if (coinId) {
    fallbackUrls.push(`${SPOTHQ_SVG_BASE}/${lower}.svg`);
  }
  fallbackUrls.push(`${COINCAP_2X_BASE}/${lower}@2x.png`);

  return {
    symbol: baseSymbol,
    coinId: coinId ?? lower,
    primaryUrl,
    fallbackUrls,
  };
}

export const OFFICIAL_CRYPTO_LOGOS: Record<string, OfficialCryptoLogoEntry> = Object.keys(
  COINGECKO_ID_MAP
).reduce<Record<string, OfficialCryptoLogoEntry>>((acc, symbol) => {
  acc[symbol] = buildOfficialEntry(symbol);
  return acc;
}, {});

export function getOfficialCryptoLogoSources(pair: string): {
  baseSymbol: string;
  sources: string[];
} {
  const baseSymbol = extractBaseCryptoSymbol(pair);
  const mappedKey = baseSymbol === 'XAU' ? 'PAXG' : baseSymbol;
  const entry = OFFICIAL_CRYPTO_LOGOS[mappedKey] ?? buildOfficialEntry(baseSymbol);
  return {
    baseSymbol,
    sources: [entry.primaryUrl, ...entry.fallbackUrls],
  };
}

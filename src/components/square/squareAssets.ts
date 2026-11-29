import avatarMarcus from '../../assets/images/square_avatar_marcus_1795950810371.jpg';
import avatarElena from '../../assets/images/square_avatar_elena_1795950810368.jpg';
import avatarDavid from '../../assets/images/square_avatar_david_1795950811067.jpg';
import avatarAria from '../../assets/images/square_avatar_aria_1795950812106.jpg';
import chartXauusd from '../../assets/images/square_chart_xauusd_1795950812437.jpg';
import chartBtcusdt from '../../assets/images/square_chart_btcusdt_1795950813441.jpg';

const ASSET_MAP: Record<string, string> = {
  'asset:avatar_marcus': avatarMarcus,
  'asset:avatar_elena': avatarElena,
  'asset:avatar_david': avatarDavid,
  'asset:avatar_aria': avatarAria,
  'asset:chart_xauusd': chartXauusd,
  'asset:chart_btcusdt': chartBtcusdt,
};

export function resolveSquareAssetUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('asset:')) {
    return ASSET_MAP[trimmed] ?? null;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return null;
}

export interface SquareTrendingPairConfig {
  cashtag: string;
  pairKey: string;
  label: string;
  decimals: number;
}

export const SQUARE_TRENDING_PAIRS: SquareTrendingPairConfig[] = [
  { cashtag: '$XAUUSD', pairKey: 'XAU/USD', label: 'XAU/USD', decimals: 2 },
  { cashtag: '$BTCUSDT', pairKey: 'BTC/USDT', label: 'BTC/USDT', decimals: 2 },
  { cashtag: '$EURUSD', pairKey: 'EUR/USD', label: 'EUR/USD', decimals: 4 },
  { cashtag: '$ETHUSDT', pairKey: 'ETH/USDT', label: 'ETH/USDT', decimals: 2 },
  { cashtag: '$SOLUSDT', pairKey: 'SOL/USDT', label: 'SOL/USDT', decimals: 2 },
];

import { AssetPair, MarketNewsItem, NewsImpactLevel, NewsSentiment } from '../types/trading';

interface Rss2JsonItem {
  title?: string;
  pubDate?: string;
  link?: string;
  guid?: string;
  description?: string;
  categories?: string[];
}

interface Rss2JsonResponse {
  status?: string;
  feed?: { title?: string };
  items?: Rss2JsonItem[];
}

interface OkSurfNewsEntry {
  title?: string;
  link?: string;
  source?: string;
}

const NEWS_CACHE_KEY = 'alliance_live_news_cache_v2';
const NEWS_TTL_MS = 120_000;

const HIGH_IMPACT_REGEX =
  /\b(fed|fomc|powell|cpi|inflation|interest rate|rate cut|rate hike|sec|etf|gold|xau|liquidation|treasury|nonfarm|payroll|nfp|recession|tariff|trump|binance|bingx|blackrock|inflow|outflow|bitcoin|btc|ethereum|eth|solana|sol|dollar|yield)\b/i;
const BULLISH_REGEX =
  /\b(surge|rally|soar|inflow|approve|approved|breakout|record high|ath|adopt|adoption|bullish|gain|gains|rebound|accumulate|accumulation|rate cut|rise|rises|jump|jumps|boost|highs)\b/i;
const BEARISH_REGEX =
  /\b(drop|plunge|crash|dump|outflow|lawsuit|ban|hack|exploit|bearish|sell-off|selloff|liquidation|warning|rate hike|delay|reject|rejected|decline|swoon|slump|fall|falls|risk|fear|fears|tumble)\b/i;

function stripHtml(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectRelatedPairs(text: string): AssetPair[] {
  const pairs: AssetPair[] = [];
  if (/\b(gold|xau|bullion|treasury|fed|fomc|cpi|inflation|dollar|dxy|yield|tariff)\b/i.test(text)) {
    pairs.push('XAUUSD');
  }
  if (/\b(bitcoin|btc|etf|blackrock|satoshi|halving)\b/i.test(text)) {
    pairs.push('BTCUSDT');
  }
  if (/\b(ethereum|eth|vitalik|l2|staking|eip)\b/i.test(text)) {
    pairs.push('ETHUSDT');
  }
  if (/\b(solana|sol|phantom|pump)\b/i.test(text)) {
    pairs.push('SOLUSDT');
  }
  if (/\b(xrp|ripple)\b/i.test(text)) pairs.push('XRPUSDT');
  if (/\b(bnb|binance)\b/i.test(text)) pairs.push('BNBUSDT');
  if (/\b(ton|telegram|toncoin)\b/i.test(text)) pairs.push('TONUSDT');
  if (/\b(sui)\b/i.test(text)) pairs.push('SUIUSDT');

  if (pairs.length === 0) {
    pairs.push('BTCUSDT', 'XAUUSD');
  }
  return Array.from(new Set(pairs));
}

function classifyNews(title: string, body: string, categories: string): {
  impact: NewsImpactLevel;
  sentiment: NewsSentiment;
  categoryLabel: string;
  arabicTitle: string;
  arabicSummary: string;
} {
  const combined = `${title} ${body} ${categories}`;
  const isHigh = HIGH_IMPACT_REGEX.test(combined);
  const isBull = BULLISH_REGEX.test(title) || BULLISH_REGEX.test(combined);
  const isBear = BEARISH_REGEX.test(title) || BEARISH_REGEX.test(combined);

  const sentiment: NewsSentiment =
    isBull && !isBear ? 'BULLISH' : isBear && !isBull ? 'BEARISH' : 'NEUTRAL';

  const impact: NewsImpactLevel = isHigh ? 'HIGH' : sentiment !== 'NEUTRAL' ? 'MEDIUM' : 'LOW';

  const isMacroOrGold = /\b(gold|xau|fed|fomc|cpi|inflation|rate|dollar|treasury|tariff|macro|stocks|yield|markets)\b/i.test(
    combined
  );
  const isEtf = /\b(etf|blackrock|fidelity|inflow|outflow|institutional)\b/i.test(combined);
  const isBtc = /\b(bitcoin|btc)\b/i.test(combined);
  const isEth = /\b(ethereum|eth)\b/i.test(combined);
  const isSol = /\b(solana|sol)\b/i.test(combined);
  const isReg = /\b(sec|regulation|lawsuit|congress|policy)\b/i.test(combined);

  let categoryLabel = 'أخبار السوق والسيولة';
  if (isMacroOrGold) categoryLabel = 'الماكرو والذهب XAU';
  else if (isEtf) categoryLabel = 'تدفقات الصناديق ETF';
  else if (isReg) categoryLabel = 'تنظيم وتشريعات';
  else if (isBtc) categoryLabel = 'بيتكوين BTC';
  else if (isEth) categoryLabel = 'إيثريوم ETH';
  else if (isSol) categoryLabel = 'سولانا والعملات البديلة';

  const shortEn = title.length > 78 ? `${title.slice(0, 75)}...` : title;
  let arabicTitle = shortEn;
  if (isMacroOrGold && sentiment === 'BULLISH') {
    arabicTitle = `محفزات ماكرو داعمة للذهب XAU/USD والسيولة · ${shortEn}`;
  } else if (isMacroOrGold && sentiment === 'BEARISH') {
    arabicTitle = `ضغوط السندات والدولار تؤثر على شهية المخاطرة · ${shortEn}`;
  } else if (isEtf && sentiment === 'BULLISH') {
    arabicTitle = `تدفقات مؤسسية إيجابية في صناديق ETF · ${shortEn}`;
  } else if (isEtf && sentiment === 'BEARISH') {
    arabicTitle = `خروج سيولة من صناديق ETF يرفع التذبذب · ${shortEn}`;
  } else if (isBtc && sentiment === 'BULLISH') {
    arabicTitle = `زخم شرائي إيجابي على بيتكوين BTC · ${shortEn}`;
  } else if (isBtc && sentiment === 'BEARISH') {
    arabicTitle = `ضغوط بيعية وتقلب على بيتكوين BTC · ${shortEn}`;
  } else if (isEth) {
    arabicTitle = `مستجدات سيولة إيثريوم ETH · ${shortEn}`;
  } else if (isSol) {
    arabicTitle = `حركة سوق سولانا SOL · ${shortEn}`;
  }

  let arabicSummary = 'متابعة فورية لحركة السيولة وأحجام التداول المرتبطة بهذا الحدث.';
  if (impact === 'HIGH' && sentiment === 'BULLISH') {
    arabicSummary =
      'محفز إيجابي مرتفع التأثير قد يعزز زخم السيولة الشرائية ويوسّع نطاق الحركة الصاعدة.';
  } else if (impact === 'HIGH' && sentiment === 'BEARISH') {
    arabicSummary =
      'خبر حساس قد يرفع التذبذب السعري ويدفع السيولة نحو جني الأرباح أو اختبار الدعوم.';
  } else if (isMacroOrGold) {
    arabicSummary =
      'مرتبط مباشر بتوقعات الفائدة الأمريكية وحركة الدولار والذهب الفوري (XAU/USD).';
  } else if (isEtf) {
    arabicSummary =
      'يعكس شهية المؤسسات الاستثمارية عبر تدفقات الصناديق الفورية للعملات الرقمية.';
  }

  return {
    impact,
    sentiment,
    categoryLabel,
    arabicTitle,
    arabicSummary,
  };
}

async function fetchRssFeed(rssUrl: string, sourceLabel: string): Promise<MarketNewsItem[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5500);
  try {
    const endpoint = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) throw new Error(`RSS HTTP ${res.status}`);
    const data = (await res.json()) as Rss2JsonResponse;
    if (data.status !== 'ok' || !Array.isArray(data.items) || data.items.length === 0) {
      throw new Error('Empty RSS items');
    }

    return data.items.slice(0, 10).map((item, idx) => {
      const title = (item.title || '').trim();
      const body = stripHtml(item.description || '');
      const categories = (item.categories || []).join(' ');
      const classified = classifyNews(title, body, categories);
      const parsedDate = item.pubDate ? Date.parse(item.pubDate.replace(' ', 'T') + 'Z') : NaN;
      const publishedAt = Number.isFinite(parsedDate) ? parsedDate : Date.now() - idx * 120_000;

      return {
        id: `rss-${sourceLabel}-${idx}-${publishedAt}`,
        title,
        arabicTitle: classified.arabicTitle,
        arabicSummary: classified.arabicSummary,
        source: sourceLabel,
        url: item.link || item.guid || 'https://cointelegraph.com',
        publishedAt,
        impact: classified.impact,
        sentiment: classified.sentiment,
        categoryLabel: classified.categoryLabel,
        relatedPairs: detectRelatedPairs(`${title} ${categories}`),
      };
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchOkSurfMacroFeed(): Promise<MarketNewsItem[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch('https://ok.surf/api/v1/cors/news-feed', {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Macro News HTTP ${res.status}`);
    const json = (await res.json()) as {
      Business?: OkSurfNewsEntry[];
      World?: OkSurfNewsEntry[];
    };
    const combined = [...(json.Business ?? []).slice(0, 8), ...(json.World ?? []).slice(0, 4)];
    if (combined.length === 0) throw new Error('Empty macro feed');

    return combined
      .filter((entry) => Boolean(entry.title && entry.link))
      .map((entry, idx) => {
        const title = (entry.title || '').trim();
        const classified = classifyNews(title, 'macro markets gold treasury', 'macro');
        return {
          id: `macro-${idx}-${title.slice(0, 12)}`,
          title,
          arabicTitle: classified.arabicTitle,
          arabicSummary: classified.arabicSummary,
          source: entry.source || 'MacroWire',
          url: entry.link || 'https://news.google.com',
          publishedAt: Date.now() - (idx + 1) * 180_000,
          impact: classified.impact,
          sentiment: classified.sentiment,
          categoryLabel: classified.categoryLabel,
          relatedPairs: detectRelatedPairs(`${title} macro gold`),
        };
      });
  } finally {
    clearTimeout(timeoutId);
  }
}

export function loadCachedMarketNews(): MarketNewsItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(NEWS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { savedAt: number; items: MarketNewsItem[] };
    return Array.isArray(parsed?.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

export async function fetchLiveMarketNews(forceRefresh = false): Promise<MarketNewsItem[]> {
  if (!forceRefresh && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(NEWS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { savedAt: number; items: MarketNewsItem[] };
        if (parsed?.items?.length > 0 && Date.now() - parsed.savedAt < NEWS_TTL_MS) {
          return parsed.items;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  const results = await Promise.allSettled([
    fetchRssFeed('https://cointelegraph.com/rss', 'Cointelegraph'),
    fetchRssFeed('https://www.coindesk.com/arc/outboundfeeds/rss/', 'CoinDesk'),
    fetchOkSurfMacroFeed(),
  ]);

  const merged: MarketNewsItem[] = [];
  const seenTitles = new Set<string>();

  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const item of res.value) {
        const key = item.title.toLowerCase().slice(0, 48);
        if (!seenTitles.has(key)) {
          seenTitles.add(key);
          merged.push(item);
        }
      }
    }
  }

  merged.sort((a, b) => b.publishedAt - a.publishedAt);
  const finalItems = merged.slice(0, 26);

  if (finalItems.length > 0) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          NEWS_CACHE_KEY,
          JSON.stringify({ savedAt: Date.now(), items: finalItems })
        );
      } catch {
        // ignore quota errors
      }
    }
    return finalItems;
  }

  const stale = loadCachedMarketNews();
  if (stale.length > 0) return stale;

  throw new Error('تعذر جلب الأخبار من جميع المزودين');
}

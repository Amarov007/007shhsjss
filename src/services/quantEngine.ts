import {
  AssetPair,
  Candle,
  SignalDirection,
  SignalStatus,
  SignalTier,
  SignalType,
  TechnicalSnapshot,
  Timeframe,
  TradeReadiness,
  TradingSignal,
  TradingStyle,
  TradeStrength,
} from '../types/trading';

export interface AssetMeta {
  baseAsset: string;
  displayName: string;
  symbolLabel: string;
  tradingViewSymbol: string;
  isGold: boolean;
  decimals: number;
}

const KNOWN_ASSET_NAMES: Record<
  string,
  {
    displayName: string;
    decimals: number;
    symbolLabel?: string;
    tradingViewSymbol?: string;
    isGold?: boolean;
  }
> = {
  XAUUSD: {
    displayName: 'الذهب الفوري (CFD)',
    symbolLabel: 'XAU/USD',
    tradingViewSymbol: 'OANDA:XAUUSD',
    isGold: true,
    decimals: 2,
  },
  PAXGUSDT: {
    displayName: 'ذهب بايننس (PAXG)',
    symbolLabel: 'PAXG/USDT',
    tradingViewSymbol: 'BINANCE:PAXGUSDT',
    isGold: false,
    decimals: 2,
  },
  BTCUSDT: { displayName: 'بيتكوين', decimals: 2 },
  ETHUSDT: { displayName: 'إيثريوم', decimals: 2 },
  SOLUSDT: { displayName: 'سولانا', decimals: 2 },
  XRPUSDT: { displayName: 'ريبل', decimals: 4 },
  BNBUSDT: { displayName: 'بينانس كوين', decimals: 2 },
  DOGEUSDT: { displayName: 'دوج كوين', decimals: 5 },
  ADAUSDT: { displayName: 'كاردانو', decimals: 4 },
  AVAXUSDT: { displayName: 'أفالانش', decimals: 2 },
  TRXUSDT: { displayName: 'ترون', decimals: 4 },
  LINKUSDT: { displayName: 'تشين لينك', decimals: 2 },
  DOTUSDT: { displayName: 'بولكادوت', decimals: 3 },
  TONUSDT: { displayName: 'تون كوين', decimals: 3 },
  SUIUSDT: { displayName: 'سوي', decimals: 4 },
  SHIBUSDT: { displayName: 'شيبا إينو', decimals: 8 },
  PEPEUSDT: { displayName: 'بيبي', decimals: 8 },
  LTCUSDT: { displayName: 'لايتكوين', decimals: 2 },
  BCHUSDT: { displayName: 'بيتكوين كاش', decimals: 2 },
  NEARUSDT: { displayName: 'نير بروتوكول', decimals: 3 },
  APTUSDT: { displayName: 'أبتوس', decimals: 3 },
  ARBUSDT: { displayName: 'أربيتروم', decimals: 4 },
  OPUSDT: { displayName: 'أوبتيميزم', decimals: 4 },
  INJUSDT: { displayName: 'إنجكتيف', decimals: 2 },
  UNIUSDT: { displayName: 'يونيسواب', decimals: 3 },
  AAVEUSDT: { displayName: 'آفي', decimals: 2 },
  XLMUSDT: { displayName: 'ستيلار', decimals: 4 },
  HBARUSDT: { displayName: 'هيديرا', decimals: 4 },
  ATOMUSDT: { displayName: 'كوزموس', decimals: 3 },
  FILUSDT: { displayName: 'فايلكوين', decimals: 3 },
  ICPUSDT: { displayName: 'إنترنت كمبيوتر', decimals: 2 },
  ETCUSDT: { displayName: 'إيثريوم كلاسيك', decimals: 2 },
  VETUSDT: { displayName: 'فيتشين', decimals: 5 },
  MKRUSDT: { displayName: 'ميكر', decimals: 1 },
  TAOUSDT: { displayName: 'بيتنسور', decimals: 2 },
  RENDERUSDT: { displayName: 'ريندر', decimals: 3 },
  ONDOUSDT: { displayName: 'أوندو', decimals: 4 },
  WIFUSDT: { displayName: 'دوجويفهات', decimals: 4 },
  FETUSDT: { displayName: 'فيتش', decimals: 4 },
  ENAUSDT: { displayName: 'إيثينا', decimals: 4 },
  BONKUSDT: { displayName: 'بونك', decimals: 8 },
  FLOKIUSDT: { displayName: 'فلوكي', decimals: 7 },
  NOTUSDT: { displayName: 'نوت كوين', decimals: 6 },
  WLDUSDT: { displayName: 'ورلدكوين', decimals: 3 },
  TIAUSDT: { displayName: 'سيليستيا', decimals: 3 },
  SEIUSDT: { displayName: 'سي', decimals: 4 },
  JUPUSDT: { displayName: 'جوبيتر', decimals: 4 },
  PYTHUSDT: { displayName: 'بايث', decimals: 4 },
  TRUMPUSDT: { displayName: 'ترامب', decimals: 3 },
};

export function inferPriceDecimals(price: number): number {
  if (!price || price <= 0) return 2;
  if (price < 0.0001) return 8;
  if (price < 0.01) return 6;
  if (price < 1) return 4;
  if (price < 20) return 3;
  return 2;
}

export function getAssetMeta(pair: AssetPair, referencePrice?: number): AssetMeta {
  const upper = pair.toUpperCase();
  const baseAsset =
    upper === 'XAUUSD' || upper === 'XAU/USD' ? 'XAU' : upper.replace(/USDT$/, '');
  const known = KNOWN_ASSET_NAMES[upper];

  if (known) {
    return {
      baseAsset,
      displayName: known.displayName,
      symbolLabel: known.symbolLabel ?? `${baseAsset}/USDT`,
      tradingViewSymbol: known.tradingViewSymbol ?? `BINANCE:${upper}`,
      isGold: Boolean(known.isGold),
      decimals: referencePrice
        ? Math.max(known.decimals, inferPriceDecimals(referencePrice))
        : known.decimals,
    };
  }

  return {
    baseAsset,
    displayName: baseAsset,
    symbolLabel: `${baseAsset}/USDT`,
    tradingViewSymbol: `BINANCE:${upper}`,
    isGold: false,
    decimals: referencePrice ? inferPriceDecimals(referencePrice) : 4,
  };
}

export function roundToDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function formatPrice(value: number, decimals = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Automatic Timeframe-Based Classification Engine:
 * - Fast execution frames (5m, 15m) -> SCALP (سكالبينج)
 * - Structural positional frames (1h, 4h, 1d) -> SWING (سوينغ)
 */
export function classifyTradingStyleByTimeframe(tf: Timeframe): TradingStyle {
  if (tf === '5m' || tf === '15m') return 'SCALP';
  return 'SWING';
}

export function classifySignalTypeByTimeframe(tf: Timeframe): SignalType {
  return classifyTradingStyleByTimeframe(tf) === 'SCALP' ? 'سكالبينج' : 'سوينغ';
}

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const emaArray: number[] = new Array(values.length);
  let ema = values[0];
  emaArray[0] = ema;

  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    emaArray[i] = ema;
  }
  return emaArray;
}

export function calculateRSISeries(closes: number[], period = 14): number[] {
  if (closes.length <= period) return closes.map(() => 50);
  const result: number[] = new Array(closes.length).fill(50);
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const currentGain = diff > 0 ? diff : 0;
    const currentLoss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + currentGain) / period;
    avgLoss = (avgLoss * (period - 1) + currentLoss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return result;
}

export function calculateRSI(closes: number[], period = 14): number {
  const series = calculateRSISeries(closes, period);
  return series[series.length - 1] ?? 50;
}

export function calculateStochRSI(
  closes: number[],
  rsiPeriod = 14,
  stochPeriod = 14
): { k: number; d: number } {
  const rsiSeries = calculateRSISeries(closes, rsiPeriod);
  if (rsiSeries.length < rsiPeriod + stochPeriod) {
    return { k: 50, d: 50 };
  }

  const rawK: number[] = [];
  for (let i = Math.max(rsiPeriod, rsiSeries.length - stochPeriod - 6); i < rsiSeries.length; i++) {
    const window = rsiSeries.slice(Math.max(0, i - stochPeriod + 1), i + 1);
    const minR = Math.min(...window);
    const maxR = Math.max(...window);
    const k = maxR - minR > 0 ? ((rsiSeries[i] - minR) / (maxR - minR)) * 100 : 50;
    rawK.push(k);
  }

  const lastK = rawK.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, rawK.length);
  const lastD = rawK.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, rawK.length);

  return {
    k: roundToDecimals(lastK, 1),
    d: roundToDecimals(lastD, 1),
  };
}

export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): { macdLine: number; macdSignal: number; macdHistogram: number; prevHistogram: number } {
  if (closes.length < slowPeriod + signalPeriod) {
    return { macdLine: 0, macdSignal: 0, macdHistogram: 0, prevHistogram: 0 };
  }
  const emaFast = calculateEMA(closes, fastPeriod);
  const emaSlow = calculateEMA(closes, slowPeriod);
  const macdSeries = closes.map((_, idx) => emaFast[idx] - emaSlow[idx]);
  const signalSeries = calculateEMA(macdSeries, signalPeriod);

  const last = macdSeries.length - 1;
  const prev = Math.max(0, last - 1);
  const macdLine = macdSeries[last];
  const macdSignal = signalSeries[last];
  const macdHistogram = macdLine - macdSignal;
  const prevHistogram = macdSeries[prev] - signalSeries[prev];

  return { macdLine, macdSignal, macdHistogram, prevHistogram };
}

export function calculateBollingerBands(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2
): { upper: number; middle: number; lower: number } {
  const slice = closes.slice(-period);
  if (slice.length === 0) return { upper: 0, middle: 0, lower: 0 };
  const middle = slice.reduce((acc, v) => acc + v, 0) / slice.length;
  const variance =
    slice.reduce((acc, v) => acc + Math.pow(v - middle, 2), 0) / slice.length;
  const stdDev = Math.sqrt(variance);
  return {
    upper: middle + stdDevMultiplier * stdDev,
    middle,
    lower: middle - stdDevMultiplier * stdDev,
  };
}

export function calculateATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      current.high - current.low,
      Math.abs(current.high - prevClose),
      Math.abs(current.low - prevClose)
    );
    trs.push(tr);
  }
  const recent = trs.slice(-period);
  return recent.reduce((acc, v) => acc + v, 0) / recent.length;
}

export function calculateSupertrend(
  candles: Candle[],
  period = 10,
  multiplier = 3.0
): { direction: 'BULLISH' | 'BEARISH'; level: number } {
  if (candles.length < period + 2) {
    const last = candles[candles.length - 1];
    return { direction: 'BULLISH', level: last?.close ?? 0 };
  }

  let finalUpper = 0;
  let finalLower = 0;
  let direction: 'BULLISH' | 'BEARISH' = 'BULLISH';

  for (let i = period; i < candles.length; i++) {
    const window = candles.slice(Math.max(0, i - period), i + 1);
    const atr = calculateATR(window, period) || candles[i].close * 0.003;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (i === period) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      direction = candles[i].close >= hl2 ? 'BULLISH' : 'BEARISH';
      continue;
    }

    const prevClose = candles[i - 1].close;
    finalUpper =
      basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
    finalLower =
      basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

    if (direction === 'BULLISH' && candles[i].close < finalLower) {
      direction = 'BEARISH';
    } else if (direction === 'BEARISH' && candles[i].close > finalUpper) {
      direction = 'BULLISH';
    }
  }

  return {
    direction,
    level: direction === 'BULLISH' ? finalLower : finalUpper,
  };
}

export function calculateADX(
  candles: Candle[],
  period = 14
): { adx: number; plusDI: number; minusDI: number } {
  if (candles.length < period * 2) {
    return { adx: 20, plusDI: 20, minusDI: 20 };
  }

  const plusDM: number[] = [];
  const minusDM: number[] = [];
  const trList: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);

    const prevClose = candles[i - 1].close;
    trList.push(
      Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - prevClose),
        Math.abs(candles[i].low - prevClose)
      )
    );
  }

  let smoothTR = trList.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlusDM = plusDM.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinusDM = minusDM.slice(0, period).reduce((a, b) => a + b, 0);

  const dxList: number[] = [];
  let lastPlusDI = 20;
  let lastMinusDI = 20;

  for (let i = period; i < trList.length; i++) {
    smoothTR = smoothTR - smoothTR / period + trList[i];
    smoothPlusDM = smoothPlusDM - smoothPlusDM / period + plusDM[i];
    smoothMinusDM = smoothMinusDM - smoothMinusDM / period + minusDM[i];

    if (smoothTR > 0) {
      lastPlusDI = (smoothPlusDM / smoothTR) * 100;
      lastMinusDI = (smoothMinusDM / smoothTR) * 100;
      const sumDI = lastPlusDI + lastMinusDI;
      if (sumDI > 0) {
        dxList.push((Math.abs(lastPlusDI - lastMinusDI) / sumDI) * 100);
      }
    }
  }

  const recentDX = dxList.slice(-period);
  const adx =
    recentDX.length > 0
      ? recentDX.reduce((a, b) => a + b, 0) / recentDX.length
      : 20;

  return {
    adx: roundToDecimals(adx, 1),
    plusDI: roundToDecimals(lastPlusDI, 1),
    minusDI: roundToDecimals(lastMinusDI, 1),
  };
}

export function calculateVWAP(candles: Candle[], windowSize = 36): number {
  const slice = candles.slice(-windowSize);
  if (slice.length === 0) return 0;
  let pvSum = 0;
  let vSum = 0;
  for (const c of slice) {
    const typicalPrice = (c.high + c.low + c.close) / 3;
    const rawVol = c.volume ?? 0;
    const vol = Number.isFinite(rawVol) && rawVol > 0 ? rawVol : 0;
    pvSum += typicalPrice * vol;
    vSum += vol;
  }
  return vSum > 0 ? pvSum / vSum : slice[slice.length - 1].close;
}

/**
 * Choppiness Index (14):
 * > 61.8 indicates sideways/choppy consolidation; < 38.2 indicates strong directional trend.
 */
export function calculateChoppinessIndex(candles: Candle[], period = 14): number {
  if (candles.length < period + 2) return 50;
  const slice = candles.slice(-(period + 1));
  let atrSum = 0;
  let maxHigh = -Infinity;
  let minLow = Infinity;

  for (let i = 1; i < slice.length; i++) {
    const curr = slice[i];
    const prevClose = slice[i - 1].close;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prevClose),
      Math.abs(curr.low - prevClose)
    );
    atrSum += tr;
    if (curr.high > maxHigh) maxHigh = curr.high;
    if (curr.low < minLow) minLow = curr.low;
  }

  const range = maxHigh - minLow;
  if (range <= 0 || atrSum <= 0) return 55;
  const chop = (100 * Math.log10(atrSum / range)) / Math.log10(period);
  return roundToDecimals(Math.min(95, Math.max(10, chop)), 1);
}

/**
 * On-Balance Volume (OBV) flow confirmation vs EMA of OBV.
 */
export function calculateOBVBias(
  candles: Candle[],
  lookback = 24
): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  if (candles.length < 10) return 'NEUTRAL';
  const slice = candles.slice(-Math.min(candles.length, lookback + 10));
  const obvSeries: number[] = [0];
  for (let i = 1; i < slice.length; i++) {
    const prevObv = obvSeries[i - 1];
    const vol = slice[i].volume ?? 0;
    const safeVol = Number.isFinite(vol) && vol > 0 ? vol : 0;
    if (slice[i].close > slice[i - 1].close) {
      obvSeries.push(prevObv + safeVol);
    } else if (slice[i].close < slice[i - 1].close) {
      obvSeries.push(prevObv - safeVol);
    } else {
      obvSeries.push(prevObv);
    }
  }
  const obvEma = calculateEMA(obvSeries, 10);
  const lastObv = obvSeries[obvSeries.length - 1];
  const lastEma = obvEma[obvEma.length - 1];
  const prevObv = obvSeries[Math.max(0, obvSeries.length - 4)];

  if (lastObv > lastEma && lastObv > prevObv) return 'BULLISH';
  if (lastObv < lastEma && lastObv < prevObv) return 'BEARISH';
  return 'NEUTRAL';
}

/**
 * Linear Regression Slope normalized as % per candle over lookback window.
 */
export function calculateLinearRegressionSlopePct(closes: number[], period = 20): number {
  const slice = closes.slice(-period);
  const n = slice.length;
  if (n < 5) return 0;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += slice[i];
    sumXY += i * slice[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0 || sumY === 0) return 0;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const meanPrice = sumY / n;
  return (slope / meanPrice) * 100;
}

/**
 * Bollinger-Keltner Volatility Squeeze Detection:
 * Detects institutional compression before directional expansion breakouts.
 */
export function calculateVolatilitySqueeze(
  candles: Candle[],
  ema20: number,
  atr14: number,
  bb: { upper: number; middle: number; lower: number }
): { isSqueezed: boolean; expandingBull: boolean; expandingBear: boolean } {
  if (candles.length < 25 || atr14 <= 0) {
    return { isSqueezed: false, expandingBull: false, expandingBear: false };
  }
  const kcUpper = ema20 + 1.5 * atr14;
  const kcLower = ema20 - 1.5 * atr14;
  const isSqueezed = bb.upper <= kcUpper * 1.002 && bb.lower >= kcLower * 0.998;

  const latest = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const expandingBull =
    latest.close > bb.middle &&
    latest.close > prev.high &&
    latest.close - latest.open > atr14 * 0.35;
  const expandingBear =
    latest.close < bb.middle &&
    latest.close < prev.low &&
    latest.open - latest.close > atr14 * 0.35;

  return { isSqueezed, expandingBull, expandingBear };
}

function detectMarketStructure(candles: Candle[], atr: number) {
  const lookback = candles.slice(-28, -1);
  const latest = candles[candles.length - 1];
  const prev = candles[candles.length - 2] ?? latest;
  const prev2 = candles[candles.length - 3] ?? prev;

  const swingLow = Math.min(...lookback.map((c) => c.low));
  const swingHigh = Math.max(...lookback.map((c) => c.high));

  // Liquidity sweep: wick pierced swing level and closed back inside
  const bullishSweep =
    (latest.low <= swingLow + atr * 0.18 && latest.close > swingLow) ||
    (prev.low <= swingLow + atr * 0.18 && latest.close > prev.high);

  const bearishSweep =
    (latest.high >= swingHigh - atr * 0.18 && latest.close < swingHigh) ||
    (prev.high >= swingHigh - atr * 0.18 && latest.close < prev.low);

  // Rejection pinbar / wick confirmation
  const body = Math.max(Math.abs(latest.close - latest.open), atr * 0.05);
  const lowerWick = Math.min(latest.open, latest.close) - latest.low;
  const upperWick = latest.high - Math.max(latest.open, latest.close);
  const bullishRejectionWick = lowerWick > body * 1.6 && latest.close >= latest.open;
  const bearishRejectionWick = upperWick > body * 1.6 && latest.close <= latest.open;

  // Fair Value Gap (FVG) institutional imbalance detection on last 5 candles
  let fvgDetected = 'لا توجد فجوة نشطة';
  let bullishFVG = false;
  let bearishFVG = false;
  for (let i = Math.max(2, candles.length - 5); i < candles.length; i++) {
    const c1 = candles[i - 2];
    const c3 = candles[i];
    if (c3.low > c1.high + atr * 0.1) {
      bullishFVG = true;
      fvgDetected = 'فجوة قيمة عادلة شرائية (Bullish FVG)';
    } else if (c3.high < c1.low - atr * 0.1) {
      bearishFVG = true;
      fvgDetected = 'فجوة قيمة عادلة بيعية (Bearish FVG)';
    }
  }
  void prev2;

  // Break of Structure (BOS)
  const midHigh = Math.max(...candles.slice(-14, -2).map((c) => c.high));
  const midLow = Math.min(...candles.slice(-14, -2).map((c) => c.low));
  const bullishBOS = latest.close > midHigh;
  const bearishBOS = latest.close < midLow;

  // Fibonacci Equilibrium / Discount-Premium evaluation
  const span = Math.max(0.000001, swingHigh - swingLow);
  const fibPos = (latest.close - swingLow) / span; // 0 = bottom, 1 = top
  let fibZone = 'منطقة التوازن (Equilibrium)';
  if (fibPos <= 0.382) fibZone = 'منطقة الخصم المؤسسية (Discount 0.618+)';
  else if (fibPos <= 0.5) fibZone = 'نصف النطاق الشرائي (Discount < 50%)';
  else if (fibPos >= 0.618) fibZone = 'منطقة العلاوة السعرية (Premium 0.618+)';
  else fibZone = 'نصف النطاق البيعي (Premium > 50%)';

  // Volume Surge Ratio vs 20-candle average
  const avgVol =
    candles.slice(-21, -1).reduce((acc, c) => acc + (c.volume ?? 0), 0) /
    Math.max(1, Math.min(20, candles.length - 1));
  const latestVol = latest.volume ?? 0;
  const volumeRatio = avgVol > 0 && latestVol > 0 ? latestVol / avgVol : 1;

  return {
    swingLow,
    swingHigh,
    bullishSweep,
    bearishSweep,
    bullishRejectionWick,
    bearishRejectionWick,
    bullishFVG,
    bearishFVG,
    fvgDetected,
    bullishBOS,
    bearishBOS,
    fibPos,
    fibZone,
    volumeRatio: roundToDecimals(volumeRatio, 2),
  };
}

export function computeTechnicalSnapshot(
  pair: AssetPair,
  timeframe: Timeframe,
  candles: Candle[]
): TechnicalSnapshot | null {
  if (!candles || candles.length < 25) return null;
  const closes = candles.map((c) => c.close);
  const lastCandle = candles[candles.length - 1];
  const price = lastCandle.close;
  const meta = getAssetMeta(pair, price);

  const ema20Arr = calculateEMA(closes, 20);
  const ema50Arr = calculateEMA(closes, 50);
  const ema200Arr = calculateEMA(closes, Math.min(200, closes.length));

  const ema20 = ema20Arr[ema20Arr.length - 1] ?? price;
  const ema50 = ema50Arr[ema50Arr.length - 1] ?? price;
  const ema200 = ema200Arr[ema200Arr.length - 1] ?? price;

  const rsi14 = calculateRSI(closes, 14);
  const stochRsi = calculateStochRSI(closes, 14, 14);
  const adxData = calculateADX(candles, 14);
  const chopIndex = calculateChoppinessIndex(candles, 14);
  const obvBias = calculateOBVBias(candles, 24);
  const vwap = calculateVWAP(candles, 36) || price;
  const macd = calculateMACD(closes, 12, 26, 9);
  const bb = calculateBollingerBands(closes, 20, 2);
  const atr14 = calculateATR(candles, 14) || price * 0.003;
  const supertrend = calculateSupertrend(candles, 10, 3.0);
  const structure = detectMarketStructure(candles, atr14);

  const recentWindow = candles.slice(-32);
  const supportLevel = Math.min(...recentWindow.map((c) => c.low));
  const resistanceLevel = Math.max(...recentWindow.map((c) => c.high));

  let trendBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (price > ema50 && ema20 > ema50) trendBias = 'BULLISH';
  else if (price < ema50 && ema20 < ema50) trendBias = 'BEARISH';

  const atrPct = (atr14 / price) * 100;
  const volatilityLabel = atrPct > 1.1 ? 'مرتفعة' : atrPct > 0.45 ? 'متوسطة' : 'منخفضة';

  let liquidityNote = 'توازن سيولة داخل النطاق السعري الحالي مع مراقبة تفاعل السعر مع VWAP.';
  if (chopIndex > 62 && adxData.adx < 19) {
    liquidityNote = `السوق في مرحلة تذبذب أفقي (CHOP ${chopIndex}) — يفضل الانتظار لحين كسر السيولة.`;
  } else if (structure.bullishSweep) {
    liquidityNote = 'سحب سيولة شرائية أسفل القاع المحوري وارتداد سريع يدعم الصعود.';
  } else if (structure.bearishSweep) {
    liquidityNote = 'تصيد سيولة فوق القمة القريبة مع ظهور ضغط بيعي واضح.';
  } else if (structure.bullishFVG) {
    liquidityNote = 'تشكل فجوة قيمة عادلة شرائية (FVG) مع تمركز الطلب المؤسسي.';
  } else if (structure.bearishFVG) {
    liquidityNote = 'تشكل فجوة قيمة عادلة بيعية (FVG) مع تفريغ سيولة عرضية.';
  } else if (price <= supportLevel + atr14 * 0.6) {
    liquidityNote = 'ارتكاز السعر قرب منطقة السيولة الشرائية ودعم القاع المحوري.';
  } else if (price >= resistanceLevel - atr14 * 0.6) {
    liquidityNote = 'اختبار سيولة العرض أعلى القمة القريبة مع ترقب تأكيد الكسر.';
  } else if (trendBias === 'BULLISH') {
    liquidityNote = `تمركز السيولة أعلى VWAP ومتوسط 50 مع اتجاه Supertrend صاعد و ADX (${adxData.adx}).`;
  } else if (trendBias === 'BEARISH') {
    liquidityNote = `سيطرة العرض أسفل VWAP ومتوسط 50 مع ضغط Supertrend هابط و ADX (${adxData.adx}).`;
  }

  return {
    pair,
    timeframe,
    price: roundToDecimals(price, meta.decimals),
    ema20: roundToDecimals(ema20, meta.decimals),
    ema50: roundToDecimals(ema50, meta.decimals),
    ema200: roundToDecimals(ema200, meta.decimals),
    rsi14: roundToDecimals(rsi14, 1),
    stochRsiK: stochRsi.k,
    adx14: adxData.adx,
    chopIndex,
    obvBias,
    fvgDetected: structure.fvgDetected,
    vwap: roundToDecimals(vwap, meta.decimals),
    volumeRatio: structure.volumeRatio,
    supertrendBias: supertrend.direction,
    supertrendLevel: roundToDecimals(supertrend.level, meta.decimals),
    fibZone: structure.fibZone,
    macdLine: roundToDecimals(macd.macdLine, meta.decimals),
    macdSignal: roundToDecimals(macd.macdSignal, meta.decimals),
    macdHistogram: roundToDecimals(macd.macdHistogram, meta.decimals),
    bbUpper: roundToDecimals(bb.upper, meta.decimals),
    bbMiddle: roundToDecimals(bb.middle, meta.decimals),
    bbLower: roundToDecimals(bb.lower, meta.decimals),
    atr14: roundToDecimals(atr14, meta.decimals),
    supportLevel: roundToDecimals(supportLevel, meta.decimals),
    resistanceLevel: roundToDecimals(resistanceLevel, meta.decimals),
    trendBias,
    liquidityNote,
    volatilityLabel,
  };
}

function buildInstitutionalRationale(
  direction: SignalDirection,
  tradingStyle: TradingStyle,
  isGold: boolean,
  snap: TechnicalSnapshot,
  htfBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL',
  factors: string[],
  decimals: number
): string {
  const assetTerm = isGold ? 'الذهب' : 'الأصل';
  const styleLabel = tradingStyle === 'SCALP' ? 'سكالبينج عالي الانتقائية' : 'صفقة سوينغ مؤسسية';
  const dirLabel = direction === 'BUY' ? 'توافق شرائي مؤسسي' : 'ضغط بيعي مؤسسي';
  const htfLabel =
    htfBias === 'BULLISH'
      ? 'مع تأكيد الاتجاه الصاعد على الإطار الأعلى'
      : htfBias === 'BEARISH'
      ? 'بالتناغم مع الاتجاه الهابط على الإطار الأعلى'
      : 'عند منطقة سيولة محورية';

  const topFactors = factors.slice(0, 3).join('، ');
  const keyLevel =
    direction === 'BUY'
      ? formatPrice(snap.supportLevel, decimals)
      : formatPrice(snap.resistanceLevel, decimals);

  return `${styleLabel}: ${dirLabel} لـ ${assetTerm} ${htfLabel} (${topFactors}) مع ارتكاز محوري حول ${keyLevel}.`;
}

export function generateConfluenceSignal(
  pair: AssetPair,
  timeframe: Timeframe,
  candles: Candle[],
  options: {
    tier: SignalTier;
    htfCandles?: Candle[];
    allowOnDemandFallback?: boolean;
  }
): TradingSignal | null {
  const snap = computeTechnicalSnapshot(pair, timeframe, candles);
  if (!snap) return null;

  // Automatic Timeframe-Based Classification
  const tradingStyle = classifyTradingStyleByTimeframe(timeframe);
  const signalType = classifySignalTypeByTimeframe(timeframe);

  const meta = getAssetMeta(pair, snap.price);
  const closes = candles.map((c) => c.close);
  const macd = calculateMACD(closes, 12, 26, 9);
  const stochRsi = calculateStochRSI(closes, 14, 14);
  const adxData = calculateADX(candles, 14);
  const chopIndex = snap.chopIndex ?? calculateChoppinessIndex(candles, 14);
  const obvBias = snap.obvBias ?? calculateOBVBias(candles, 24);
  const supertrend = calculateSupertrend(candles, 10, 3.0);
  const structure = detectMarketStructure(candles, snap.atr14);

  const bb = calculateBollingerBands(closes, 20, 2);
  const regSlopePct = calculateLinearRegressionSlopePct(closes, 20);
  const squeeze = calculateVolatilitySqueeze(candles, snap.ema20, snap.atr14, bb);
  const vwapZ = snap.atr14 > 0 ? (snap.price - snap.vwap) / snap.atr14 : 0;

  // Filter out low-quality choppy / sideways markets for live feed unless explicitly requested on-demand
  const isChoppyMarket = chopIndex > 62.5 && adxData.adx < 18.5;
  if (isChoppyMarket && !options.allowOnDemandFallback) {
    return null;
  }

  // Higher-Timeframe (HTF) institutional bias check
  let htfBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = snap.trendBias;
  if (options.htfCandles && options.htfCandles.length >= 25) {
    const htfSnap = computeTechnicalSnapshot(pair, timeframe, options.htfCandles);
    if (htfSnap) htfBias = htfSnap.trendBias;
  }

  let bullScore = 34;
  let bearScore = 34;
  const bullFactors: string[] = [];
  const bearFactors: string[] = [];

  // 1. EMA Ribbon Alignment (20 / 50 / 200)
  if (snap.price > snap.ema20 && snap.ema20 > snap.ema50) {
    bullScore += 11;
    bullFactors.push('ترتيب إيجابي للمتوسطات EMA 20 > 50');
  } else if (snap.price < snap.ema20 && snap.ema20 < snap.ema50) {
    bearScore += 11;
    bearFactors.push('ترتيب سلبي للمتوسطات EMA 20 < 50');
  } else {
    if (snap.price > snap.ema20) bullScore += 4;
    else bearScore += 4;
  }

  if (snap.price > snap.ema200) {
    bullScore += 7;
    bullFactors.push('تداول أعلى EMA 200 المؤسسي');
  } else {
    bearScore += 7;
    bearFactors.push('تداول أسفل EMA 200 المؤسسي');
  }

  // 2. Supertrend Dynamic Filter (ATR 10, 3.0)
  if (supertrend.direction === 'BULLISH') {
    bullScore += 9;
    bullFactors.push('مؤشر Supertrend في مسار صاعد');
  } else {
    bearScore += 9;
    bearFactors.push('مؤشر Supertrend في مسار هابط');
  }

  // 3. Higher-Timeframe Confluence (stronger weight + counter-trend penalty)
  if (htfBias === 'BULLISH') {
    bullScore += 12;
    bearScore -= 6;
    bullFactors.push('توافق الاتجاه مع الإطار الزمني الأعلى');
  } else if (htfBias === 'BEARISH') {
    bearScore += 12;
    bullScore -= 6;
    bearFactors.push('توافق الهبوط مع الإطار الزمني الأعلى');
  }

  // 4. VWAP Fair Value Positioning + Z-Score Stretch Guard
  if (snap.price >= snap.vwap) {
    bullScore += 5;
    bullFactors.push('تمركز أعلى متوسط السيولة VWAP');
  } else {
    bearScore += 5;
    bearFactors.push('ضغط بيعي أسفل VWAP');
  }

  // 5. Linear Regression Slope + ADX Trend Strength + Choppiness Confirmation
  if (regSlopePct > 0.03) {
    bullScore += 5;
    bullFactors.push('ميل انحدار خطي صاعد متماسك');
  } else if (regSlopePct < -0.03) {
    bearScore += 5;
    bearFactors.push('ميل انحدار خطي هابط واضح');
  }

  if (adxData.adx >= 22) {
    if (adxData.plusDI > adxData.minusDI) {
      bullScore += 8;
      bullFactors.push(`قوة اتجاه صاعد ADX (${adxData.adx})`);
    } else if (adxData.minusDI > adxData.plusDI) {
      bearScore += 8;
      bearFactors.push(`قوة اتجاه هابط ADX (${adxData.adx})`);
    }
  }
  if (chopIndex <= 42) {
    if (bullScore >= bearScore) {
      bullScore += 5;
      bullFactors.push(`اتجاه نقي منخفض التذبذب (CHOP ${chopIndex})`);
    } else {
      bearScore += 5;
      bearFactors.push(`زخم اتجاهي متماسك (CHOP ${chopIndex})`);
    }
  }

  // 6. Bollinger/Keltner Volatility Squeeze Breakout
  if (squeeze.isSqueezed && squeeze.expandingBull) {
    bullScore += 7;
    bullFactors.push('انفجار سعري من ضغط تذبذب Squeeze');
  } else if (squeeze.isSqueezed && squeeze.expandingBear) {
    bearScore += 7;
    bearFactors.push('انفجار هبوطي من ضغط تذبذب Squeeze');
  }

  // 7. OBV Institutional Volume Flow Confirmation
  if (obvBias === 'BULLISH') {
    bullScore += 7;
    bullFactors.push('تدفق سيولة شرائية تراكمية OBV');
  } else if (obvBias === 'BEARISH') {
    bearScore += 7;
    bearFactors.push('تدفق تصريفي مؤكد على OBV');
  }

  // 8. StochRSI Precision Timing (K/D Cross & Extremes)
  if (stochRsi.k <= 28 && stochRsi.k >= stochRsi.d) {
    bullScore += 7;
    bullFactors.push(`تقاطع شرائي على StochRSI (${stochRsi.k})`);
  } else if (stochRsi.k >= 72 && stochRsi.k <= stochRsi.d) {
    bearScore += 7;
    bearFactors.push(`تقاطع بيعي على StochRSI (${stochRsi.k})`);
  }

  // 9. Liquidity Sweep / FVG / Rejection Wick / BOS + Fibonacci Discount/Premium
  if (structure.bullishSweep) {
    bullScore += 9;
    bullFactors.push('سحب سيولة وارتداد من القاع');
  } else if (structure.bullishBOS) {
    bullScore += 6;
    bullFactors.push('كسر هيكل سعري صاعد BOS');
  }

  if (structure.bearishSweep) {
    bearScore += 9;
    bearFactors.push('رفض سيولة أعلى القمة');
  } else if (structure.bearishBOS) {
    bearScore += 6;
    bearFactors.push('كسر هيكل سعري هابط BOS');
  }

  if (structure.bullishFVG) {
    bullScore += 5;
    bullFactors.push('فجوة قيمة عادلة شرائية FVG');
  } else if (structure.bearishFVG) {
    bearScore += 5;
    bearFactors.push('فجوة قيمة عادلة بيعية FVG');
  }

  if (structure.bullishRejectionWick) {
    bullScore += 4;
    bullFactors.push('ذيل رفض شرائي عند الدعم');
  } else if (structure.bearishRejectionWick) {
    bearScore += 4;
    bearFactors.push('ذيل رفض بيعي عند المقاومة');
  }

  if (structure.fibPos <= 0.42) {
    bullScore += 5;
    bullFactors.push('تمركز في منطقة الخصم الشرائية (Discount)');
  } else if (structure.fibPos >= 0.58) {
    bearScore += 5;
    bearFactors.push('تمركز في منطقة العلاوة البيعية (Premium)');
  }

  // 10. RSI Momentum + MACD Histogram Acceleration + Volume Surge
  if (snap.rsi14 <= 36) {
    bullScore += 7;
    bullFactors.push(`تشبع بيعي على RSI (${snap.rsi14})`);
  } else if (snap.rsi14 >= 64) {
    bearScore += 7;
    bearFactors.push(`تشبع شرائي على RSI (${snap.rsi14})`);
  } else if (snap.rsi14 >= 53) {
    bullScore += 4;
  } else if (snap.rsi14 <= 47) {
    bearScore += 4;
  }

  if (macd.macdHistogram > 0 && macd.macdHistogram > macd.prevHistogram) {
    bullScore += 6;
    bullFactors.push('تسارع إيجابي في MACD');
  } else if (macd.macdHistogram < 0 && macd.macdHistogram < macd.prevHistogram) {
    bearScore += 6;
    bearFactors.push('تسارع سلبي في MACD');
  }

  if (structure.volumeRatio >= 1.25) {
    if (bullScore >= bearScore) {
      bullScore += 6;
      bullFactors.push(`زخم سيولة مرتفع (${structure.volumeRatio}x)`);
    } else {
      bearScore += 6;
      bearFactors.push(`تدفق سيولة بيعية (${structure.volumeRatio}x)`);
    }
  }

  // Alignment synergy bonus when HTF + Supertrend + OBV + EMA20/50 confirm direction
  if (
    htfBias === 'BULLISH' &&
    supertrend.direction === 'BULLISH' &&
    snap.ema20 >= snap.ema50 &&
    obvBias === 'BULLISH'
  ) {
    bullScore += 6;
  } else if (
    htfBias === 'BEARISH' &&
    supertrend.direction === 'BEARISH' &&
    snap.ema20 <= snap.ema50 &&
    obvBias === 'BEARISH'
  ) {
    bearScore += 6;
  }

  const direction: SignalDirection = bullScore >= bearScore ? 'BUY' : 'SELL';
  const rawScore = direction === 'BUY' ? bullScore : bearScore;
  const edgeGap = Math.abs(bullScore - bearScore);
  const activeFactors = direction === 'BUY' ? bullFactors : bearFactors;

  // Reject weak, ambiguous, or severely overextended setups in the live desk
  const isSeverelyStretched =
    (direction === 'BUY' && vwapZ > 2.65) || (direction === 'SELL' && vwapZ < -2.65);
  if (
    !options.allowOnDemandFallback &&
    (rawScore < 70 || edgeGap < 10 || activeFactors.length < 3 || isSeverelyStretched)
  ) {
    return null;
  }

  const confluenceScore = Math.min(98, Math.max(58, Math.round(rawScore)));

  // Calibrate Institutional Entry Zone (Decisive READY_ENTRY at equilibrium vs clean PULLBACK PENDING_ORDER)
  const minAtrFloor = tradingStyle === 'SCALP' ? snap.price * 0.0018 : snap.price * 0.004;
  const atr = Math.max(snap.atr14, minAtrFloor);
  const fairValue = snap.ema20 * 0.55 + snap.vwap * 0.45;
  const zoneSpread = tradingStyle === 'SCALP' ? atr * 0.22 : atr * 0.32;

  let entryMid = roundToDecimals(snap.price * 0.72 + fairValue * 0.28, meta.decimals);
  if (direction === 'BUY' && snap.price - fairValue > atr * 0.6) {
    // Extended upward: place decisive limit order at institutional pullback zone (at least 0.95 ATR below live price)
    entryMid = Math.min(fairValue, snap.price - atr * 0.95);
    activeFactors.push('أمر معلق مضبوط عند إعادة اختبار EMA20 / VWAP');
  } else if (direction === 'SELL' && fairValue - snap.price > atr * 0.6) {
    // Extended downward: place decisive limit order at supply pullback zone (at least 0.95 ATR above live price)
    entryMid = Math.max(fairValue, snap.price + atr * 0.95);
    activeFactors.push('أمر بيعي معلق عند منطقة العرض EMA20 / VWAP');
  }

  const baseAtrStop = tradingStyle === 'SCALP' ? atr * 1.28 : atr * 1.72;
  const maxAtrStop = tradingStyle === 'SCALP' ? atr * 2.3 : atr * 2.75;
  const structuralStopDist =
    direction === 'BUY'
      ? Math.max(baseAtrStop, Math.min(maxAtrStop, Math.abs(entryMid - structure.swingLow) + atr * 0.35))
      : Math.max(baseAtrStop, Math.min(maxAtrStop, Math.abs(structure.swingHigh - entryMid) + atr * 0.35));

  const slDist = structuralStopDist;
  const entryMin = roundToDecimals(entryMid - zoneSpread, meta.decimals);
  const entryMax = roundToDecimals(entryMid + zoneSpread, meta.decimals);

  // Institutional minimum Risk/Reward discipline >= 1:2.3
  const rrTarget =
    tradingStyle === 'SWING'
      ? confluenceScore >= 88
        ? 3.8
        : 3.1
      : confluenceScore >= 88
      ? 2.9
      : 2.4;

  const stopLoss =
    direction === 'BUY'
      ? roundToDecimals(entryMid - slDist, meta.decimals)
      : roundToDecimals(entryMid + slDist, meta.decimals);

  const tp1Mult = tradingStyle === 'SCALP' ? 1.2 : 1.35;
  const tp2Mult = tradingStyle === 'SCALP' ? 2.0 : 2.35;

  const tp1 =
    direction === 'BUY'
      ? roundToDecimals(entryMid + slDist * tp1Mult, meta.decimals)
      : roundToDecimals(entryMid - slDist * tp1Mult, meta.decimals);

  const tp2 =
    direction === 'BUY'
      ? roundToDecimals(entryMid + slDist * tp2Mult, meta.decimals)
      : roundToDecimals(entryMid - slDist * tp2Mult, meta.decimals);

  const tp3 =
    direction === 'BUY'
      ? roundToDecimals(entryMid + slDist * rrTarget, meta.decimals)
      : roundToDecimals(entryMid - slDist * rrTarget, meta.decimals);

  const lastCandleTime = candles[candles.length - 1]?.time ?? Date.now();

  return {
    id: `sig-${options.tier}-${tradingStyle}-${pair}-${timeframe}`,
    pair,
    displayName: meta.displayName,
    symbolLabel: meta.symbolLabel,
    isGold: meta.isGold,
    tier: options.tier,
    tradingStyle,
    direction,
    signalType,
    timeframe,
    entryMin,
    entryMax,
    entryMid: roundToDecimals(entryMid, meta.decimals),
    tp1,
    tp2,
    tp3,
    stopLoss,
    riskReward: `1:${rrTarget.toFixed(1)}`,
    riskRewardNumeric: rrTarget,
    confluenceScore,
    confluenceFactors: activeFactors,
    htfBias,
    adx: adxData.adx,
    chopIndex,
    obvBias,
    fvgDetected: structure.fvgDetected,
    volumeRatio: structure.volumeRatio,
    vwap: snap.vwap,
    stochRsiK: stochRsi.k,
    supertrendBias: supertrend.direction,
    supertrendLevel: snap.supertrendLevel,
    fibZone: structure.fibZone,
    rationale: buildInstitutionalRationale(
      direction,
      tradingStyle,
      meta.isGold,
      snap,
      htfBias,
      activeFactors,
      meta.decimals
    ),
    indicators: {
      rsi: snap.rsi14,
      ema20: snap.ema20,
      ema50: snap.ema50,
      ema200: snap.ema200,
      emaTrend:
        snap.ema20 > snap.ema50
          ? 'تقاطع إيجابي (EMA 20 > 50)'
          : 'تقاطع سلبي (EMA 20 < 50)',
      macdLine: snap.macdLine,
      macdSignal: snap.macdSignal,
      macdHistogram: snap.macdHistogram,
      macdState:
        macd.macdHistogram >= 0 ? 'زخم إيجابي أعلى الصفر' : 'ضغط بيعي أسفل الصفر',
      bbUpper: snap.bbUpper,
      bbLower: snap.bbLower,
      atr: snap.atr14,
      supportLevel: snap.supportLevel,
      resistanceLevel: snap.resistanceLevel,
    },
    status: 'ACTIVE',
    createdAt: lastCandleTime,
  };
}

export function evaluateSignalStatus(
  signal: TradingSignal,
  livePrice: number
): TradingSignal {
  if (!Number.isFinite(livePrice) || livePrice <= 0) {
    return signal;
  }
  if (signal.status === 'TP3_HIT' || signal.status === 'SL_HIT') {
    return signal;
  }

  const entryFilled =
    Boolean(signal.hasEntered) ||
    signal.status === 'TP1_HIT' ||
    signal.status === 'TP2_HIT';

  // Require price to visit [entryMin, entryMax] before any TP or SL counts
  if (!entryFilled) {
    if (livePrice >= signal.entryMin && livePrice <= signal.entryMax) {
      return {
        ...signal,
        hasEntered: true,
        enteredAt: Date.now(),
      };
    }
    return signal;
  }

  const computeResultVal = (isWin: boolean, targetRef: number): number => {
    const diff = Math.abs(targetRef - signal.entryMid);
    return signal.isGold
      ? roundToDecimals((isWin ? 1 : -1) * diff * 10, 0)
      : roundToDecimals((((isWin ? 1 : -1) * diff) / signal.entryMid) * 100, 2);
  };

  // Check Stop Loss on ACTIVE, TP1_HIT, or TP2_HIT (so SL after TP1/TP2 is properly recorded)
  const isSlHit =
    signal.direction === 'BUY'
      ? livePrice <= signal.stopLoss
      : livePrice >= signal.stopLoss;

  if (isSlHit) {
    const hadPartialTp = signal.status === 'TP1_HIT' || signal.status === 'TP2_HIT';
    const highestTpReached =
      signal.status === 'TP2_HIT'
        ? 'TP2'
        : signal.status === 'TP1_HIT'
        ? 'TP1'
        : signal.highestTpReached;
    return {
      ...signal,
      hasEntered: true,
      status: 'SL_HIT',
      slAfterTp1: hadPartialTp ? true : signal.slAfterTp1,
      highestTpReached,
      closedAt: Date.now(),
      resultPipsOrPct: computeResultVal(false, signal.stopLoss),
    };
  }

  let nextStatus: SignalStatus = signal.status;
  if (signal.direction === 'BUY') {
    if (livePrice >= signal.tp3) nextStatus = 'TP3_HIT';
    else if (livePrice >= signal.tp2 && nextStatus !== 'TP2_HIT') nextStatus = 'TP2_HIT';
    else if (livePrice >= signal.tp1 && nextStatus === 'ACTIVE') nextStatus = 'TP1_HIT';
  } else {
    if (livePrice <= signal.tp3) nextStatus = 'TP3_HIT';
    else if (livePrice <= signal.tp2 && nextStatus !== 'TP2_HIT') nextStatus = 'TP2_HIT';
    else if (livePrice <= signal.tp1 && nextStatus === 'ACTIVE') nextStatus = 'TP1_HIT';
  }

  if (nextStatus !== signal.status) {
    const targetRef =
      nextStatus === 'TP3_HIT'
        ? signal.tp3
        : nextStatus === 'TP2_HIT'
        ? signal.tp2
        : signal.tp1;
    const highestTpReached =
      nextStatus === 'TP2_HIT'
        ? 'TP2'
        : nextStatus === 'TP1_HIT'
        ? 'TP1'
        : signal.highestTpReached;

    return {
      ...signal,
      hasEntered: true,
      status: nextStatus,
      highestTpReached,
      closedAt: nextStatus === 'TP3_HIT' ? Date.now() : signal.closedAt,
      resultPipsOrPct: computeResultVal(true, targetRef),
    };
  }

  if (!signal.hasEntered) {
    return { ...signal, hasEntered: true };
  }

  return signal;
}

export interface TradeClassification {
  readiness: TradeReadiness;
  readinessLabel: 'صالحة للدخول' | 'أمر معلق' | 'منتهية';
  readinessReason: string;
  strength: TradeStrength;
  strengthLabel: 'قوية' | 'ضعيفة';
  distanceToEntryPct: number;
}

interface ReadinessLatchEntry {
  readiness: 'READY_ENTRY' | 'PENDING_ORDER';
  entryMid: number;
  createdAt: number;
  changedAt: number;
}

const readinessLatchMap = new Map<string, ReadinessLatchEntry>();
const READINESS_MIN_DWELL_MS = 12_000;

export function getTradeClassification(
  signal: TradingSignal,
  livePrice?: number
): TradeClassification {
  const current = livePrice ?? signal.entryMid;
  const strength: TradeStrength = signal.confluenceScore >= 82 ? 'STRONG' : 'WEAK';
  const strengthLabel = strength === 'STRONG' ? 'قوية' : 'ضعيفة';

  const distanceToEntryPct =
    signal.entryMid > 0
      ? roundToDecimals(((current - signal.entryMid) / signal.entryMid) * 100, 2)
      : 0;

  if (
    signal.status === 'TP1_HIT' ||
    signal.status === 'TP2_HIT' ||
    signal.status === 'TP3_HIT' ||
    signal.status === 'SL_HIT'
  ) {
    readinessLatchMap.delete(signal.id);
    return {
      readiness: 'EXPIRED',
      readinessLabel: 'منتهية',
      readinessReason:
        signal.status === 'SL_HIT'
          ? 'تم ضرب وقف الخسارة وإغلاق الصفقة.'
          : 'تحققت الأهداف وانتهت صلاحية الدخول.',
      strength,
      strengthLabel,
      distanceToEntryPct,
    };
  }

  const zoneSpan = Math.abs(signal.entryMax - signal.entryMin);
  const atrRef =
    signal.indicators?.atr && signal.indicators.atr > 0
      ? signal.indicators.atr
      : signal.entryMid * 0.003;

  // Tighter entry trigger vs wide exit deadband prevents noisy tick flip-flopping
  const enterBuffer = Math.max(zoneSpan * 0.65, atrRef * 0.38, signal.entryMid * 0.0025);
  const exitBuffer = Math.max(enterBuffer * 2.45, atrRef * 0.95, signal.entryMid * 0.0065);

  const isInsideEnterZone =
    current >= signal.entryMin - enterBuffer && current <= signal.entryMax + enterBuffer;
  const isInsideExitBand =
    current >= signal.entryMin - exitBuffer && current <= signal.entryMax + exitBuffer;

  // Also keep READY_ENTRY steady if price is advancing mildly in favorable TP1 direction (up to 45% to TP1)
  const tp1Span = Math.abs(signal.tp1 - signal.entryMid);
  const isModerateFavorableAdvance =
    tp1Span > 0 &&
    (signal.direction === 'BUY'
      ? current >= signal.entryMin - enterBuffer && current <= signal.entryMid + tp1Span * 0.45
      : current <= signal.entryMax + enterBuffer && current >= signal.entryMid - tp1Span * 0.45);

  const now = Date.now();
  const prevLatch = readinessLatchMap.get(signal.id);
  const sameSignalInstance =
    prevLatch &&
    prevLatch.entryMid === signal.entryMid &&
    prevLatch.createdAt === signal.createdAt;

  let resolvedReadiness: 'READY_ENTRY' | 'PENDING_ORDER';

  if (!sameSignalInstance) {
    resolvedReadiness = isInsideEnterZone ? 'READY_ENTRY' : 'PENDING_ORDER';
    readinessLatchMap.set(signal.id, {
      readiness: resolvedReadiness,
      entryMid: signal.entryMid,
      createdAt: signal.createdAt,
      changedAt: now,
    });
  } else {
    const elapsed = now - prevLatch.changedAt;
    if (prevLatch.readiness === 'READY_ENTRY') {
      // Remain READY_ENTRY inside wide hysteresis exit band or favorable early advance
      if (isInsideExitBand || isModerateFavorableAdvance || elapsed < READINESS_MIN_DWELL_MS) {
        resolvedReadiness = 'READY_ENTRY';
      } else {
        resolvedReadiness = 'PENDING_ORDER';
        readinessLatchMap.set(signal.id, {
          readiness: 'PENDING_ORDER',
          entryMid: signal.entryMid,
          createdAt: signal.createdAt,
          changedAt: now,
        });
      }
    } else {
      // Currently PENDING_ORDER: only promote to READY_ENTRY when firmly inside enter band after dwell
      if (isInsideEnterZone && elapsed >= 6_000) {
        resolvedReadiness = 'READY_ENTRY';
        readinessLatchMap.set(signal.id, {
          readiness: 'READY_ENTRY',
          entryMid: signal.entryMid,
          createdAt: signal.createdAt,
          changedAt: now,
        });
      } else {
        resolvedReadiness = 'PENDING_ORDER';
      }
    }
  }

  if (resolvedReadiness === 'READY_ENTRY') {
    return {
      readiness: 'READY_ENTRY',
      readinessLabel: 'صالحة للدخول',
      readinessReason: 'السعر متمركز داخل منطقة الدخول المعتمدة.',
      strength,
      strengthLabel,
      distanceToEntryPct,
    };
  }

  return {
    readiness: 'PENDING_ORDER',
    readinessLabel: 'أمر معلق',
    readinessReason:
      signal.direction === 'BUY'
        ? current > signal.entryMax + enterBuffer
          ? 'السعر أعلى منطقة الدخول — بانتظار التراجع.'
          : 'بانتظار ارتداد السعر لتفعيل أمر الشراء المعلق.'
        : current < signal.entryMin - enterBuffer
        ? 'السعر أسفل منطقة الدخول — بانتظار التصحيح.'
        : 'بانتظار صعود السعر لتفعيل أمر البيع المعلق.',
    strength,
    strengthLabel,
    distanceToEntryPct,
  };
}


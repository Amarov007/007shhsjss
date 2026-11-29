import { generateConfluenceSignal, evaluateSignalStatus } from '../src/services/quantEngine.ts';
import type { Candle, TradingSignal } from '../src/types/trading.ts';

/**
 * Pure TypeScript offline backtest harness.
 * Evaluates quantEngine signals with ZERO look-ahead bias, realistic fee + slippage costs,
 * conservative bar-level execution ordering, and chronological In-Sample / Out-of-Sample split.
 *
 * IMPORTANT: Operates strictly on a deterministic offline synthetic OHLCV dataset.
 * Results measure behavior on the synthetic fixture only and do not constitute
 * historical market validation or future profitability claims.
 */

interface BacktestTrade {
  entryBar: number;
  exitBar: number;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  exitPrice: number;
  outcome: 'TP3_HIT' | 'TP2_HIT' | 'TP1_HIT' | 'SL_HIT' | 'OPEN_END';
  slAfterTp1: boolean;
  netR: number;
  netReturnPct: number;
}

interface BacktestSummary {
  splitName: string;
  barsEvaluated: number;
  signalsGenerated: number;
  filledTrades: number;
  unfilledSignals: number;
  wins: number;
  losses: number;
  slAfterTp1Count: number;
  winRatePct: number;
  profitFactor: number;
  expectancyR: number;
  maxDrawdownPct: number;
  totalReturnPct: number;
}

function buildDeterministicSyntheticSeries(totalBars = 340): Candle[] {
  const startMs = Date.UTC(2025, 0, 1, 0, 0, 0);
  const hourMs = 3_600_000;
  const candles: Candle[] = [];
  let price = 2640;

  for (let i = 0; i < totalBars; i += 1) {
    // Alternating macro legs + pullbacks so quantEngine detects varied market regimes
    const cycle = Math.sin(i / 14) * 5.2 + Math.cos(i / 6.5) * 2.4;
    const microWave = ((i % 7) - 3) * 0.45;
    const drift = Math.sin(i / 45) * 1.1;
    const delta = cycle * 0.38 + microWave + drift;

    const open = Number(price.toFixed(2));
    const close = Number(Math.max(2400, open + delta).toFixed(2));
    const body = Math.abs(close - open);
    const wickUp = Number((1.4 + ((i * 17) % 10) * 0.28 + body * 0.35).toFixed(2));
    const wickDown = Number((1.4 + ((i * 23) % 10) * 0.28 + body * 0.35).toFixed(2));
    const high = Number((Math.max(open, close) + wickUp).toFixed(2));
    const low = Number((Math.min(open, close) - wickDown).toFixed(2));
    const volume = Number((1200 + ((i * 131) % 900) + body * 85).toFixed(2));

    candles.push({
      time: startMs + i * hourMs,
      open,
      high,
      low,
      close,
      volume,
    });
    price = close;
  }

  return candles;
}

function runSplitBacktest(params: {
  splitName: string;
  allCandles: Candle[];
  startIdx: number;
  endIdx: number;
  feeBpsPerSide: number;
  slippageBpsPerSide: number;
  riskPerTradePct: number;
}): BacktestSummary {
  const {
    splitName,
    allCandles,
    startIdx,
    endIdx,
    feeBpsPerSide,
    slippageBpsPerSide,
    riskPerTradePct,
  } = params;

  let signalsGenerated = 0;
  let unfilledSignals = 0;
  const trades: BacktestTrade[] = [];

  let i = startIdx;
  while (i < endIdx - 2) {
    // Strict zero-lookahead prefix: only candles [0..i] are visible at decision bar i
    const visiblePrefix = allCandles.slice(0, i + 1);
    const signal = generateConfluenceSignal('XAUUSD', '1h', visiblePrefix, {
      tier: 'VIP',
      allowOnDemandFallback: true,
    });

    if (!signal) {
      i += 1;
      continue;
    }
    signalsGenerated += 1;

    let tracked: TradingSignal = { ...signal };
    let filled = false;
    let entryBar = -1;
    let exitBar = -1;
    let exitPrice = tracked.entryMid;

    // Max holding horizon of 28 bars after generation
    const horizon = Math.min(endIdx, i + 28);
    for (let j = i + 1; j <= horizon; j += 1) {
      const bar = allCandles[j];
      // Conservative intrabar tick path:
      // BUY checks low first (adverse excursion) before close/high
      // SELL checks high first (adverse excursion) before close/low
      const priceSequence =
        tracked.direction === 'BUY'
          ? [bar.open, bar.low, bar.close, bar.high]
          : [bar.open, bar.high, bar.close, bar.low];

      for (const px of priceSequence) {
        const beforeEntered = Boolean(tracked.hasEntered);
        tracked = evaluateSignalStatus(tracked, px);
        if (!beforeEntered && tracked.hasEntered) {
          filled = true;
          entryBar = j;
        }
        if (tracked.status === 'SL_HIT') {
          exitBar = j;
          exitPrice = tracked.stopLoss;
          break;
        }
        if (tracked.status === 'TP3_HIT') {
          exitBar = j;
          exitPrice = tracked.tp3;
          break;
        }
      }

      if (tracked.status === 'SL_HIT' || tracked.status === 'TP3_HIT') {
        break;
      }
    }

    if (!filled) {
      unfilledSignals += 1;
      i += 1;
      continue;
    }

    if (exitBar === -1) {
      exitBar = horizon;
      exitPrice = allCandles[horizon].close;
    }

    // Apply entry + exit slippage & round-trip exchange/CFD spread-fee cost
    const slipRate = slippageBpsPerSide / 10_000;
    const feeRate = (feeBpsPerSide * 2) / 10_000;

    const effectiveEntry =
      tracked.direction === 'BUY'
        ? tracked.entryMid * (1 + slipRate)
        : tracked.entryMid * (1 - slipRate);
    const effectiveExit =
      tracked.direction === 'BUY'
        ? exitPrice * (1 - slipRate)
        : exitPrice * (1 + slipRate);

    const stopDistance = Math.max(0.01, Math.abs(tracked.entryMid - tracked.stopLoss));
    const rawSignedMove =
      tracked.direction === 'BUY'
        ? effectiveExit - effectiveEntry
        : effectiveEntry - effectiveExit;
    const feeInPrice = tracked.entryMid * feeRate;
    const netSignedMove = rawSignedMove - feeInPrice;
    const netR = Number((netSignedMove / stopDistance).toFixed(3));
    const netReturnPct = Number((netR * riskPerTradePct).toFixed(3));

    const outcome =
      tracked.status === 'SL_HIT'
        ? 'SL_HIT'
        : tracked.status === 'TP3_HIT'
        ? 'TP3_HIT'
        : tracked.status === 'TP2_HIT'
        ? 'TP2_HIT'
        : tracked.status === 'TP1_HIT'
        ? 'TP1_HIT'
        : 'OPEN_END';

    trades.push({
      entryBar,
      exitBar,
      direction: tracked.direction,
      entryPrice: Number(effectiveEntry.toFixed(2)),
      exitPrice: Number(effectiveExit.toFixed(2)),
      outcome,
      slAfterTp1: Boolean(tracked.slAfterTp1),
      netR,
      netReturnPct,
    });

    // Advance past trade exit so positions do not overlap unrealistically
    i = Math.max(i + 1, exitBar + 1);
  }

  let equity = 100;
  let peakEquity = 100;
  let maxDrawdownPct = 0;
  let grossProfitR = 0;
  let grossLossR = 0;
  let wins = 0;
  let losses = 0;
  let slAfterTp1Count = 0;

  for (const t of trades) {
    if (t.netR > 0) {
      wins += 1;
      grossProfitR += t.netR;
    } else {
      losses += 1;
      grossLossR += Math.abs(t.netR);
    }
    if (t.slAfterTp1) slAfterTp1Count += 1;

    equity = equity * (1 + t.netReturnPct / 100);
    if (equity > peakEquity) peakEquity = equity;
    const dd = ((peakEquity - equity) / peakEquity) * 100;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  const filledTrades = trades.length;
  const winRatePct =
    filledTrades > 0 ? Number(((wins / filledTrades) * 100).toFixed(2)) : 0;
  const profitFactor =
    grossLossR > 0
      ? Number((grossProfitR / grossLossR).toFixed(2))
      : grossProfitR > 0
      ? 999
      : 0;
  const expectancyR =
    filledTrades > 0
      ? Number(((grossProfitR - grossLossR) / filledTrades).toFixed(3))
      : 0;

  return {
    splitName,
    barsEvaluated: endIdx - startIdx + 1,
    signalsGenerated,
    filledTrades,
    unfilledSignals,
    wins,
    losses,
    slAfterTp1Count,
    winRatePct,
    profitFactor,
    expectancyR,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    totalReturnPct: Number((equity - 100).toFixed(2)),
  };
}

function main() {
  const allCandles = buildDeterministicSyntheticSeries(340);
  const splitBoundary = Math.floor(allCandles.length * 0.6); // 60% IS, 40% OOS
  const warmupBars = 85;

  const inSample = runSplitBacktest({
    splitName: 'In-Sample (Synthetic 60%)',
    allCandles,
    startIdx: warmupBars,
    endIdx: splitBoundary - 1,
    feeBpsPerSide: 2,
    slippageBpsPerSide: 3,
    riskPerTradePct: 1.0,
  });

  const outOfSample = runSplitBacktest({
    splitName: 'Out-of-Sample (Synthetic 40%)',
    allCandles,
    startIdx: splitBoundary,
    endIdx: allCandles.length - 1,
    feeBpsPerSide: 2,
    slippageBpsPerSide: 3,
    riskPerTradePct: 1.0,
  });

  console.log('=== Alliance-strategy Quant Engine Offline Synthetic Backtest ===');
  console.log('Costs: fee=2 bps/side, slippage=3 bps/side, riskPerTrade=1.0%');
  console.log('NOTE: Offline deterministic SYNTHETIC OHLCV fixture only (no historical edge claimed).');
  console.table([inSample, outOfSample]);
}

main();

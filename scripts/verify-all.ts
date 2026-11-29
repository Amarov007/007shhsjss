import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import type { TradingSignal } from '../src/types/trading.ts';
import { evaluateSignalStatus } from '../src/services/quantEngine.ts';
import { aggregateBars4h } from '../server-gold.ts';
import { createAuthService, validateBootSecurityConfig } from '../server-auth.ts';
import { createServerApp, reconcileWalletBalance } from '../server.ts';

function makeSyntheticSignal(overrides: Partial<TradingSignal> = {}): TradingSignal {
  return {
    id: 'test-sig-1',
    pair: 'XAUUSD',
    displayName: 'الذهب',
    symbolLabel: 'XAU/USD',
    isGold: true,
    tier: 'FREE',
    tradingStyle: 'SCALP',
    direction: 'BUY',
    signalType: 'سكالبينج',
    timeframe: '15m',
    entryMin: 2650,
    entryMax: 2652,
    entryMid: 2651,
    tp1: 2660,
    tp2: 2670,
    tp3: 2680,
    stopLoss: 2640,
    riskReward: '1:2.6',
    riskRewardNumeric: 2.6,
    confluenceScore: 84,
    rationale: 'Test synthetic signal',
    indicators: {
      rsi: 55,
      ema20: 2650,
      ema50: 2645,
      ema200: 2630,
      emaTrend: 'Bullish',
      macdLine: 1.2,
      macdSignal: 0.8,
      macdHistogram: 0.4,
      macdState: 'Positive',
      bbUpper: 2665,
      bbLower: 2640,
      atr: 6,
      supportLevel: 2642,
      resistanceLevel: 2662,
    },
    status: 'ACTIVE',
    createdAt: Date.now(),
    ...overrides,
  };
}

async function httpJson<T = Record<string, unknown>>(
  baseUrl: string,
  routePath: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${routePath}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  return { status: res.status, data: parsed as T };
}

function makeBscUsdtTransferLog(params: {
  contract?: string;
  fromAddr?: string;
  toAddr: string;
  amountWei: bigint;
}) {
  const paddedFrom = `0x${'0'.repeat(24)}${(params.fromAddr ?? '0x1111111111111111111111111111111111111111')
    .replace(/^0x/i, '')
    .toLowerCase()}`;
  const paddedTo = `0x${'0'.repeat(24)}${params.toAddr.replace(/^0x/i, '').toLowerCase()}`;
  const hexValue = `0x${params.amountWei.toString(16).padStart(64, '0')}`;
  return {
    address: params.contract ?? '0x55d398326f99059ff775485246999027b3197955',
    topics: [
      '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
      paddedFrom,
      paddedTo,
    ],
    data: hexValue,
  };
}

async function runTests() {
  const results: string[] = [];
  const pass = (name: string) => {
    results.push(`PASS: ${name}`);
    console.log(`PASS: ${name}`);
  };

  // ---------------- 1. evaluateSignalStatus Synthetic Price Paths ----------------
  {
    const buySig = makeSyntheticSignal({ direction: 'BUY' });
    // Pre-fill jump to TP1 & SL must be ignored until price enters [2650, 2652]
    const beforeFillTp = evaluateSignalStatus(buySig, 2662);
    assert.equal(beforeFillTp.status, 'ACTIVE');
    assert.ok(!beforeFillTp.hasEntered);

    const beforeFillSl = evaluateSignalStatus(buySig, 2635);
    assert.equal(beforeFillSl.status, 'ACTIVE');
    assert.ok(!beforeFillSl.hasEntered);

    // Fill -> TP1 -> SL should record SL_HIT + slAfterTp1=true + negative result
    const filledBuy = evaluateSignalStatus(buySig, 2651);
    assert.equal(filledBuy.hasEntered, true);
    assert.equal(filledBuy.status, 'ACTIVE');

    const buyTp1 = evaluateSignalStatus(filledBuy, 2661);
    assert.equal(buyTp1.status, 'TP1_HIT');
    assert.equal(buyTp1.highestTpReached, 'TP1');

    const buySlAfterTp1 = evaluateSignalStatus(buyTp1, 2639);
    assert.equal(buySlAfterTp1.status, 'SL_HIT');
    assert.equal(buySlAfterTp1.slAfterTp1, true);
    assert.equal(buySlAfterTp1.highestTpReached, 'TP1');
    assert.ok((buySlAfterTp1.resultPipsOrPct ?? 0) < 0);

    // Full TP3 BUY win
    const buyTp3 = evaluateSignalStatus(buyTp1, 2681);
    assert.equal(buyTp3.status, 'TP3_HIT');
    assert.ok((buyTp3.resultPipsOrPct ?? 0) > 0);

    // SELL pre-fill & SL after TP2
    const sellSig = makeSyntheticSignal({
      id: 'test-sig-sell',
      pair: 'BTCUSDT',
      isGold: false,
      direction: 'SELL',
      entryMin: 100,
      entryMax: 102,
      entryMid: 101,
      tp1: 96,
      tp2: 92,
      tp3: 88,
      stopLoss: 105,
    });
    const sellUnfilled = evaluateSignalStatus(sellSig, 90);
    assert.equal(sellUnfilled.status, 'ACTIVE');
    assert.ok(!sellUnfilled.hasEntered);

    const sellFilled = evaluateSignalStatus(sellSig, 101);
    assert.equal(sellFilled.hasEntered, true);
    const sellTp2 = evaluateSignalStatus(sellFilled, 91.5);
    assert.equal(sellTp2.status, 'TP2_HIT');
    assert.equal(sellTp2.highestTpReached, 'TP2');

    const sellSlAfterTp2 = evaluateSignalStatus(sellTp2, 105.5);
    assert.equal(sellSlAfterTp2.status, 'SL_HIT');
    assert.equal(sellSlAfterTp2.slAfterTp1, true);
    assert.equal(sellSlAfterTp2.highestTpReached, 'TP2');
    assert.ok((sellSlAfterTp2.resultPipsOrPct ?? 0) < 0);

    pass('evaluateSignalStatus synthetic price paths (entry-fill guard + SL-after-TP1/TP2 + TP3 win)');
  }

  // ---------------- 2. Gold Volume Null Integrity ----------------
  {
    const barsWithNullVol = aggregateBars4h([
      { time: 1000, open: 2650, high: 2655, low: 2648, close: 2652, volume: null },
      { time: 2000, open: 2652, high: 2658, low: 2651, close: 2657, volume: null },
      { time: 3000, open: 2657, high: 2660, low: 2654, close: 2655, volume: null },
      { time: 4000, open: 2655, high: 2659, low: 2650, close: 2658, volume: null },
    ]);
    assert.equal(barsWithNullVol.length, 1);
    assert.equal(barsWithNullVol[0].volume, null);

    const barsWithNums = aggregateBars4h([
      { time: 1000, open: 10, high: 12, low: 9, close: 11, volume: 120 },
      { time: 2000, open: 11, high: 13, low: 10, close: 12, volume: 80 },
    ]);
    assert.equal(barsWithNums[0].volume, 200);
    pass('server-gold aggregateBars4h preserves null volumes and sums real positive volumes');
  }

  // ---------------- 3. Session Secret Boot Rules ----------------
  {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.SESSION_SECRET;
      assert.doesNotThrow(() => validateBootSecurityConfig());

      process.env.SESSION_SECRET = 'too-short-12';
      assert.throws(() => validateBootSecurityConfig(), /SESSION_SECRET/);

      process.env.SESSION_SECRET = 'valid-production-session-secret-2026';
      assert.doesNotThrow(() => validateBootSecurityConfig());

      process.env.NODE_ENV = 'test';
      pass('Session secret boot rules enforce >=16 char explicit secret & safe ephemeral fallback');
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  }

  // ---------------- 4. Full HTTP + SQLite Integration Suite ----------------
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alliance-verify-'));
  const prevAdminEmails = process.env.ADMIN_EMAILS;
  const prevAdminPassword = process.env.ADMIN_PASSWORD;
  const prevSessionSecret = process.env.SESSION_SECRET;
  const prevNodeEnv = process.env.NODE_ENV;

  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'integration-test-session-secret-2026';
  process.env.ADMIN_EMAILS = 'admin-verify@alliance.local';
  process.env.ADMIN_PASSWORD = 'AdminStrongPassword!2026';

  const depositAddr = '0x73442b9da0b66c8da431c6cb174f4a7e980f7b95';
  type MockReceipt = {
    receipt: {
      transactionHash?: string;
      blockNumber?: string;
      status?: string;
      from?: string;
      to?: string;
      logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
    } | null;
    latestBlockNumber: number | null;
    rpcEndpoint: string;
  };
  const receiptRegistry = new Map<string, MockReceipt>();

  const primary = await createServerApp({
    dbPath: path.join(tmpDir, 'primary.db'),
    checkRateLimitFn: () => ({ allowed: true, retryAfterSec: 0 }),
    fetchBscReceiptFn: async (txHash: string) => {
      return (
        receiptRegistry.get(txHash.toLowerCase()) ?? {
          receipt: null,
          latestBlockNumber: 1000,
          rpcEndpoint: 'https://mock-bsc.local',
        }
      );
    },
    enableServerVipSignals: false,
    minConfirmations: 12,
    depositWalletAddress: depositAddr,
  });

  const server = http.createServer(primary.app);
  primary.attachWebSocket(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${addr.port}`;

  try {
    // Register User A & User B, Login Admin
    const regA = await httpJson<{
      success: boolean;
      token: string;
      user: { id: string; uid: string; walletBalanceUsd: number };
    }>(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'User A', email: 'usera@example.com', password: 'StrongUserA!123' },
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);
    assert.match(regA.data.user.uid, /^\d{8,10}$/);
    const tokenA = regA.data.token;
    const userAId = regA.data.user.id;
    const userAUid = regA.data.user.uid;

    const regB = await httpJson<{ success: boolean; token: string; user: { id: string; uid: string } }>(
      baseUrl,
      '/api/auth/register',
      {
        method: 'POST',
        body: { name: 'User B', email: 'userb@example.com', password: 'StrongUserB!123' },
      }
    );
    assert.equal(regB.status, 201);
    assert.match(regB.data.user.uid, /^\d{8,10}$/);
    const tokenB = regB.data.token;
    const userBId = regB.data.user.id;
    const userBUid = regB.data.user.uid;

    const loginAdmin = await httpJson<{
      success: boolean;
      token: string;
      user: { id: string; uid: string; isAdmin: boolean };
    }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin-verify@alliance.local', password: 'AdminStrongPassword!2026' },
    });
    assert.equal(loginAdmin.status, 200);
    assert.equal(loginAdmin.data.user.isAdmin, true);
    assert.match(loginAdmin.data.user.uid, /^\d{8,10}$/);
    assert.equal(new Set([userAUid, userBUid, loginAdmin.data.user.uid]).size, 3);
    const adminToken = loginAdmin.data.token;

    const meCheckA = await httpJson<{ success: boolean; user: { id: string; uid: string } }>(
      baseUrl,
      '/api/auth/me',
      { token: tokenA }
    );
    assert.equal(meCheckA.status, 200);
    assert.equal(meCheckA.data.user.uid, userAUid);

    // 4a. Telegram Synthetic Registration Block
    const tgBlocked = await httpJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Fake TG',
        email: 'tg_999111@telegram.alliance-strategy.app',
        password: 'StrongPassword!123',
      },
    });
    assert.equal(tgBlocked.status, 403);
    pass('Telegram synthetic domain registration blocked with HTTP 403');

    // 4b. AuthZ checks (unauth vs user vs other user vs admin)
    assert.equal((await httpJson(baseUrl, '/api/admin/users')).status, 401);
    assert.equal((await httpJson(baseUrl, '/api/admin/users', { token: tokenA })).status, 403);
    assert.equal((await httpJson(baseUrl, `/api/deposits/${userBId}`, { token: tokenA })).status, 403);
    assert.equal((await httpJson(baseUrl, `/api/deposits/${userAId}`, { token: tokenA })).status, 200);
    assert.equal((await httpJson(baseUrl, '/api/admin/withdrawals', { token: tokenA })).status, 403);
    assert.equal((await httpJson(baseUrl, '/api/admin/users', { token: adminToken })).status, 200);
    assert.equal((await httpJson(baseUrl, '/api/admin/withdrawals', { token: adminToken })).status, 200);
    pass('AuthZ enforces authentication, prevents cross-user IDOR, and locks admin routes');

    // 4c. BSC Deposit Verification Cases
    const badHash = await httpJson(baseUrl, '/api/verify-deposit', {
      method: 'POST',
      token: tokenA,
      body: { txHash: 'not-a-valid-hash' },
    });
    assert.equal(badHash.status, 400);

    const hashMissingIntent = `0x${'a'.repeat(64)}`;
    const noIntentRes = await httpJson(baseUrl, '/api/verify-deposit', {
      method: 'POST',
      token: tokenA,
      body: { txHash: hashMissingIntent },
    });
    assert.equal(noIntentRes.status, 422);

    // Create Open Deposit Intent for User A ($100 base)
    const intent1Res = await httpJson<{
      success: boolean;
      intent: { id: string; exactAmountUsd: number; exactAmountWei: string };
    }>(baseUrl, '/api/deposit-intent', {
      method: 'POST',
      token: tokenA,
      body: { baseAmountUsd: 100 },
    });
    assert.equal(intent1Res.status, 201);
    const exactUsd1 = intent1Res.data.intent.exactAmountUsd;
    const exactWei1 = BigInt(Math.round(exactUsd1 * 10000)) * 10n ** 14n;

    // Receipt null -> 404
    const hashNotFound = `0x${'b'.repeat(64)}`;
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashNotFound },
        })
      ).status,
      404
    );

    // Failed tx (status 0x0) -> 422
    const hashFailed = `0x${'c'.repeat(64)}`;
    receiptRegistry.set(hashFailed, {
      receipt: { transactionHash: hashFailed, blockNumber: '0x64', status: '0x0', logs: [] },
      latestBlockNumber: 200,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashFailed },
        })
      ).status,
      422
    );

    // Insufficient confirmations (5 < 12) -> 409
    const hashLowConf = `0x${'d'.repeat(64)}`;
    receiptRegistry.set(hashLowConf, {
      receipt: {
        transactionHash: hashLowConf,
        blockNumber: '0x64', // 100
        status: '0x1',
        logs: [makeBscUsdtTransferLog({ toAddr: depositAddr, amountWei: exactWei1 })],
      },
      latestBlockNumber: 104, // 5 confirmations
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashLowConf },
        })
      ).status,
      409
    );

    // Wrong token contract -> 422
    const hashWrongContract = `0x${'e'.repeat(64)}`;
    receiptRegistry.set(hashWrongContract, {
      receipt: {
        transactionHash: hashWrongContract,
        blockNumber: '0x64',
        status: '0x1',
        logs: [
          makeBscUsdtTransferLog({
            contract: '0x9999999999999999999999999999999999999999',
            toAddr: depositAddr,
            amountWei: exactWei1,
          }),
        ],
      },
      latestBlockNumber: 200,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashWrongContract },
        })
      ).status,
      422
    );

    // Wrong recipient -> 422
    const hashWrongRecipient = `0x${'f'.repeat(64)}`;
    receiptRegistry.set(hashWrongRecipient, {
      receipt: {
        transactionHash: hashWrongRecipient,
        blockNumber: '0x64',
        status: '0x1',
        logs: [
          makeBscUsdtTransferLog({
            toAddr: '0x2222222222222222222222222222222222222222',
            amountWei: exactWei1,
          }),
        ],
      },
      latestBlockNumber: 200,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashWrongRecipient },
        })
      ).status,
      422
    );

    // Mismatched amount -> 422
    const hashWrongAmount = `0x${'1'.repeat(64)}`;
    receiptRegistry.set(hashWrongAmount, {
      receipt: {
        transactionHash: hashWrongAmount,
        blockNumber: '0x64',
        status: '0x1',
        logs: [
          makeBscUsdtTransferLog({
            toAddr: depositAddr,
            amountWei: exactWei1 - 10_000_000_000_000_000n,
          }),
        ],
      },
      latestBlockNumber: 200,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashWrongAmount },
        })
      ).status,
      422
    );

    // Valid exact deposit (12+ confirmations) -> 200 + replay -> 409
    const hashValid1 = `0x${'2'.repeat(64)}`;
    receiptRegistry.set(hashValid1, {
      receipt: {
        transactionHash: hashValid1,
        blockNumber: '0x64', // 100
        status: '0x1',
        logs: [makeBscUsdtTransferLog({ toAddr: depositAddr, amountWei: exactWei1 })],
      },
      latestBlockNumber: 111, // 12 confirmations
      rpcEndpoint: 'https://mock-bsc.local',
    });
    const okDeposit = await httpJson<{ success: boolean; newBalanceUsd: number }>(
      baseUrl,
      '/api/verify-deposit',
      {
        method: 'POST',
        token: tokenA,
        body: { txHash: hashValid1 },
      }
    );
    assert.equal(okDeposit.status, 200);
    assert.equal(okDeposit.data.newBalanceUsd, exactUsd1);

    const replaySeq = await httpJson(baseUrl, '/api/verify-deposit', {
      method: 'POST',
      token: tokenA,
      body: { txHash: hashValid1 },
    });
    assert.equal(replaySeq.status, 409);

    // Concurrent duplicate replay on fresh intent
    const intent2Res = await httpJson<{
      success: boolean;
      intent: { id: string; exactAmountUsd: number; exactAmountWei: string };
    }>(baseUrl, '/api/deposit-intent', {
      method: 'POST',
      token: tokenA,
      body: { baseAmountUsd: 100 },
    });
    assert.equal(intent2Res.status, 201);
    const exactUsd2 = intent2Res.data.intent.exactAmountUsd;
    const exactWei2 = BigInt(Math.round(exactUsd2 * 10000)) * 10n ** 14n;
    const hashValid2 = `0x${'3'.repeat(64)}`;
    receiptRegistry.set(hashValid2, {
      receipt: {
        transactionHash: hashValid2,
        blockNumber: '0x64',
        status: '0x1',
        logs: [makeBscUsdtTransferLog({ toAddr: depositAddr, amountWei: exactWei2 })],
      },
      latestBlockNumber: 150,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    const concurrentReplays = await Promise.all(
      Array.from({ length: 5 }, () =>
        httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashValid2 },
        })
      )
    );
    assert.equal(concurrentReplays.filter((r) => r.status === 200).length, 1);
    const depRowCount = (
      primary.db
        .prepare('SELECT COUNT(*) AS cnt FROM deposits WHERE tx_hash = ?')
        .get(hashValid2) as { cnt: number }
    ).cnt;
    assert.equal(depRowCount, 1);
    pass('BSC deposit verification (all negative edge cases + exact credit + concurrent replay safety)');

    // 4d. Concurrent purchase + /api/wallet/debit (no negative balance)
    const fundedTotalA = Math.round((exactUsd1 + exactUsd2) * 10000) / 10000;
    const buyVipA = await httpJson<{ success: boolean; user: { walletBalanceUsd: number } }>(
      baseUrl,
      '/api/subscriptions/purchase',
      {
        method: 'POST',
        token: tokenA,
        body: { planId: 'vip_monthly' },
      }
    );
    assert.equal(buyVipA.status, 200);
    const concurrentDebits = await Promise.all(
      Array.from({ length: 10 }, () =>
        httpJson<{ success: boolean; debited: boolean; balanceUsd: number }>(
          baseUrl,
          '/api/wallet/debit',
          {
            method: 'POST',
            token: tokenA,
            body: { amountUsd: 30, reason: 'Concurrent race test' },
          }
        )
      )
    );
    const succeededDebits = concurrentDebits.filter((r) => r.status === 200 && r.data.debited === true).length;
    const declinedDebits = concurrentDebits.filter((r) => r.status === 200 && r.data.debited === false).length;
    const remainingCapacity = fundedTotalA - 59;
    assert.equal(succeededDebits, Math.floor(remainingCapacity / 30));
    assert.equal(succeededDebits + declinedDebits, 10);
    const meA = await httpJson<{ success: boolean; user: { walletBalanceUsd: number } }>(
      baseUrl,
      '/api/auth/me',
      { token: tokenA }
    );
    assert.ok(meA.data.user.walletBalanceUsd >= 0);
    pass('Concurrent subscription purchase & wallet debits never drive balance negative');

    // 4e. Subscription Tier Rules
    // Active VIP user A cannot downgrade to Pro -> 409
    const downgradeTry = await httpJson(baseUrl, '/api/subscriptions/purchase', {
      method: 'POST',
      token: tokenA,
      body: { planId: 'pro_monthly' },
    });
    assert.equal(downgradeTry.status, 409);

    // Same-tier renewal extends expiry (+30d)
    const meABeforeRenew = await httpJson<{ user: { subscriptionExpiresAt: number } }>(
      baseUrl,
      '/api/auth/me',
      { token: tokenA }
    );
    // Top up User A again to renew VIP monthly
    const intentA3 = await httpJson<{ intent: { exactAmountUsd: number } }>(
      baseUrl,
      '/api/deposit-intent',
      { method: 'POST', token: tokenA, body: { baseAmountUsd: 60 } }
    );
    assert.equal(intentA3.status, 201);
    const hashValidA3 = `0x${'4'.repeat(64)}`;
    receiptRegistry.set(hashValidA3, {
      receipt: {
        transactionHash: hashValidA3,
        blockNumber: '0x64',
        status: '0x1',
        logs: [makeBscUsdtTransferLog({ toAddr: depositAddr, amountWei: BigInt(Math.round(intentA3.data.intent.exactAmountUsd * 10000)) * 10n ** 14n })],
      },
      latestBlockNumber: 150,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenA,
          body: { txHash: hashValidA3 },
        })
      ).status,
      200
    );
    const renewVipA = await httpJson<{ user: { subscriptionExpiresAt: number } }>(
      baseUrl,
      '/api/subscriptions/purchase',
      { method: 'POST', token: tokenA, body: { planId: 'vip_monthly' } }
    );
    assert.equal(renewVipA.status, 200);
    assert.ok(
      renewVipA.data.user.subscriptionExpiresAt - meABeforeRenew.data.user.subscriptionExpiresAt >=
        29 * 24 * 60 * 60 * 1000
    );

    // Fund User B with $200, buy Pro (30d), upgrade to VIP (30d) -> expiry reset from now (not ~60d)
    const intentB1 = await httpJson<{ intent: { exactAmountUsd: number } }>(
      baseUrl,
      '/api/deposit-intent',
      { method: 'POST', token: tokenB, body: { baseAmountUsd: 200 } }
    );
    assert.equal(intentB1.status, 201);
    const hashValidB1 = `0x${'5'.repeat(64)}`;
    receiptRegistry.set(hashValidB1, {
      receipt: {
        transactionHash: hashValidB1,
        blockNumber: '0x64',
        status: '0x1',
        logs: [makeBscUsdtTransferLog({ toAddr: depositAddr, amountWei: BigInt(Math.round(intentB1.data.intent.exactAmountUsd * 10000)) * 10n ** 14n })],
      },
      latestBlockNumber: 150,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenB,
          body: { txHash: hashValidB1 },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await httpJson(baseUrl, '/api/subscriptions/purchase', {
          method: 'POST',
          token: tokenB,
          body: { planId: 'pro_monthly' },
        })
      ).status,
      200
    );
    const upgradeNow = Date.now();
    const upgradeB = await httpJson<{
      user: { planId: string; hasVipAccess: boolean; subscriptionExpiresAt: number };
    }>(baseUrl, '/api/subscriptions/purchase', {
      method: 'POST',
      token: tokenB,
      body: { planId: 'vip_monthly' },
    });
    assert.equal(upgradeB.status, 200);
    assert.equal(upgradeB.data.user.planId, 'vip_monthly');
    assert.equal(upgradeB.data.user.hasVipAccess, true);
    const thirtyOneDaysMs = 31 * 24 * 60 * 60 * 1000;
    assert.ok(upgradeB.data.user.subscriptionExpiresAt - upgradeNow < thirtyOneDaysMs);

    // Expired subscription revokes access
    primary.db
      .prepare('UPDATE subscriptions SET expires_at = ? WHERE user_id = ?')
      .run(Date.now() - 5000, userBId);
    const meBExpired = await httpJson<{
      user: { subscriptionStatus: string; effectiveRole: string; hasProAccess: boolean; hasVipAccess: boolean };
    }>(baseUrl, '/api/auth/me', { token: tokenB });
    assert.equal(meBExpired.status, 200);
    assert.equal(meBExpired.data.user.subscriptionStatus, 'expired');
    assert.equal(meBExpired.data.user.effectiveRole, 'free');
    assert.equal(meBExpired.data.user.hasProAccess, false);
    assert.equal(meBExpired.data.user.hasVipAccess, false);
    pass('Subscription tier rules (downgrade blocked, Pro->VIP resets expiry, same-tier extends, expired revokes access)');

    // 4f. Withdrawal Hold / Approve / Reject Flows
    const wdOverMax = await httpJson(baseUrl, '/api/withdrawals', {
      method: 'POST',
      token: tokenB,
      body: {
        amountUsd: 99999,
        walletAddress: '0x2222222222222222222222222222222222222222',
      },
    });
    assert.equal(wdOverMax.status, 400);

    const wdTooMuch = await httpJson(baseUrl, '/api/withdrawals', {
      method: 'POST',
      token: tokenB,
      body: {
        amountUsd: 5000,
        walletAddress: '0x2222222222222222222222222222222222222222',
      },
    });
    assert.equal(wdTooMuch.status, 402);

    const meBBeforeWd = (
      await httpJson<{ user: { walletBalanceUsd: number } }>(baseUrl, '/api/auth/me', { token: tokenB })
    ).data.user.walletBalanceUsd;

    const createWd1 = await httpJson<{ withdrawal: { id: string; status: string }; balanceUsd: number }>(
      baseUrl,
      '/api/withdrawals',
      {
        method: 'POST',
        token: tokenB,
        body: {
          amountUsd: 25,
          walletAddress: '0x2222222222222222222222222222222222222222',
        },
      }
    );
    assert.equal(createWd1.status, 201);
    assert.equal(createWd1.data.withdrawal.status, 'pending');
    assert.equal(Math.round((meBBeforeWd - createWd1.data.balanceUsd) * 100) / 100, 25);

    // Concurrent admin review on same pending withdrawal -> 1 succeeds, 1 conflicts (409)
    const concurrentReviews = await Promise.all([
      httpJson(baseUrl, `/api/admin/withdrawals/${createWd1.data.withdrawal.id}/review`, {
        method: 'POST',
        token: adminToken,
        body: { decision: 'rejected' },
      }),
      httpJson(baseUrl, `/api/admin/withdrawals/${createWd1.data.withdrawal.id}/review`, {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approved' },
      }),
    ]);
    assert.equal(concurrentReviews.filter((r) => r.status === 200).length, 1);
    assert.equal(concurrentReviews.filter((r) => r.status === 409).length, 1);

    // Ensure deterministic rejection + refund check on a fresh withdrawal
    const meBBeforeReject = (
      await httpJson<{ user: { walletBalanceUsd: number } }>(baseUrl, '/api/auth/me', { token: tokenB })
    ).data.user.walletBalanceUsd;
    assert.ok(meBBeforeReject >= 40);
    const wdRejectReq = await httpJson<{ withdrawal: { id: string } }>(
      baseUrl,
      '/api/withdrawals',
      {
        method: 'POST',
        token: tokenB,
        body: {
          amountUsd: 20,
          walletAddress: '0x2222222222222222222222222222222222222222',
        },
      }
    );
    assert.equal(wdRejectReq.status, 201);
    const rejectRes = await httpJson<{ status: string }>(
      baseUrl,
      `/api/admin/withdrawals/${wdRejectReq.data.withdrawal.id}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { decision: 'rejected' },
      }
    );
    assert.equal(rejectRes.status, 200);
    const meBAfterReject = (
      await httpJson<{ user: { walletBalanceUsd: number } }>(baseUrl, '/api/auth/me', { token: tokenB })
    ).data.user.walletBalanceUsd;
    assert.equal(meBAfterReject, meBBeforeReject);

    // Approve flow increments total_withdrawn_usd
    const wdApproveReq = await httpJson<{ withdrawal: { id: string } }>(
      baseUrl,
      '/api/withdrawals',
      {
        method: 'POST',
        token: tokenB,
        body: {
          amountUsd: 20,
          walletAddress: '0x2222222222222222222222222222222222222222',
        },
      }
    );
    assert.equal(wdApproveReq.status, 201);
    const approveRes = await httpJson<{ status: string }>(
      baseUrl,
      `/api/admin/withdrawals/${wdApproveReq.data.withdrawal.id}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approved' },
      }
    );
    assert.equal(approveRes.status, 200);
    const meBAfterApprove = (
      await httpJson<{ user: { totalWithdrawnUsd: number } }>(baseUrl, '/api/auth/me', { token: tokenB })
    ).data.user.totalWithdrawnUsd;
    assert.ok(meBAfterApprove >= 20);
    pass('Withdrawal hold, concurrent review 409 lock, rejection refund, and approval ledger flows');

    // 4g. Ledger-vs-Balance Reconciliation
    const recA = reconcileWalletBalance(primary.db, userAId);
    const recB = reconcileWalletBalance(primary.db, userBId);
    assert.equal(recA.reconciled, true, `User A diff: ${recA.diffUsd}`);
    assert.equal(recB.reconciled, true, `User B diff: ${recB.diffUsd}`);
    pass('Ledger-vs-balance reconciliation matches exactly for all mutated accounts');

    // 4h. VIP Signals Endpoint Feature Flag (Default OFF -> 503; ON -> 401/403/200)
    const vipOff = await httpJson(baseUrl, '/api/signals/vip', { token: tokenA });
    assert.equal(vipOff.status, 503);

    // 4i. Meme Stats EXPIRED loss tracking
    const now = Date.now();
    const insertMemeSig = primary.db.prepare(`
      INSERT INTO meme_signals (
        id, token_address, pair_address, symbol, name, logo_url, price_usd,
        entry_min, entry_max, tp1, tp2, tp3, stop_loss, risk_reward,
        suggested_size_pct, risk_score, risk_badge, status, rationale,
        is_early_launch, source, created_at, expires_at, closed_at, pnl_pct
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'Test', 0, 'auto', ?, ?, ?, ?)
    `);
    insertMemeSig.run(
      'ms-win-1', 'addr1', 'pair1', 'WIN1', 'Win Token', 1.2,
      1.0, 1.05, 1.2, 1.4, 1.8, 0.85, '1:2.5', 30, 'منخفضة نسبياً', 'TP2_HIT', now - 10000, now + 10000, now - 1000, 36
    );
    insertMemeSig.run(
      'ms-sl-1', 'addr2', 'pair2', 'LOSS1', 'SL Token', 0.8,
      1.0, 1.05, 1.2, 1.4, 1.8, 0.85, '1:2.5', 45, 'متوسطة', 'SL_HIT', now - 10000, now + 10000, now - 1000, -20
    );
    insertMemeSig.run(
      'ms-exp-1', 'addr3', 'pair3', 'EXP1', 'Expired Token', 0.9,
      1.0, 1.05, 1.2, 1.4, 1.8, 0.85, '1:2.5', 55, 'مرتفعة', 'EXPIRED', now - 10000, now - 2000, now - 2000, -10
    );

    const memeStatsRes = await httpJson<{
      success: boolean;
      stats: {
        winsCount: number;
        slLossesCount: number;
        expiredCount: number;
        lossesCount: number;
        decidedCount: number;
        winRatePct: number;
      };
    }>(baseUrl, '/api/memes/stats');
    assert.equal(memeStatsRes.status, 200);
    assert.equal(memeStatsRes.data.stats.winsCount, 1);
    assert.equal(memeStatsRes.data.stats.slLossesCount, 1);
    assert.equal(memeStatsRes.data.stats.expiredCount, 1);
    assert.equal(memeStatsRes.data.stats.lossesCount, 2);
    assert.equal(memeStatsRes.data.stats.decidedCount, 3);
    assert.equal(memeStatsRes.data.stats.winRatePct, 33.3);
    pass('Meme track record stats count EXPIRED signals inside lossesCount & separate expiredCount');

    // Also verify VIP Flag ON auth gating against a second instance sharing same tmp DB
    const vipOn = await createServerApp({
      dbPath: path.join(tmpDir, 'primary.db'),
      checkRateLimitFn: () => ({ allowed: true, retryAfterSec: 0 }),
      enableServerVipSignals: true,
    });
    const srvVip = http.createServer(vipOn.app);
    await new Promise<void>((resolve) => srvVip.listen(0, '127.0.0.1', () => resolve()));
    const vipAddr = srvVip.address();
    assert.ok(vipAddr && typeof vipAddr === 'object');
    const vipUrl = `http://127.0.0.1:${vipAddr.port}`;
    try {
      assert.equal((await httpJson(vipUrl, '/api/signals/vip')).status, 401);
      assert.equal((await httpJson(vipUrl, '/api/signals/vip', { token: tokenB })).status, 403);
      assert.equal((await httpJson(vipUrl, '/api/signals/vip', { token: tokenA })).status, 200);
      assert.equal((await httpJson(vipUrl, '/api/signals/vip', { token: adminToken })).status, 200);
      pass('Server VIP signals gating (/api/signals/vip): default OFF=503; flag ON enforces 401/403/200');
    } finally {
      await new Promise<void>((resolve) => srvVip.close(() => resolve()));
      vipOn.close();
    }

    // 4j. Admin Subscription Plan Pricing & Purchase Consistency
    const plansPublic = await httpJson<{
      success: boolean;
      plans: Array<{ planId: string; priceUsd: number; isActive: boolean }>;
    }>(baseUrl, '/api/plans');
    assert.equal(plansPublic.status, 200);
    assert.equal(plansPublic.data.plans.length, 5);

    // Non-admin blocked (401/403)
    assert.equal(
      (
        await httpJson(baseUrl, '/api/admin/plans', {
          method: 'PUT',
          body: { plans: [{ planId: 'vip_monthly', priceUsd: 75 }] },
        })
      ).status,
      401
    );
    assert.equal(
      (
        await httpJson(baseUrl, '/api/admin/plans', {
          method: 'PUT',
          token: tokenA,
          body: { plans: [{ planId: 'vip_monthly', priceUsd: 75 }] },
        })
      ).status,
      403
    );

    // Invalid price rejected (400)
    assert.equal(
      (
        await httpJson(baseUrl, '/api/admin/plans', {
          method: 'PUT',
          token: adminToken,
          body: { plans: [{ planId: 'vip_monthly', priceUsd: 0 }] },
        })
      ).status,
      400
    );

    // Admin updates pro_monthly to $19.50 and disables pro_quarterly
    const updatePlansRes = await httpJson<{
      success: boolean;
      plans: Array<{ planId: string; priceUsd: number; isActive: boolean }>;
    }>(baseUrl, '/api/admin/plans', {
      method: 'PUT',
      token: adminToken,
      body: {
        plans: [
          { planId: 'pro_monthly', priceUsd: 19.5, name: 'Pro عرض خاص', isActive: true },
          { planId: 'pro_quarterly', priceUsd: 55, isActive: false },
        ],
      },
    });
    assert.equal(updatePlansRes.status, 200);
    const proMonthlyUpdated = updatePlansRes.data.plans.find((p) => p.planId === 'pro_monthly');
    assert.equal(proMonthlyUpdated?.priceUsd, 19.5);

    // Register fresh User C, fund $30, verify deactivated plan fails 409 and updated pro_monthly deducts exact $19.50
    const regC = await httpJson<{ token: string; user: { id: string } }>(
      baseUrl,
      '/api/auth/register',
      {
        method: 'POST',
        body: { name: 'User C', email: 'userc@example.com', password: 'StrongUserC!123' },
      }
    );
    assert.equal(regC.status, 201);
    const tokenC = regC.data.token;
    const userCId = regC.data.user.id;
    const intentC = await httpJson<{ intent: { exactAmountUsd: number } }>(
      baseUrl,
      '/api/deposit-intent',
      { method: 'POST', token: tokenC, body: { baseAmountUsd: 30 } }
    );
    assert.equal(intentC.status, 201);
    const hashC = `0x${'6'.repeat(64)}`;
    receiptRegistry.set(hashC, {
      receipt: {
        transactionHash: hashC,
        blockNumber: '0x64',
        status: '0x1',
        logs: [
          makeBscUsdtTransferLog({
            toAddr: depositAddr,
            amountWei: BigInt(Math.round(intentC.data.intent.exactAmountUsd * 10000)) * 10n ** 14n,
          }),
        ],
      },
      latestBlockNumber: 150,
      rpcEndpoint: 'https://mock-bsc.local',
    });
    assert.equal(
      (
        await httpJson(baseUrl, '/api/verify-deposit', {
          method: 'POST',
          token: tokenC,
          body: { txHash: hashC },
        })
      ).status,
      200
    );

    const disabledBuy = await httpJson(baseUrl, '/api/subscriptions/purchase', {
      method: 'POST',
      token: tokenC,
      body: { planId: 'pro_quarterly' },
    });
    assert.equal(disabledBuy.status, 409);

    const buyUpdatedPro = await httpJson<{
      success: boolean;
      user: { walletBalanceUsd: number; planId: string };
    }>(baseUrl, '/api/subscriptions/purchase', {
      method: 'POST',
      token: tokenC,
      body: { planId: 'pro_monthly' },
    });
    assert.equal(buyUpdatedPro.status, 200);
    assert.equal(buyUpdatedPro.data.user.planId, 'pro_monthly');
    const expectedBalC = Math.round((intentC.data.intent.exactAmountUsd - 19.5) * 10000) / 10000;
    assert.equal(buyUpdatedPro.data.user.walletBalanceUsd, expectedBalC);
    assert.equal(reconcileWalletBalance(primary.db, userCId).reconciled, true);

    const resetPlansRes = await httpJson<{
      success: boolean;
      plans: Array<{ planId: string; priceUsd: number; isActive: boolean }>;
    }>(baseUrl, '/api/admin/plans/reset', {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(resetPlansRes.status, 200);
    assert.equal(
      resetPlansRes.data.plans.find((p) => p.planId === 'pro_monthly')?.priceUsd,
      29
    );
    pass('Admin subscription pricing overrides (/api/plans + /api/admin/plans) enforce AuthZ & charge exact updated price');

    // 10. 007 Square Social Feed, Post/Engagement CRUD, LiveKit/WebRTC Config, Room AuthZ & Real WebSocket Chat
    const squareFeedRes = await httpJson<{
      success: boolean;
      posts: Array<{ id: string; body: string; likesCount: number }>;
      streams: Array<{ id: string; isLive: boolean; title: string }>;
      creators: Array<{ handle: string }>;
    }>(baseUrl, '/api/square/feed', { token: tokenA });
    assert.equal(squareFeedRes.status, 200);
    assert.equal(squareFeedRes.data.success, true);
    assert.ok(squareFeedRes.data.posts.length >= 4);
    assert.ok(squareFeedRes.data.streams.filter((s) => s.isLive).length >= 2);
    assert.ok(squareFeedRes.data.creators.length >= 4);

    // Reject empty/short post & bad MIME image
    const shortPostRes = await httpJson(baseUrl, '/api/square/posts', {
      method: 'POST',
      token: tokenA,
      body: { body: 'hi', sentiment: 'BULLISH' },
    });
    assert.equal(shortPostRes.status, 400);

    const badImgPostRes = await httpJson(baseUrl, '/api/square/posts', {
      method: 'POST',
      token: tokenA,
      body: {
        body: 'Valid post with $BTCUSDT',
        sentiment: 'BULLISH',
        imageUrl: 'data:text/html;base64,PGgxPkZha2U8L2gxPg==',
      },
    });
    assert.equal(badImgPostRes.status, 400);

    // Publish valid post with cashtag + attached signal
    const createPostRes = await httpJson<{
      success: boolean;
      post: { id: string; cashtags: string[]; signal: { pair: string } | null };
    }>(baseUrl, '/api/square/posts', {
      method: 'POST',
      token: tokenA,
      body: {
        body: 'Institutional breakout watch on $XAUUSD and $BTCUSDT above VWAP.',
        sentiment: 'BULLISH',
        signal: {
          pair: 'BTCUSDT',
          direction: 'LONG',
          entry: '94200',
          tp: '96500',
          sl: '93100',
        },
      },
    });
    assert.equal(createPostRes.status, 201);
    const createdPostId = createPostRes.data.post.id;
    assert.ok(createPostRes.data.post.cashtags.includes('$BTCUSDT'));
    assert.ok(createPostRes.data.post.cashtags.includes('$XAUUSD'));
    assert.equal(createPostRes.data.post.signal?.pair, 'BTCUSDT');

    // Like, Repost, Comment, Follow
    const likeRes = await httpJson<{ liked: boolean; likesCount: number }>(
      baseUrl,
      `/api/square/posts/${createdPostId}/like`,
      { method: 'POST', token: tokenB }
    );
    assert.equal(likeRes.status, 200);
    assert.equal(likeRes.data.liked, true);
    assert.equal(likeRes.data.likesCount, 1);

    const repostRes = await httpJson<{ reposted: boolean; repostsCount: number }>(
      baseUrl,
      `/api/square/posts/${createdPostId}/repost`,
      { method: 'POST', token: tokenB }
    );
    assert.equal(repostRes.status, 200);
    assert.equal(repostRes.data.reposted, true);
    assert.equal(repostRes.data.repostsCount, 1);

    const commentRes = await httpJson<{ success: boolean; comment: { id: string; body: string } }>(
      baseUrl,
      `/api/square/posts/${createdPostId}/comments`,
      { method: 'POST', token: tokenB, body: { body: 'Clean sweep setup, watching 15m close.' } }
    );
    assert.equal(commentRes.status, 201);

    const followRes = await httpJson<{ following: boolean; followedHandles: string[] }>(
      baseUrl,
      '/api/square/follow',
      { method: 'POST', token: tokenA, body: { handle: '@marcus_macro' } }
    );
    assert.equal(followRes.status, 200);
    assert.equal(followRes.data.following, true);
    assert.ok(followRes.data.followedHandles.includes('@marcus_macro'));

    // LiveKit Config + Token endpoint
    const lkCfg = await httpJson<{ success: boolean; mode: string }>(
      baseUrl,
      '/api/square/livekit-config'
    );
    assert.equal(lkCfg.status, 200);
    assert.equal(lkCfg.data.success, true);

    const lkToken = await httpJson<{ success: boolean; roomName: string }>(
      baseUrl,
      '/api/square/livekit-token',
      { method: 'POST', token: tokenA, body: { roomName: 'test-room-007' } }
    );
    assert.equal(lkToken.status, 200);
    assert.equal(lkToken.data.roomName, 'test-room-007');

    // Start live stream as User A, connect real WebSocket, check AuthZ on pin-signal & end, verify WS chat broadcast
    const startStreamRes = await httpJson<{ success: boolean; stream: { id: string; isLive: boolean } }>(
      baseUrl,
      '/api/square/streams',
      {
        method: 'POST',
        token: tokenA,
        body: { title: 'Live NY Open Gold Desk', assetTag: '$XAUUSD', mode: 'webrtc-local' },
      }
    );
    assert.equal(startStreamRes.status, 201);
    const createdStreamId = startStreamRes.data.stream.id;

    // Non-host User B cannot pin signal or end User A's stream
    const unauthPin = await httpJson(
      baseUrl,
      `/api/square/streams/${createdStreamId}/pin-signal`,
      {
        method: 'POST',
        token: tokenB,
        body: { signal: { pair: 'XAUUSD', direction: 'LONG', entry: '2720', tp: '2740', sl: '2710' } },
      }
    );
    assert.equal(unauthPin.status, 403);

    const unauthEnd = await httpJson(
      baseUrl,
      `/api/square/streams/${createdStreamId}/end`,
      { method: 'POST', token: tokenB }
    );
    assert.equal(unauthEnd.status, 403);

    // Connect WebSocket client to /ws/square, join stream, send chat via REST, and assert live broadcast delivery
    const receivedChat = await new Promise<{ streamId: string; body: string }>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/ws/square`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for /ws/square chat broadcast'));
      }, 4000);

      ws.on('open', async () => {
        ws.send(JSON.stringify({ type: 'join_stream', streamId: createdStreamId }));
        try {
          const hostPin = await httpJson(
            baseUrl,
            `/api/square/streams/${createdStreamId}/pin-signal`,
            {
              method: 'POST',
              token: tokenA,
              body: { signal: { pair: 'XAUUSD', direction: 'LONG', entry: '2720', tp: '2740', sl: '2710' } },
            }
          );
          assert.equal(hostPin.status, 200);

          const chatPost = await httpJson(
            baseUrl,
            `/api/square/streams/${createdStreamId}/chat`,
            {
              method: 'POST',
              token: tokenB,
              body: { body: 'Live room check: spread looks tight.' },
            }
          );
          assert.equal(chatPost.status, 201);
        } catch (err) {
          clearTimeout(timer);
          ws.terminate();
          reject(err);
        }
      });

      ws.on('message', (raw) => {
        try {
          const evt = JSON.parse(String(raw)) as {
            event?: string;
            payload?: { streamId?: string; body?: string };
          };
          if (evt.event === 'chat:message' && evt.payload?.streamId === createdStreamId) {
            clearTimeout(timer);
            ws.close();
            resolve({ streamId: evt.payload.streamId, body: evt.payload.body ?? '' });
          }
        } catch {
          // ignore
        }
      });

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    assert.equal(receivedChat.body, 'Live room check: spread looks tight.');

    const endStreamRes = await httpJson<{ success: boolean; endedAt: number }>(
      baseUrl,
      `/api/square/streams/${createdStreamId}/end`,
      { method: 'POST', token: tokenA }
    );
    assert.equal(endStreamRes.status, 200);
    assert.ok(endStreamRes.data.endedAt > 0);
    pass('007 Square API (feed, posts, likes/reposts/comments/follow, LiveKit config, room AuthZ & /ws/square chat)');

    // 4y. Profile Display Name + Avatar Upload Validation & 007 Square Synchronization
    {
      // Create a comment by User A on User A's post before updating profile
      const preComment = await httpJson<{ success: boolean; comment: { id: string } }>(
        baseUrl,
        `/api/square/posts/${createdPostId}/comments`,
        { method: 'POST', token: tokenA, body: { body: 'Initial author name comment check.' } }
      );
      assert.equal(preComment.status, 201);

      // Invalid avatar (SVG / javascript / oversized) & short name must return HTTP 400
      const svgAvatarRes = await httpJson(baseUrl, '/api/auth/profile', {
        method: 'PATCH',
        token: tokenA,
        body: { avatarUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
      });
      assert.equal(svgAvatarRes.status, 400);

      const jsAvatarRes = await httpJson(baseUrl, '/api/auth/profile', {
        method: 'PATCH',
        token: tokenA,
        body: { avatarUrl: 'javascript:alert(1)' },
      });
      assert.equal(jsAvatarRes.status, 400);

      const shortNameRes = await httpJson(baseUrl, '/api/auth/profile', {
        method: 'PATCH',
        token: tokenA,
        body: { name: 'A' },
      });
      assert.equal(shortNameRes.status, 400);

      const validPngAvatar =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

      // Listen on /ws/square for live profile:updated broadcast when profile updates
      const wsProfileEventPromise = new Promise<{ name: string; avatarUrl: string }>((resolve, reject) => {
        const ws = new WebSocket(`${wsBaseUrl}/ws/square`);
        const timer = setTimeout(() => {
          ws.terminate();
          reject(new Error('Timed out waiting for /ws/square profile:updated event'));
        }, 4000);

        ws.on('open', async () => {
          try {
            const updateRes = await httpJson<{
              success: boolean;
              user: { id: string; name: string; avatarUrl: string };
            }>(baseUrl, '/api/auth/profile', {
              method: 'PATCH',
              token: tokenA,
              body: {
                name: 'أحمد المحلل الذهبي',
                avatarUrl: validPngAvatar,
              },
            });
            assert.equal(updateRes.status, 200);
            assert.equal(updateRes.data.user.name, 'أحمد المحلل الذهبي');
            assert.equal(updateRes.data.user.avatarUrl, validPngAvatar);
          } catch (err) {
            clearTimeout(timer);
            ws.terminate();
            reject(err);
          }
        });

        ws.on('message', (raw) => {
          try {
            const evt = JSON.parse(String(raw)) as {
              event?: string;
              payload?: { userId?: string; name?: string; avatarUrl?: string };
            };
            if (evt.event === 'profile:updated' && evt.payload?.userId === userAId) {
              clearTimeout(timer);
              ws.close();
              resolve({ name: evt.payload.name ?? '', avatarUrl: evt.payload.avatarUrl ?? '' });
            }
          } catch {
            // ignore
          }
        });

        ws.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      const wsProfileEvt = await wsProfileEventPromise;
      assert.equal(wsProfileEvt.name, 'أحمد المحلل الذهبي');
      assert.equal(wsProfileEvt.avatarUrl, validPngAvatar);

      // Verify /api/auth/me persists name + avatar
      const meUpdated = await httpJson<{ success: boolean; user: { name: string; avatarUrl: string } }>(
        baseUrl,
        '/api/auth/me',
        { token: tokenA }
      );
      assert.equal(meUpdated.status, 200);
      assert.equal(meUpdated.data.user.name, 'أحمد المحلل الذهبي');
      assert.equal(meUpdated.data.user.avatarUrl, validPngAvatar);

      // Verify existing Square post, comment, and stream were synced + new post attaches avatar
      const syncedFeed = await httpJson<{
        success: boolean;
        posts: Array<{
          id: string;
          authorName: string;
          authorAvatar: string;
          comments: Array<{ id: string; authorName: string; authorAvatar?: string }>;
        }>;
        streams: Array<{ id: string; hostName: string; hostAvatar: string }>;
      }>(baseUrl, '/api/square/feed', { token: tokenA });
      assert.equal(syncedFeed.status, 200);

      const syncedPost = syncedFeed.data.posts.find((p) => p.id === createdPostId);
      assert.ok(syncedPost);
      assert.equal(syncedPost.authorName, 'أحمد المحلل الذهبي');
      assert.equal(syncedPost.authorAvatar, validPngAvatar);
      const syncedCmt = syncedPost.comments.find((c) => c.id === preComment.data.comment.id);
      assert.ok(syncedCmt);
      assert.equal(syncedCmt.authorName, 'أحمد المحلل الذهبي');
      assert.equal(syncedCmt.authorAvatar, validPngAvatar);

      const syncedStream = syncedFeed.data.streams.find((s) => s.id === createdStreamId);
      assert.ok(syncedStream);
      assert.equal(syncedStream.hostName, 'أحمد المحلل الذهبي');
      assert.equal(syncedStream.hostAvatar, validPngAvatar);

      // Create a new post after updating profile & verify avatar attaches automatically
      const postAfterUpdate = await httpJson<{
        success: boolean;
        post: { authorName: string; authorAvatar: string };
      }>(baseUrl, '/api/square/posts', {
        method: 'POST',
        token: tokenA,
        body: { body: '$XAUUSD تحديث بعد تغيير الاسم والصورة.', sentiment: 'BULLISH' },
      });
      assert.equal(postAfterUpdate.status, 201);
      assert.equal(postAfterUpdate.data.post.authorName, 'أحمد المحلل الذهبي');
      assert.equal(postAfterUpdate.data.post.authorAvatar, validPngAvatar);

      pass('Profile display name & avatar validation, persistence, 007 Square sync & WS live broadcast');
    }

    // 4z. Legacy users table migration & unique UID backfill + DB uniqueness constraint check
    const legacyDbPath = path.join(tmpDir, 'legacy-uid-migration.db');
    const legacyDb = new DatabaseSync(legacyDbPath);
    legacyDb.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT,
        role TEXT NOT NULL DEFAULT 'free',
        plan_id TEXT NOT NULL DEFAULT 'free',
        telegram_handle TEXT NOT NULL DEFAULT '',
        telegram_user_id TEXT UNIQUE,
        auth_provider TEXT NOT NULL DEFAULT 'email',
        referral_code TEXT NOT NULL UNIQUE,
        referred_by_code TEXT,
        referred_by_user_id TEXT,
        is_suspended INTEGER NOT NULL DEFAULT 0,
        token_version INTEGER NOT NULL DEFAULT 1,
        points_balance INTEGER NOT NULL DEFAULT 0,
        total_earned_commission_usd REAL NOT NULL DEFAULT 0,
        total_withdrawn_usd REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE user_wallets (
        user_id TEXT PRIMARY KEY,
        balance_usd REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
    `);
    const nowTs = Date.now();
    legacyDb
      .prepare(
        `INSERT INTO users (id, name, email, role, plan_id, referral_code, created_at, updated_at) VALUES (?, ?, ?, 'free', 'free', ?, ?, ?)`
      )
      .run('usr_legacy_1', 'Legacy One', 'legacy1@example.com', 'AL-LEG111', nowTs, nowTs);
    legacyDb
      .prepare(
        `INSERT INTO users (id, name, email, role, plan_id, referral_code, created_at, updated_at) VALUES (?, ?, ?, 'free', 'free', ?, ?, ?)`
      )
      .run('usr_legacy_2', 'Legacy Two', 'legacy2@example.com', 'AL-LEG222', nowTs, nowTs);

    const migratedAuth = createAuthService(legacyDb, {
      checkRateLimit: () => ({ allowed: true, retryAfterSec: 0 }),
      verifyTelegramInitData: () => ({ valid: false }),
      resolveTelegramBotToken: () => '',
    });
    const leg1 = migratedAuth.getUserById('usr_legacy_1');
    const leg2 = migratedAuth.getUserById('usr_legacy_2');
    assert.ok(leg1 && leg2);
    assert.match(leg1.uid, /^\d{8,10}$/);
    assert.match(leg2.uid, /^\d{8,10}$/);
    assert.notEqual(leg1.uid, leg2.uid);
    assert.throws(() => {
      legacyDb
        .prepare(
          `INSERT INTO users (id, uid, name, email, role, plan_id, referral_code, created_at, updated_at) VALUES (?, ?, ?, ?, 'free', 'free', ?, ?, ?)`
        )
        .run('usr_dup_uid', leg1.uid, 'Dup UID', 'dup@example.com', 'AL-DUP333', nowTs, nowTs);
    });
    legacyDb.close();
    pass('Unique user UID generation, persistence, legacy DB backfill migration & UNIQUE constraint enforcement');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    primary.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAdminEmails;
    if (prevAdminPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevAdminPassword;
    if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSessionSecret;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }

  console.log(`\nALL ${results.length} TEST SUITES PASSED.`);
}

runTests().catch((err) => {
  console.error('TEST SUITE FAILED:', err);
  process.exit(1);
});

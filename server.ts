import 'dotenv/config';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  createAuthService,
  SERVER_PLAN_CATALOG,
  validateBootSecurityConfig,
  type AuthenticatedRequest,
  type AuthenticatedSessionUser,
  type ServerPlanId,
} from './server-auth.ts';
import { DEFAULT_DEPOSIT_WALLET_ADDRESS } from './shared/walletConfig.ts';
import { registerMemeRoutes } from './server-memes.ts';
import { registerGoldCfdRoutes } from './server-gold.ts';
import { registerSquareModule } from './server-square.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Official USDT BEP20 contract on BNB Smart Chain (lowercase for strict comparison)
const OFFICIAL_USDT_BEP20_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
// ERC-20 / BEP-20 Transfer(address indexed from, address indexed to, uint256 value)
const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const DEPOSIT_INTENT_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_OPEN_INTENTS_PER_USER = 3;
const BSC_MIN_CONFIRMATIONS = Math.max(1, Number(process.env.BSC_MIN_CONFIRMATIONS) || 12);

const FALLBACK_BSC_RPC_URLS = [
  'https://bsc-dataseed.binance.org/',
  'https://bsc-dataseed1.defibit.io/',
  'https://bsc-dataseed1.ninicoin.io/',
  'https://bsc-rpc.publicnode.com',
];

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;
const ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const USER_ID_REGEX = /^[a-zA-Z0-9_-]{3,80}$/;

function resolveDepositWalletAddress(): string {
  const configured = process.env.DEPOSIT_WALLET_ADDRESS?.trim() ?? '';
  if (ADDRESS_REGEX.test(configured)) {
    return configured;
  }
  return DEFAULT_DEPOSIT_WALLET_ADDRESS;
}

function isSafeRpcUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function getBscRpcEndpoints(): string[] {
  const configured = process.env.BSC_RPC_URL?.trim() ?? '';
  const endpoints: string[] = [];
  if (configured && isSafeRpcUrl(configured)) {
    endpoints.push(configured);
  }
  for (const fallback of FALLBACK_BSC_RPC_URLS) {
    if (!endpoints.includes(fallback)) {
      endpoints.push(fallback);
    }
  }
  return endpoints;
}

function resolveDataDir(): string {
  const configured = process.env.DATA_DIR?.trim() ?? '';
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(__dirname, 'data');
}

function resolveTrustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim() ?? '';
  if (!raw) return 1;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 0) return num;
  return raw;
}

export function reconcileWalletBalance(
  db: DatabaseSync,
  userId: string
): {
  userId: string;
  walletBalanceUsd: number;
  ledgerSumUsd: number;
  diffUsd: number;
  reconciled: boolean;
} {
  const walletRow = db
    .prepare('SELECT balance_usd FROM user_wallets WHERE user_id = ? LIMIT 1')
    .get(userId) as { balance_usd?: number } | undefined;
  const ledgerRow = db
    .prepare('SELECT COALESCE(SUM(delta_usd), 0) AS ledger_sum FROM wallet_ledger WHERE user_id = ?')
    .get(userId) as { ledger_sum?: number } | undefined;

  const walletBalanceUsd = Math.round((walletRow?.balance_usd ?? 0) * 10000) / 10000;
  const ledgerSumUsd = Math.round((ledgerRow?.ledger_sum ?? 0) * 10000) / 10000;
  const diffUsd = Math.round(Math.abs(walletBalanceUsd - ledgerSumUsd) * 10000) / 10000;
  return {
    userId,
    walletBalanceUsd,
    ledgerSumUsd,
    diffUsd,
    reconciled: diffUsd <= 0.0002,
  };
}

const ALLOWED_PROP_FIRM_IDS = new Set(['fundingpips', 'propw', 'finotive', 'wemastertrade']);

// ---------------- Rate Limiter ----------------
interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function defaultCheckServerRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, b] of rateBuckets.entries()) {
      if (b.resetAt <= now) {
        rateBuckets.delete(k);
      }
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

// ---------------- BSC RPC Verification Helpers ----------------
interface RpcLogEntry {
  address?: string;
  topics?: string[];
  data?: string;
}

interface RpcTransactionReceipt {
  transactionHash?: string;
  blockNumber?: string;
  status?: string;
  from?: string;
  to?: string;
  logs?: RpcLogEntry[];
}

async function fetchBscReceiptAndLatestBlock(txHash: string): Promise<{
  receipt: RpcTransactionReceipt | null;
  latestBlockNumber: number | null;
  rpcEndpoint: string;
}> {
  const endpoints = getBscRpcEndpoints();
  let lastError: Error | null = null;

  for (const endpoint of endpoints) {
    try {
      const [receiptRes, blockRes] = await Promise.all([
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'eth_getTransactionReceipt',
            params: [txHash],
          }),
          signal: AbortSignal.timeout(8000),
        }),
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 2,
            method: 'eth_blockNumber',
            params: [],
          }),
          signal: AbortSignal.timeout(8000),
        }),
      ]);

      if (!receiptRes.ok || !blockRes.ok) {
        lastError = new Error(`RPC HTTP ${receiptRes.status}/${blockRes.status}`);
        continue;
      }

      const receiptPayload = (await receiptRes.json()) as {
        result?: RpcTransactionReceipt | null;
        error?: { message?: string };
      };
      const blockPayload = (await blockRes.json()) as {
        result?: string | null;
        error?: { message?: string };
      };

      if (receiptPayload.error) {
        lastError = new Error(receiptPayload.error.message || 'RPC JSON-RPC error');
        continue;
      }

      const latestBlockNumber =
        typeof blockPayload.result === 'string' && /^0x[0-9a-fA-F]+$/.test(blockPayload.result)
          ? Number.parseInt(blockPayload.result, 16)
          : null;

      return {
        receipt: receiptPayload.result ?? null,
        latestBlockNumber,
        rpcEndpoint: endpoint,
      };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Unknown RPC fetch error');
    }
  }

  throw lastError ?? new Error('All BSC RPC endpoints failed');
}

function extractAddressFromTopic(topicHex: string | undefined): string | null {
  if (!topicHex || !/^0x[0-9a-fA-F]{64}$/.test(topicHex)) {
    return null;
  }
  return `0x${topicHex.slice(-40)}`.toLowerCase();
}

function parseUsdt18AmountFromHex(hexData: string | undefined): bigint {
  if (!hexData || hexData === '0x') return 0n;
  if (!/^0x[0-9a-fA-F]+$/.test(hexData)) return 0n;
  return BigInt(hexData);
}

function usd4ToWei18(amountUsd4: number): bigint {
  const scaled = Math.round(amountUsd4 * 10000);
  return BigInt(scaled) * 100_000_000_000_000n;
}

function wei18ToUsdNumber(amountWei: bigint): number {
  const TEN_POW_18 = 1_000_000_000_000_000_000n;
  const TEN_POW_14 = 100_000_000_000_000n;
  const whole = amountWei / TEN_POW_18;
  const frac4 = (amountWei % TEN_POW_18) / TEN_POW_14;
  const combined = Number(whole) + Number(frac4) / 10000;
  return Math.round(combined * 10000) / 10000;
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  return (
    e.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
    (typeof e.message === 'string' && e.message.toUpperCase().includes('UNIQUE'))
  );
}

// ---------------- Telegram Bot Helpers & Security ----------------
const LINK_TOKEN_TTL_MS = 15 * 60 * 1000;

interface TelegramLinkRow {
  user_id: string;
  telegram_user_id: string | null;
  telegram_chat_id: string | null;
  telegram_username: string | null;
  alerts_enabled: number;
  signal_push_enabled: number;
  linked_via: string;
  linked_at: number;
  updated_at: number;
}

function resolveTelegramBotUsername(): string {
  const configured = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') ?? '';
  if (/^[a-zA-Z0-9_]{4,64}$/.test(configured)) {
    return configured;
  }
  return 'AllianceStrategyBot';
}

function resolveTelegramBotToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
}

function resolvePublicAppUrl(req?: Request): string {
  const envUrl = process.env.APP_URL?.trim() ?? '';
  if (envUrl && /^https?:\/\/[^ "]+$/i.test(envUrl) && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const host = req?.get('host');
  if (host) {
    const proto = req?.headers['x-forwarded-proto'] === 'https' || req?.secure ? 'https' : 'http';
    return `${proto}://${host}`;
  }
  return 'https://alliance-strategy.app';
}

function sanitizeShortText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function normalizeTelegramUsername(raw: unknown): string | null {
  const text = sanitizeShortText(raw, 64).replace(/^@+/, '');
  if (!text) return null;
  return /^[a-zA-Z0-9_]{3,40}$/.test(text) ? `@${text}` : null;
}

function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string
): {
  valid: boolean;
  user?: { id: string; username?: string; firstName?: string };
} {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
      return { valid: false };
    }

    const authDateSec = Number(params.get('auth_date') ?? '0');
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDateSec) || authDateSec <= 0 || nowSec - authDateSec > 86400) {
      return { valid: false };
    }

    const pairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    });
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHex = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const computedBuf = Buffer.from(computedHex, 'hex');
    const hashBuf = Buffer.from(hash, 'hex');
    if (computedBuf.length !== hashBuf.length || !crypto.timingSafeEqual(computedBuf, hashBuf)) {
      return { valid: false };
    }

    const rawUser = params.get('user');
    if (rawUser) {
      const parsedUser = JSON.parse(rawUser) as {
        id?: number | string;
        username?: string;
        first_name?: string;
      };
      if (parsedUser?.id !== undefined) {
        return {
          valid: true,
          user: {
            id: String(parsedUser.id),
            username: normalizeTelegramUsername(parsedUser.username ?? '') ?? undefined,
            firstName: sanitizeShortText(parsedUser.first_name ?? '', 64) || undefined,
          },
        };
      }
    }
    return { valid: true };
  } catch {
    return { valid: false };
  }
}

async function sendTelegramBotMessage(
  chatId: string,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<{ sent: boolean; messageId?: number; error?: string }> {
  const token = resolveTelegramBotToken();
  if (!token) {
    return { sent: false, error: 'awaiting_bot_token' };
  }
  if (!chatId) {
    return { sent: false, error: 'awaiting_bot_start' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
      signal: AbortSignal.timeout(7000),
    });

    const data = (await response.json()) as {
      ok?: boolean;
      result?: { message_id?: number };
      description?: string;
    };
    if (!response.ok || !data.ok) {
      return { sent: false, error: data.description || `HTTP ${response.status}` };
    }
    return { sent: true, messageId: data.result?.message_id };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Telegram request error',
    };
  }
}

export interface ServerAppOptions {
  dbPath?: string;
  checkRateLimitFn?: (
    key: string,
    maxRequests: number,
    windowMs: number
  ) => { allowed: boolean; retryAfterSec: number };
  fetchBscReceiptFn?: (txHash: string) => Promise<{
    receipt: RpcTransactionReceipt | null;
    latestBlockNumber: number | null;
    rpcEndpoint: string;
  }>;
  enableServerVipSignals?: boolean;
  minConfirmations?: number;
  depositWalletAddress?: string;
}

// ---------------- Express App Factory ----------------
export async function createServerApp(options: ServerAppOptions = {}): Promise<{
  app: Express;
  db: DatabaseSync;
  authService: ReturnType<typeof createAuthService>;
  attachWebSocket: (httpServer: http.Server) => void;
  close: () => void;
}> {
  validateBootSecurityConfig();

  const resolvedDbPath = options.dbPath ?? path.join(resolveDataDir(), 'deposits.db');
  if (resolvedDbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });
  }
  const db = new DatabaseSync(resolvedDbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS user_wallets (
      user_id TEXT PRIMARY KEY,
      balance_usd REAL NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('deposit', 'subscription_purchase', 'wallet_debit', 'withdrawal_hold', 'withdrawal_refund')),
      delta_usd REAL NOT NULL,
      balance_after_usd REAL NOT NULL,
      reference_id TEXT,
      metadata_json TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_wallet_ledger_user ON wallet_ledger(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_email TEXT NOT NULL,
      telegram_handle TEXT,
      amount_usd REAL NOT NULL,
      network TEXT NOT NULL DEFAULT 'USDT_BEP20',
      wallet_address TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
      created_at INTEGER NOT NULL,
      processed_at INTEGER,
      reviewed_by TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS deposits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      tx_hash TEXT NOT NULL UNIQUE,
      amount_usd REAL NOT NULL,
      token_contract TEXT NOT NULL,
      sender_address TEXT,
      recipient_address TEXT NOT NULL,
      block_number INTEGER,
      status TEXT NOT NULL CHECK (status IN ('completed')),
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_deposits_user_created ON deposits(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS deposit_intents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      base_amount_usd REAL NOT NULL,
      exact_amount_usd REAL NOT NULL,
      exact_amount_wei TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open', 'completed', 'expired', 'cancelled')),
      tx_hash TEXT,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      completed_at INTEGER
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_deposit_intents_open_amount
      ON deposit_intents(exact_amount_usd) WHERE status = 'open';
    CREATE INDEX IF NOT EXISTS idx_deposit_intents_user
      ON deposit_intents(user_id, status, expires_at);

    CREATE TABLE IF NOT EXISTS subscription_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      amount_usd REAL NOT NULL,
      method TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telegram_links (
      user_id TEXT PRIMARY KEY,
      telegram_user_id TEXT,
      telegram_chat_id TEXT,
      telegram_username TEXT,
      alerts_enabled INTEGER NOT NULL DEFAULT 1,
      signal_push_enabled INTEGER NOT NULL DEFAULT 1,
      linked_via TEXT NOT NULL DEFAULT 'web',
      linked_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_tg_links_chat_id
      ON telegram_links(telegram_chat_id) WHERE telegram_chat_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tg_links_tg_user_id
      ON telegram_links(telegram_user_id) WHERE telegram_user_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS telegram_link_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      user_name TEXT,
      plan_label TEXT,
      expires_at INTEGER NOT NULL,
      consumed_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telegram_bot_outbox (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      telegram_chat_id TEXT,
      message_type TEXT NOT NULL CHECK (message_type IN ('signal', 'broadcast', 'system', 'welcome')),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      delivery_status TEXT NOT NULL CHECK (delivery_status IN ('sent', 'queued', 'failed')),
      telegram_message_id INTEGER,
      error_detail TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tg_outbox_user_created
      ON telegram_bot_outbox(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS prop_firm_overrides (
      firm_id TEXT PRIMARY KEY CHECK (firm_id IN ('fundingpips', 'propw', 'finotive', 'wemastertrade')),
      referral_code TEXT NOT NULL,
      referral_url TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS subscription_plan_overrides (
      plan_id TEXT PRIMARY KEY CHECK (plan_id IN ('pro_monthly', 'pro_quarterly', 'vip_monthly', 'vip_quarterly', 'vip_annual')),
      name TEXT NOT NULL,
      price_usd REAL NOT NULL CHECK (price_usd >= 1 AND price_usd <= 50000),
      badge TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      updated_by TEXT
    );
  `);

  const checkServerRateLimit = options.checkRateLimitFn ?? defaultCheckServerRateLimit;
  const activeFetchBscReceipt = options.fetchBscReceiptFn ?? fetchBscReceiptAndLatestBlock;
  const activeMinConfirmations = options.minConfirmations ?? BSC_MIN_CONFIRMATIONS;
  const vipSignalsFlag =
    options.enableServerVipSignals ?? process.env.ENABLE_SERVER_VIP_SIGNALS === 'true';
  const resolveActiveDepositWallet = (): string => {
    const candidate = options.depositWalletAddress?.trim() ?? '';
    return ADDRESS_REGEX.test(candidate) ? candidate : resolveDepositWalletAddress();
  };

  const stmtFindDepositByHash = db.prepare(
    'SELECT id, user_id, tx_hash, amount_usd, status, created_at FROM deposits WHERE tx_hash = ? LIMIT 1'
  );
  const stmtGetWalletBalance = db.prepare(
    'SELECT balance_usd FROM user_wallets WHERE user_id = ? LIMIT 1'
  );
  const stmtListUserDeposits = db.prepare(`
    SELECT id, user_id, tx_hash, amount_usd, token_contract, sender_address, recipient_address, block_number, status, created_at
    FROM deposits
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `);
  const stmtInsertDeposit = db.prepare(`
    INSERT INTO deposits (
      id, user_id, tx_hash, amount_usd, token_contract, sender_address, recipient_address, block_number, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)
  `);
  const stmtUpsertWalletCredit = db.prepare(`
    INSERT INTO user_wallets (user_id, balance_usd, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      balance_usd = ROUND(user_wallets.balance_usd + excluded.balance_usd, 4),
      updated_at = excluded.updated_at
  `);
  const stmtDebitWallet = db.prepare(`
    UPDATE user_wallets
    SET balance_usd = ROUND(balance_usd - ?, 4),
        updated_at = ?
    WHERE user_id = ? AND balance_usd >= ?
  `);
  const stmtInsertWalletLedger = db.prepare(`
    INSERT INTO wallet_ledger (
      id, user_id, entry_type, delta_usd, balance_after_usd, reference_id, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtInsertWithdrawal = db.prepare(`
    INSERT INTO withdrawals (
      id, user_id, user_name, user_email, telegram_handle, amount_usd, network, wallet_address, status, created_at, processed_at, reviewed_by
    ) VALUES (?, ?, ?, ?, ?, ?, 'USDT_BEP20', ?, 'pending', ?, NULL, NULL)
  `);
  const stmtListUserWithdrawals = db.prepare(`
    SELECT id, user_id, user_name, user_email, telegram_handle, amount_usd, network, wallet_address, status, created_at, processed_at, reviewed_by
    FROM withdrawals
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `);
  const stmtListAllWithdrawals = db.prepare(`
    SELECT id, user_id, user_name, user_email, telegram_handle, amount_usd, network, wallet_address, status, created_at, processed_at, reviewed_by
    FROM withdrawals
    ORDER BY created_at DESC
    LIMIT 500
  `);
  const stmtFindWithdrawalById = db.prepare(`
    SELECT id, user_id, user_name, user_email, telegram_handle, amount_usd, network, wallet_address, status, created_at, processed_at, reviewed_by
    FROM withdrawals
    WHERE id = ?
    LIMIT 1
  `);
  const stmtApproveOrRejectWithdrawal = db.prepare(`
    UPDATE withdrawals
    SET status = ?, processed_at = ?, reviewed_by = ?
    WHERE id = ? AND status = 'pending'
  `);

  const stmtInsertSubscriptionOrder = db.prepare(`
    INSERT INTO subscription_orders (id, user_id, plan_id, amount_usd, method, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  // Deposit Intents Statements
  const stmtExpireOldIntents = db.prepare(`
    UPDATE deposit_intents SET status = 'expired' WHERE status = 'open' AND expires_at < ?
  `);
  const stmtListOpenUserIntents = db.prepare(`
    SELECT id, user_id, base_amount_usd, exact_amount_usd, exact_amount_wei, status, expires_at, created_at
    FROM deposit_intents
    WHERE user_id = ? AND status = 'open' AND expires_at >= ?
    ORDER BY created_at DESC
  `);
  const stmtInsertDepositIntent = db.prepare(`
    INSERT INTO deposit_intents (
      id, user_id, base_amount_usd, exact_amount_usd, exact_amount_wei, status, tx_hash, expires_at, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, 'open', NULL, ?, ?, NULL)
  `);
  const stmtCancelUserIntent = db.prepare(`
    UPDATE deposit_intents SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'open'
  `);
  const stmtCompleteIntent = db.prepare(`
    UPDATE deposit_intents
    SET status = 'completed', tx_hash = ?, completed_at = ?
    WHERE id = ? AND status = 'open'
  `);

  // Telegram Link Statements
  const stmtGetTelegramLinkByUser = db.prepare(`
    SELECT user_id, telegram_user_id, telegram_chat_id, telegram_username, alerts_enabled, signal_push_enabled, linked_via, linked_at, updated_at
    FROM telegram_links
    WHERE user_id = ?
    LIMIT 1
  `);
  const stmtGetTelegramLinkByChat = db.prepare(`
    SELECT user_id, telegram_user_id, telegram_chat_id, telegram_username, alerts_enabled, signal_push_enabled, linked_via, linked_at, updated_at
    FROM telegram_links
    WHERE telegram_chat_id = ?
    LIMIT 1
  `);
  const stmtClearConflictingTgUser = db.prepare(`
    UPDATE telegram_links SET telegram_user_id = NULL WHERE telegram_user_id = ? AND user_id != ?
  `);
  const stmtClearConflictingChatId = db.prepare(`
    UPDATE telegram_links SET telegram_chat_id = NULL WHERE telegram_chat_id = ? AND user_id != ?
  `);
  const stmtUpsertTelegramLink = db.prepare(`
    INSERT INTO telegram_links (
      user_id, telegram_user_id, telegram_chat_id, telegram_username, alerts_enabled, signal_push_enabled, linked_via, linked_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      telegram_user_id = COALESCE(excluded.telegram_user_id, telegram_links.telegram_user_id),
      telegram_chat_id = COALESCE(excluded.telegram_chat_id, telegram_links.telegram_chat_id),
      telegram_username = COALESCE(excluded.telegram_username, telegram_links.telegram_username),
      alerts_enabled = excluded.alerts_enabled,
      signal_push_enabled = excluded.signal_push_enabled,
      linked_via = excluded.linked_via,
      updated_at = excluded.updated_at
  `);
  const stmtUpdateTelegramAlertsByChat = db.prepare(`
    UPDATE telegram_links SET alerts_enabled = ?, updated_at = ? WHERE telegram_chat_id = ?
  `);
  const stmtDeleteTelegramLink = db.prepare(`
    DELETE FROM telegram_links WHERE user_id = ?
  `);
  const stmtCountTelegramLinks = db.prepare(`
    SELECT COUNT(*) AS total FROM telegram_links
  `);
  const stmtListAlertSubscribers = db.prepare(`
    SELECT user_id, telegram_user_id, telegram_chat_id, telegram_username
    FROM telegram_links
    WHERE alerts_enabled = 1
  `);
  const stmtInsertLinkToken = db.prepare(`
    INSERT INTO telegram_link_tokens (token, user_id, user_email, user_name, plan_label, expires_at, consumed_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
  `);
  const stmtPurgeExpiredLinkTokens = db.prepare(`
    DELETE FROM telegram_link_tokens WHERE expires_at < ? OR (consumed_at IS NOT NULL AND consumed_at < ?)
  `);
  const stmtGetLinkToken = db.prepare(`
    SELECT token, user_id, user_email, user_name, plan_label, expires_at, consumed_at
    FROM telegram_link_tokens
    WHERE token = ?
    LIMIT 1
  `);
  const stmtConsumeLinkToken = db.prepare(`
    UPDATE telegram_link_tokens SET consumed_at = ? WHERE token = ? AND consumed_at IS NULL
  `);
  const stmtInsertBotOutbox = db.prepare(`
    INSERT INTO telegram_bot_outbox (
      id, user_id, telegram_chat_id, message_type, title, body, delivery_status, telegram_message_id, error_detail, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtListUserBotOutbox = db.prepare(`
    SELECT id, user_id, telegram_chat_id, message_type, title, body, delivery_status, telegram_message_id, error_detail, created_at
    FROM telegram_bot_outbox
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 15
  `);

  const stmtListPropFirmOverrides = db.prepare(`
    SELECT firm_id, referral_code, referral_url, updated_at
    FROM prop_firm_overrides
  `);
  const stmtUpsertPropFirmOverride = db.prepare(`
    INSERT INTO prop_firm_overrides (firm_id, referral_code, referral_url, updated_at, updated_by)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(firm_id) DO UPDATE SET
      referral_code = excluded.referral_code,
      referral_url = excluded.referral_url,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `);
  const stmtClearPropFirmOverrides = db.prepare(`
    DELETE FROM prop_firm_overrides
  `);

  const stmtListPlanOverrides = db.prepare(`
    SELECT plan_id, name, price_usd, badge, is_active, updated_at
    FROM subscription_plan_overrides
  `);
  const stmtGetPlanOverride = db.prepare(`
    SELECT plan_id, name, price_usd, badge, is_active, updated_at
    FROM subscription_plan_overrides
    WHERE plan_id = ?
    LIMIT 1
  `);
  const stmtUpsertPlanOverride = db.prepare(`
    INSERT INTO subscription_plan_overrides (plan_id, name, price_usd, badge, is_active, updated_at, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(plan_id) DO UPDATE SET
      name = excluded.name,
      price_usd = excluded.price_usd,
      badge = excluded.badge,
      is_active = excluded.is_active,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `);
  const stmtClearPlanOverrides = db.prepare(`
    DELETE FROM subscription_plan_overrides
  `);

  const PLAN_ORDER: Array<Exclude<ServerPlanId, 'free'>> = [
    'pro_monthly',
    'pro_quarterly',
    'vip_monthly',
    'vip_quarterly',
    'vip_annual',
  ];
  const DEFAULT_PLAN_BADGES: Record<Exclude<ServerPlanId, 'free'>, string> = {
    pro_monthly: 'الأكثر اختياراً',
    pro_quarterly: 'الأكثر اختياراً',
    vip_monthly: 'شامل عملات الميم VIP',
    vip_quarterly: 'شامل عملات الميم VIP',
    vip_annual: 'توفير 36%',
  };

  interface EffectivePlanSpec {
    planId: Exclude<ServerPlanId, 'free'>;
    name: string;
    priceUsd: number;
    durationDays: number;
    roleGranted: 'pro' | 'vip';
    badge: string | null;
    isActive: boolean;
    updatedAt: number | null;
  }

  const resolveEffectivePlanSpec = (planId: Exclude<ServerPlanId, 'free'>): EffectivePlanSpec => {
    const base = SERVER_PLAN_CATALOG[planId];
    const row = stmtGetPlanOverride.get(planId) as
      | {
          plan_id: string;
          name: string;
          price_usd: number;
          badge: string | null;
          is_active: number;
          updated_at: number;
        }
      | undefined;

    if (!row) {
      return {
        planId,
        name: base.name,
        priceUsd: base.priceUsd,
        durationDays: base.durationDays,
        roleGranted: base.roleGranted,
        badge: DEFAULT_PLAN_BADGES[planId] ?? null,
        isActive: true,
        updatedAt: null,
      };
    }

    const normalizedPrice =
      typeof row.price_usd === 'number' && Number.isFinite(row.price_usd) && row.price_usd >= 1
        ? Math.round(row.price_usd * 100) / 100
        : base.priceUsd;

    return {
      planId,
      name: row.name?.trim() || base.name,
      priceUsd: normalizedPrice,
      durationDays: base.durationDays,
      roleGranted: base.roleGranted,
      badge: row.badge !== undefined ? row.badge : DEFAULT_PLAN_BADGES[planId] ?? null,
      isActive: Number(row.is_active) !== 0,
      updatedAt: Number.isFinite(row.updated_at) ? row.updated_at : null,
    };
  };

  const buildEffectivePlanCatalog = (): EffectivePlanSpec[] => {
    const rows = stmtListPlanOverrides.all() as Array<{
      plan_id: string;
      name: string;
      price_usd: number;
      badge: string | null;
      is_active: number;
      updated_at: number;
    }>;
    const byId = new Map(rows.map((r) => [r.plan_id, r]));

    return PLAN_ORDER.map((planId) => {
      const base = SERVER_PLAN_CATALOG[planId];
      const row = byId.get(planId);
      if (!row) {
        return {
          planId,
          name: base.name,
          priceUsd: base.priceUsd,
          durationDays: base.durationDays,
          roleGranted: base.roleGranted,
          badge: DEFAULT_PLAN_BADGES[planId] ?? null,
          isActive: true,
          updatedAt: null,
        };
      }
      const normalizedPrice =
        typeof row.price_usd === 'number' && Number.isFinite(row.price_usd) && row.price_usd >= 1
          ? Math.round(row.price_usd * 100) / 100
          : base.priceUsd;
      return {
        planId,
        name: row.name?.trim() || base.name,
        priceUsd: normalizedPrice,
        durationDays: base.durationDays,
        roleGranted: base.roleGranted,
        badge: row.badge !== undefined ? row.badge : DEFAULT_PLAN_BADGES[planId] ?? null,
        isActive: Number(row.is_active) !== 0,
        updatedAt: Number.isFinite(row.updated_at) ? row.updated_at : null,
      };
    });
  };

  async function dispatchBotMessageAndLog(params: {
    userId: string | null;
    chatId: string | null;
    messageType: 'signal' | 'broadcast' | 'system' | 'welcome';
    title: string;
    body: string;
    replyMarkup?: Record<string, unknown>;
  }): Promise<{ deliveryStatus: 'sent' | 'queued' | 'failed'; messageId?: number; error?: string }> {
    const tokenConfigured = Boolean(resolveTelegramBotToken());
    let deliveryStatus: 'sent' | 'queued' | 'failed' = 'queued';
    let telegramMessageId: number | undefined;
    let errorDetail: string | undefined;

    if (tokenConfigured && params.chatId) {
      const res = await sendTelegramBotMessage(params.chatId, params.body, params.replyMarkup);
      if (res.sent) {
        deliveryStatus = 'sent';
        telegramMessageId = res.messageId;
      } else {
        deliveryStatus = 'failed';
        errorDetail = res.error ?? 'telegram_api_error';
      }
    } else {
      deliveryStatus = 'queued';
      errorDetail = tokenConfigured ? 'awaiting_bot_start' : 'awaiting_bot_token';
    }

    const now = Date.now();
    stmtInsertBotOutbox.run(
      `tgm_${crypto.randomUUID()}`,
      params.userId,
      params.chatId ?? null,
      params.messageType,
      params.title.slice(0, 140),
      params.body.slice(0, 2000),
      deliveryStatus,
      telegramMessageId ?? null,
      errorDetail ?? null,
      now
    );

    return { deliveryStatus, messageId: telegramMessageId, error: errorDetail };
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxySetting());

  // Security Headers & CSP
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()');

    if (IS_PRODUCTION || req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const frameAncestors = IS_PRODUCTION
      ? "'self' https://web.telegram.org https://webk.telegram.org https://webz.telegram.org https://t.me"
      : "'self' https://web.telegram.org https://webk.telegram.org https://webz.telegram.org https://t.me https://aistudio.google.com https://*.usercontent.goog";

    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://telegram.org https://s3.tradingview.com https://*.tradingview.com https://*.tradingview-widget.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.tradingview.com https://*.tradingview-widget.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: mediastream: data:",
      "connect-src 'self' ws: wss: https://*.livekit.cloud wss://*.livekit.cloud https://api.dexscreener.com https://data-api.binance.vision https://api.binance.com https://api.binance.us https://www.okx.com https://api.bybit.com https://open-api.bingx.com https://api.alternative.me https://min-api.cryptocompare.com https://api.coingecko.com https://api.rss2json.com https://ok.surf https://*.tradingview.com wss://*.tradingview.com https://*.tradingview-widget.com wss://stream.binance.com:9443 wss://ws.okx.com:8443",
      "frame-src 'self' https://s3.tradingview.com https://www.tradingview.com https://*.tradingview.com https://www.tradingview-widget.com https://*.tradingview-widget.com https://t.me https://web.telegram.org",
      `frame-ancestors ${frameAncestors}`,
      "base-uri 'self'",
      "object-src 'none'",
    ].join('; ');

    res.setHeader('Content-Security-Policy', csp);
    next();
  });

  const squarePostJsonParser = express.json({ limit: '2mb' });
  const profileJsonParser = express.json({ limit: '768kb' });
  const defaultJsonParser = express.json({ limit: '32kb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/square/posts' && req.method === 'POST') {
      return squarePostJsonParser(req, res, next);
    }
    if (req.path === '/api/auth/profile' && req.method === 'PATCH') {
      return profileJsonParser(req, res, next);
    }
    return defaultJsonParser(req, res, next);
  });
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (
      err instanceof SyntaxError ||
      (typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        ((err as { type?: string }).type === 'entity.parse.failed' ||
          (err as { type?: string }).type === 'entity.too.large'))
    ) {
      if (req.path.startsWith('/api')) {
        res.status(400).json({
          success: false,
          error: 'صيغة JSON غير صالحة أو حجم الطلب يتجاوز الحد المسموح.',
        });
        return;
      }
    }
    next(err);
  });

  let syncSquareUserProfile: ((user: AuthenticatedSessionUser) => void) | null = null;
  const authService = createAuthService(db, {
    checkRateLimit: checkServerRateLimit,
    verifyTelegramInitData: verifyTelegramWebAppInitData,
    resolveTelegramBotToken,
    onProfileUpdated: (updatedUser) => {
      syncSquareUserProfile?.(updatedUser);
    },
  });
  await authService.bootstrapAdminAccounts();
  authService.registerAuthRoutes(app);

  const stmtUpsertSubscriptionFromWallet = db.prepare(`
    INSERT INTO subscriptions (id, user_id, plan, status, expires_at, source, created_at, updated_at)
    VALUES (?, ?, ?, 'active', ?, 'wallet', ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      plan = excluded.plan,
      status = 'active',
      expires_at = excluded.expires_at,
      source = 'wallet',
      updated_at = excluded.updated_at
  `);
  const stmtGetSubscriptionForPurchase = db.prepare(`
    SELECT plan, status, expires_at FROM subscriptions WHERE user_id = ? LIMIT 1
  `);
  const stmtUpdateUserRolePlan = db.prepare(`
    UPDATE users SET role = ?, plan_id = ?, updated_at = ? WHERE id = ?
  `);
  const stmtIncrementUserWithdrawn = db.prepare(`
    UPDATE users
    SET total_withdrawn_usd = ROUND(total_withdrawn_usd + ?, 4),
        updated_at = ?
    WHERE id = ?
  `);

  // Register Meme Coins proxy, signals, watchlist, and admin meme signals manager
  registerMemeRoutes(app, db, authService, {
    checkRateLimit: checkServerRateLimit,
    dispatchBotMessage: dispatchBotMessageAndLog,
  });

  // Register live Forex CFD Gold (XAU/USD) proxy & historical candles
  registerGoldCfdRoutes(app, {
    checkRateLimit: checkServerRateLimit,
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, network: 'BSC_BEP20', timestamp: Date.now() });
  });

  // Real DB-derived stats for the Home trust & landing section
  app.get('/api/platform/stats', (_req: Request, res: Response) => {
    const usersRow = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt?: number } | undefined;
    const activeSubsRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'active' AND (expires_at IS NULL OR expires_at > ?)`
      )
      .get(Date.now()) as { cnt?: number } | undefined;
    const tgRow = stmtCountTelegramLinks.get() as { total?: number } | undefined;
    const depRow = db.prepare(`SELECT COUNT(*) AS cnt FROM deposits`).get() as
      | { cnt?: number }
      | undefined;

    res.json({
      success: true,
      stats: {
        registeredUsers: usersRow?.cnt ?? 0,
        activeVipSubscribers: activeSubsRow?.cnt ?? 0,
        linkedTelegramUsers: tgRow?.total ?? 0,
        verifiedDepositsCount: depRow?.cnt ?? 0,
      },
    });
  });

  const buildPropFirmOverridesMap = () => {
    const rows = stmtListPropFirmOverrides.all() as Array<{
      firm_id: string;
      referral_code: string;
      referral_url: string;
      updated_at: number;
    }>;
    const overrides: Record<
      string,
      { firmId: string; referralCode: string; referralUrl: string; updatedAt: number }
    > = {};
    for (const r of rows) {
      overrides[r.firm_id] = {
        firmId: r.firm_id,
        referralCode: r.referral_code,
        referralUrl: r.referral_url,
        updatedAt: r.updated_at,
      };
    }
    return overrides;
  };

  // Public Prop Firms Overrides Config
  app.get('/api/prop-firms/config', (_req: Request, res: Response) => {
    res.json({
      success: true,
      overrides: buildPropFirmOverridesMap(),
    });
  });

  // Admin-Only: Update Official Prop Firms Referral Codes & Registration URLs
  app.put(
    '/api/admin/prop-firms',
    authService.authenticate,
    authService.requireAdmin,
    (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const body = (req.body ?? {}) as {
        firms?: Array<{ id?: unknown; firmId?: unknown; referralCode?: unknown; referralUrl?: unknown }>;
      };

      if (!Array.isArray(body.firms) || body.firms.length === 0 || body.firms.length > 10) {
        res.status(400).json({ success: false, error: 'بيانات شركات التمويل غير صالحة.' });
        return;
      }

      const validated: Array<{ firmId: string; referralCode: string; referralUrl: string }> = [];
      for (const item of body.firms) {
        const firmId = String(item.firmId ?? item.id ?? '').trim();
        if (!ALLOWED_PROP_FIRM_IDS.has(firmId)) {
          res.status(400).json({ success: false, error: `معرف شركة التمويل غير مدعوم: ${firmId}` });
          return;
        }

        const referralCode = String(item.referralCode ?? '').trim();
        if (!/^[A-Za-z0-9_-]{2,64}$/.test(referralCode)) {
          res.status(400).json({
            success: false,
            error: `كود الإحالة لشركة ${firmId} يجب أن يحتوي على 2–64 حرفاً/رقماً فقط.`,
          });
          return;
        }

        const referralUrlRaw = String(item.referralUrl ?? '').trim();
        if (!referralUrlRaw || referralUrlRaw.length > 350) {
          res.status(400).json({
            success: false,
            error: `رابط التسجيل لشركة ${firmId} مفقود أو طويل جداً.`,
          });
          return;
        }
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(referralUrlRaw);
        } catch {
          res.status(400).json({
            success: false,
            error: `رابط التسجيل لشركة ${firmId} غير صالح.`,
          });
          return;
        }
        if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname) {
          res.status(400).json({
            success: false,
            error: `يجب أن يبدأ رابط التسجيل لشركة ${firmId} ببروتوكول https:// الآمن.`,
          });
          return;
        }

        validated.push({
          firmId,
          referralCode,
          referralUrl: parsedUrl.toString(),
        });
      }

      const now = Date.now();
      try {
        db.exec('BEGIN IMMEDIATE');
        for (const row of validated) {
          stmtUpsertPropFirmOverride.run(
            row.firmId,
            row.referralCode,
            row.referralUrl,
            now,
            authUser.email
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        console.error('[prop-firms] Failed to update overrides:', err);
        res.status(500).json({ success: false, error: 'تعذر حفظ تعديلات شركات التمويل.' });
        return;
      }

      res.json({
        success: true,
        overrides: buildPropFirmOverridesMap(),
      });
    }
  );

  // Admin-Only: Reset Prop Firms Referral Codes & URLs to Built-in Defaults
  app.post(
    '/api/admin/prop-firms/reset',
    authService.authenticate,
    authService.requireAdmin,
    (_req: Request, res: Response) => {
      stmtClearPropFirmOverrides.run();
      res.json({
        success: true,
        overrides: {},
      });
    }
  );

  // Public Effective Subscription Plan Catalog (synced with admin price overrides)
  app.get('/api/plans', (_req: Request, res: Response) => {
    res.json({
      success: true,
      plans: buildEffectivePlanCatalog(),
    });
  });

  // Admin-Only: Update Subscription Plan Prices & Display Metadata
  app.put(
    '/api/admin/plans',
    authService.authenticate,
    authService.requireAdmin,
    (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const body = (req.body ?? {}) as {
        plans?: Array<{
          planId?: unknown;
          priceUsd?: unknown;
          name?: unknown;
          badge?: unknown;
          isActive?: unknown;
        }>;
      };

      if (!Array.isArray(body.plans) || body.plans.length === 0 || body.plans.length > 10) {
        res.status(400).json({ success: false, error: 'بيانات الباقات المطلوب تحديثها غير صالحة.' });
        return;
      }

      const cleanAdminText = (raw: unknown, maxLen: number): string => {
        if (typeof raw !== 'string') return '';
        return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
      };

      const validated: Array<{
        planId: Exclude<ServerPlanId, 'free'>;
        name: string;
        priceUsd: number;
        badge: string | null;
        isActive: number;
      }> = [];

      for (const item of body.plans) {
        const planIdRaw = typeof item.planId === 'string' ? item.planId.trim() : '';
        if (!(planIdRaw in SERVER_PLAN_CATALOG)) {
          res.status(400).json({ success: false, error: `معرف الباقة غير مدعوم: ${planIdRaw}` });
          return;
        }
        const planId = planIdRaw as Exclude<ServerPlanId, 'free'>;
        const currentSpec = resolveEffectivePlanSpec(planId);

        const rawPrice =
          typeof item.priceUsd === 'number' ? item.priceUsd : Number(item.priceUsd);
        if (!Number.isFinite(rawPrice) || rawPrice < 1 || rawPrice > 50_000) {
          res.status(400).json({
            success: false,
            error: `سعر الباقة ${planId} يجب أن يكون بين $1 و $50,000 USDT.`,
          });
          return;
        }
        const priceUsd = Math.round(rawPrice * 100) / 100;

        const nameInput = cleanAdminText(item.name, 120);
        const name = nameInput || currentSpec.name;

        let badge: string | null = currentSpec.badge;
        if (item.badge !== undefined) {
          const cleanBadge = cleanAdminText(item.badge, 60);
          badge = cleanBadge || null;
        }

        const isActive =
          typeof item.isActive === 'boolean' ? (item.isActive ? 1 : 0) : currentSpec.isActive ? 1 : 0;

        validated.push({ planId, name, priceUsd, badge, isActive });
      }

      const now = Date.now();
      try {
        db.exec('BEGIN IMMEDIATE');
        for (const entry of validated) {
          stmtUpsertPlanOverride.run(
            entry.planId,
            entry.name,
            entry.priceUsd,
            entry.badge,
            entry.isActive,
            now,
            authUser.email
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback
        }
        console.error('[plans] Failed to update subscription plans:', err);
        res.status(500).json({ success: false, error: 'تعذر حفظ أسعار الباقات في الخادم.' });
        return;
      }

      res.json({
        success: true,
        plans: buildEffectivePlanCatalog(),
      });
    }
  );

  // Admin-Only: Reset Subscription Plan Prices to Built-in Defaults
  app.post(
    '/api/admin/plans/reset',
    authService.authenticate,
    authService.requireAdmin,
    (_req: Request, res: Response) => {
      stmtClearPlanOverrides.run();
      res.json({
        success: true,
        plans: buildEffectivePlanCatalog(),
      });
    }
  );

  app.get('/api/deposit-config', (_req: Request, res: Response) => {
    res.json({
      network: 'BEP20',
      chainId: 56,
      token: 'USDT',
      contractAddress: OFFICIAL_USDT_BEP20_CONTRACT,
      depositAddress: resolveActiveDepositWallet(),
      decimals: 18,
      minConfirmations: activeMinConfirmations,
      intentTtlMinutes: Math.round(DEPOSIT_INTENT_TTL_MS / 60_000),
    });
  });

  // Protected Deposit History (owner or admin only)
  app.get(
    '/api/deposits/:userId',
    authService.authenticate,
    authService.ownOrAdmin,
    (req: Request, res: Response) => {
      const rawUserId = String(req.params.userId ?? '').trim();
      if (!USER_ID_REGEX.test(rawUserId)) {
        res.status(400).json({ success: false, error: 'معرف المستخدم غير صالح.' });
        return;
      }

      const walletRow = stmtGetWalletBalance.get(rawUserId) as { balance_usd?: number } | undefined;
      const depositRows = stmtListUserDeposits.all(rawUserId) as Array<{
        id: string;
        user_id: string;
        tx_hash: string;
        amount_usd: number;
        token_contract: string;
        sender_address: string | null;
        recipient_address: string;
        block_number: number | null;
        status: string;
        created_at: number;
      }>;

      res.json({
        success: true,
        balanceUsd: typeof walletRow?.balance_usd === 'number' ? walletRow.balance_usd : 0,
        deposits: depositRows.map((row) => ({
          id: row.id,
          userId: row.user_id,
          txHash: row.tx_hash,
          amountUsd: row.amount_usd,
          tokenContract: row.token_contract,
          senderAddress: row.sender_address,
          recipientAddress: row.recipient_address,
          blockNumber: row.block_number,
          status: row.status,
          createdAt: row.created_at,
        })),
      });
    }
  );

  // Deposit Intents: Reserve a unique exact BEP20 USDT amount for authenticated user
  app.get('/api/deposit-intents/me', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const now = Date.now();
    stmtExpireOldIntents.run(now);
    const rows = stmtListOpenUserIntents.all(authUser.id, now) as Array<{
      id: string;
      base_amount_usd: number;
      exact_amount_usd: number;
      status: string;
      expires_at: number;
      created_at: number;
    }>;

    res.json({
      success: true,
      intents: rows.map((r) => ({
        id: r.id,
        baseAmountUsd: r.base_amount_usd,
        exactAmountUsd: r.exact_amount_usd,
        status: r.status,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
        depositAddress: resolveActiveDepositWallet(),
      })),
    });
  });

  app.post('/api/deposit-intent', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const limit = checkServerRateLimit(`dep_intent_${authUser.id}`, 10, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        success: false,
        error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إنشاء طلب إيداع جديد.`,
      });
      return;
    }

    const body = (req.body ?? {}) as { baseAmountUsd?: unknown };
    const rawBase = Number(body.baseAmountUsd);
    if (!Number.isFinite(rawBase) || rawBase < 1 || rawBase > 50_000) {
      res.status(400).json({
        success: false,
        error: 'أدخل مبلغ إيداع أساسي صالح بين $1 و $50,000 USDT.',
      });
      return;
    }
    const baseAmountUsd = Math.round(rawBase * 100) / 100;

    const now = Date.now();
    stmtExpireOldIntents.run(now);
    const openRows = stmtListOpenUserIntents.all(authUser.id, now) as Array<{ id: string }>;
    if (openRows.length >= MAX_OPEN_INTENTS_PER_USER) {
      res.status(409).json({
        success: false,
        error: `لديك ${MAX_OPEN_INTENTS_PER_USER} طلبات إيداع مفتوحة حالياً. أتمّ أحدها أو ألغِه أولاً.`,
      });
      return;
    }

    const expiresAt = now + DEPOSIT_INTENT_TTL_MS;
    let createdIntent: { id: string; exactAmountUsd: number } | null = null;

    for (let attempt = 0; attempt < 15; attempt += 1) {
      const microSuffix = crypto.randomInt(1, 1000); // 0.0001 .. 0.0999
      const exactAmountUsd = Math.round((baseAmountUsd + microSuffix / 10000) * 10000) / 10000;
      const exactWei = usd4ToWei18(exactAmountUsd).toString();
      const id = `dint_${crypto.randomUUID().slice(0, 12)}`;
      try {
        stmtInsertDepositIntent.run(
          id,
          authUser.id,
          baseAmountUsd,
          exactAmountUsd,
          exactWei,
          expiresAt,
          now
        );
        createdIntent = { id, exactAmountUsd };
        break;
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          continue;
        }
        res.status(500).json({ success: false, error: 'تعذر حجز مبلغ الإيداع الفريد.' });
        return;
      }
    }

    if (!createdIntent) {
      res.status(503).json({
        success: false,
        error: 'تعذر حجز مبلغ فريد حالياً. يرجى المحاولة مرة أخرى.',
      });
      return;
    }

    res.status(201).json({
      success: true,
      intent: {
        id: createdIntent.id,
        baseAmountUsd,
        exactAmountUsd: createdIntent.exactAmountUsd,
        expiresAt,
        depositAddress: resolveActiveDepositWallet(),
        minConfirmations: activeMinConfirmations,
      },
    });
  });

  app.delete('/api/deposit-intents/:id', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const id = String(req.params.id ?? '').trim();
    stmtCancelUserIntent.run(id, authUser.id);
    res.json({ success: true });
  });

  // Verify On-Chain BEP20 Deposit against user's open deposit intent + confirmations
  app.post('/api/verify-deposit', authService.authenticate, async (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const rawUserId = authUser.id;
    const body = (req.body ?? {}) as { txHash?: unknown };
    const rawTxHash = typeof body.txHash === 'string' ? body.txHash.trim() : '';

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const ipLimit = checkServerRateLimit(`verify_ip_${clientIp}`, 12, 60_000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        success: false,
        error: `تم تجاوز الحد المسموح لطلبات التحقق. يرجى الانتظار ${ipLimit.retryAfterSec} ثانية.`,
      });
      return;
    }

    const userLimit = checkServerRateLimit(`verify_user_${rawUserId}`, 6, 60_000);
    if (!userLimit.allowed) {
      res.status(429).json({
        success: false,
        error: `يرجى الانتظار ${userLimit.retryAfterSec} ثانية قبل إعادة فحص معاملة جديدة.`,
      });
      return;
    }

    if (!TX_HASH_REGEX.test(rawTxHash)) {
      res.status(400).json({
        success: false,
        error:
          'صيغة رقم المعاملة (TxHash) غير صالحة — يجب أن تبدأ بـ 0x وتحتوي على 64 خانة سداسية عشرية.',
      });
      return;
    }

    const normalizedTxHash = rawTxHash.toLowerCase();
    const existing = stmtFindDepositByHash.get(normalizedTxHash) as
      | { id: string; user_id: string }
      | undefined;
    if (existing) {
      res.status(409).json({ success: false, error: 'تم استخدام رقم المعاملة هذا مسبقاً' });
      return;
    }

    const now = Date.now();
    stmtExpireOldIntents.run(now);
    const openIntents = stmtListOpenUserIntents.all(rawUserId, now) as Array<{
      id: string;
      exact_amount_usd: number;
      exact_amount_wei: string;
    }>;

    if (openIntents.length === 0) {
      res.status(422).json({
        success: false,
        error: 'يرجى إنشاء "مبلغ إيداع فريد" أولاً قبل إرسال التحويل وتأكيد TxHash.',
      });
      return;
    }

    let receipt = null;
    let latestBlockNumber: number | null = null;
    try {
      const rpcResult = await activeFetchBscReceipt(normalizedTxHash);
      receipt = rpcResult.receipt;
      latestBlockNumber = rpcResult.latestBlockNumber;
    } catch {
      res.status(502).json({
        success: false,
        error: 'تعذر الاتصال بشبكة BSC حالياً. يرجى المحاولة بعد لحظات.',
      });
      return;
    }

    if (!receipt) {
      res.status(404).json({
        success: false,
        error:
          'لم يتم العثور على المعاملة على شبكة BSC أو أنها لا تزال قيد التأكيد. يرجى الانتظار دقيقة والمحاولة مجدداً.',
      });
      return;
    }

    if (receipt.status?.toLowerCase() !== '0x1') {
      res.status(422).json({
        success: false,
        error: 'المعاملة فشلت على شبكة البلوكشين (Failed) ولا يمكن اعتمادها للشحن.',
      });
      return;
    }

    const parsedBlockNumber =
      typeof receipt.blockNumber === 'string' && /^0x[0-9a-fA-F]+$/.test(receipt.blockNumber)
        ? Number.parseInt(receipt.blockNumber, 16)
        : null;

    if (parsedBlockNumber === null || latestBlockNumber === null) {
      res.status(422).json({
        success: false,
        error: 'تعذر التحقق من عدد تأكيدات الشبكة لهذه المعاملة حالياً.',
      });
      return;
    }

    const confirmations = Math.max(0, latestBlockNumber - parsedBlockNumber + 1);
    if (confirmations < activeMinConfirmations) {
      res.status(409).json({
        success: false,
        error: `المعاملة بانتظار تأكيدات الشبكة (${confirmations}/${activeMinConfirmations} تأكيد). يرجى إعادة المحاولة بعد ثوانٍ.`,
      });
      return;
    }

    const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
    const usdtTransferLogs = logs.filter(
      (log) =>
        typeof log.address === 'string' &&
        log.address.toLowerCase() === OFFICIAL_USDT_BEP20_CONTRACT &&
        Array.isArray(log.topics) &&
        log.topics.length >= 3 &&
        typeof log.topics[0] === 'string' &&
        log.topics[0].toLowerCase() === TRANSFER_EVENT_TOPIC
    );

    if (usdtTransferLogs.length === 0) {
      res.status(422).json({
        success: false,
        error: 'هذه المعاملة لا تحتوي على تحويل لعملة USDT الرسمية على شبكة BEP20.',
      });
      return;
    }

    const depositWalletLower = resolveActiveDepositWallet().toLowerCase();
    const matchingDepositLogs = usdtTransferLogs.filter(
      (log) => extractAddressFromTopic(log.topics?.[2]) === depositWalletLower
    );

    if (matchingDepositLogs.length === 0) {
      res.status(422).json({
        success: false,
        error: 'عنوان المحفظة المستلمة في المعاملة لا يطابق عنوان إيداع المنصة المعتمد (USDT BEP20).',
      });
      return;
    }

    let totalAmountWei = 0n;
    let senderAddress: string | null = null;
    for (const log of matchingDepositLogs) {
      totalAmountWei += parseUsdt18AmountFromHex(log.data);
      if (!senderAddress) {
        senderAddress = extractAddressFromTopic(log.topics?.[1]);
      }
    }

    const verifiedAmountUsd = wei18ToUsdNumber(totalAmountWei);
    const matchingIntent = openIntents.find(
      (intent) =>
        intent.exact_amount_wei === totalAmountWei.toString() ||
        Math.abs(intent.exact_amount_usd - verifiedAmountUsd) < 0.00005
    );

    if (!matchingIntent) {
      res.status(422).json({
        success: false,
        error: `المبلغ المحوّل ($${verifiedAmountUsd.toFixed(4)}) لا يطابق أي مبلغ إيداع فريد مفتوح لهذا الحساب.`,
      });
      return;
    }

    const depositId = `dep_${crypto.randomUUID()}`;
    let newBalanceUsd = verifiedAmountUsd;
    try {
      db.exec('BEGIN IMMEDIATE');
      const intentConsume = stmtCompleteIntent.run(normalizedTxHash, now, matchingIntent.id);
      if (intentConsume.changes === 0) {
        throw new Error('INTENT_ALREADY_CONSUMED');
      }
      stmtInsertDeposit.run(
        depositId,
        rawUserId,
        normalizedTxHash,
        verifiedAmountUsd,
        OFFICIAL_USDT_BEP20_CONTRACT,
        senderAddress,
        depositWalletLower,
        parsedBlockNumber,
        now
      );
      stmtUpsertWalletCredit.run(rawUserId, verifiedAmountUsd, now);
      const walletRow = stmtGetWalletBalance.get(rawUserId) as
        | { balance_usd?: number }
        | undefined;
      newBalanceUsd =
        typeof walletRow?.balance_usd === 'number' ? walletRow.balance_usd : verifiedAmountUsd;
      stmtInsertWalletLedger.run(
        `ldg_${crypto.randomUUID()}`,
        rawUserId,
        'deposit',
        verifiedAmountUsd,
        newBalanceUsd,
        depositId,
        JSON.stringify({ txHash: normalizedTxHash, confirmations }),
        now
      );
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback
      }
      if (isUniqueConstraintError(err)) {
        res.status(409).json({ success: false, error: 'تم استخدام رقم المعاملة هذا مسبقاً' });
        return;
      }
      res.status(500).json({
        success: false,
        error: 'حدث خطأ أثناء تسجيل المعاملة في قاعدة البيانات.',
      });
      return;
    }

    res.json({
      success: true,
      amountUsd: verifiedAmountUsd,
      newBalanceUsd,
      confirmations,
      deposit: {
        id: depositId,
        userId: rawUserId,
        txHash: normalizedTxHash,
        amountUsd: verifiedAmountUsd,
        tokenContract: OFFICIAL_USDT_BEP20_CONTRACT,
        senderAddress,
        recipientAddress: depositWalletLower,
        blockNumber: parsedBlockNumber,
        status: 'completed',
        createdAt: now,
      },
      message: `تم التحقق الفوري (${confirmations} تأكيد BSC) وإضافة $${verifiedAmountUsd.toFixed(4)} USDT إلى رصيدك.`,
    });
  });

  // Atomic Subscription Purchase from Server Wallet Balance
  app.post('/api/subscriptions/purchase', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const body = (req.body ?? {}) as { planId?: unknown };
    const planId = typeof body.planId === 'string' ? body.planId.trim() : '';

    if (!(planId in SERVER_PLAN_CATALOG)) {
      res.status(400).json({ success: false, error: 'خطة الاشتراك المختارة غير صالحة.' });
      return;
    }

    const typedPlan = planId as Exclude<ServerPlanId, 'free'>;
    const now = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    let planSpec: EffectivePlanSpec;

    try {
      db.exec('BEGIN IMMEDIATE');
      planSpec = resolveEffectivePlanSpec(typedPlan);
      if (!planSpec.isActive) {
        db.exec('ROLLBACK');
        res.status(409).json({
          success: false,
          error: 'هذه الباقة متوقفة مؤقتاً من الإدارة.',
        });
        return;
      }

      const currentSub = stmtGetSubscriptionForPurchase.get(authUser.id) as
        | { plan?: string; status?: string; expires_at?: number | null }
        | undefined;
      const isCurrentActive = Boolean(
        currentSub &&
          currentSub.status === 'active' &&
          (currentSub.expires_at === null ||
            currentSub.expires_at === undefined ||
            currentSub.expires_at > now)
      );
      const currentTier: 'vip' | 'pro' | 'free' =
        isCurrentActive && typeof currentSub?.plan === 'string'
          ? currentSub.plan.startsWith('vip')
            ? 'vip'
            : currentSub.plan.startsWith('pro')
            ? 'pro'
            : 'free'
          : 'free';

      if (isCurrentActive && currentTier === 'vip' && planSpec.roleGranted === 'pro') {
        db.exec('ROLLBACK');
        res.status(409).json({
          success: false,
          error: 'لا يمكن تخفيض باقة VIP النشطة إلى Pro قبل انتهائها.',
        });
        return;
      }

      let baseExpiry = now;
      if (isCurrentActive && currentTier === planSpec.roleGranted && currentSub?.expires_at) {
        // Same-tier renewal preserves remaining active days
        baseExpiry = Math.max(now, currentSub.expires_at);
      } else {
        // Fresh activation or Pro -> VIP upgrade starts from now (no carrying Pro days onto VIP)
        baseExpiry = now;
      }
      const nextExpiry = baseExpiry + planSpec.durationDays * DAY_MS;

      const debit = stmtDebitWallet.run(planSpec.priceUsd, now, authUser.id, planSpec.priceUsd);
      if (debit.changes === 0) {
        db.exec('ROLLBACK');
        res.status(402).json({
          success: false,
          error: `رصيد محفظتك الحالي غير كافٍ (المطلوب $${planSpec.priceUsd} USDT). قم بشحن الرصيد بـ USDT BEP20 أولاً.`,
        });
        return;
      }

      const walletAfterRow = stmtGetWalletBalance.get(authUser.id) as
        | { balance_usd?: number }
        | undefined;
      const balanceAfter =
        typeof walletAfterRow?.balance_usd === 'number' ? walletAfterRow.balance_usd : 0;
      const orderId = `ord_${crypto.randomUUID().slice(0, 12)}`;

      stmtUpsertSubscriptionFromWallet.run(
        `sub_${crypto.randomUUID()}`,
        authUser.id,
        typedPlan,
        nextExpiry,
        now,
        now
      );
      if (!authUser.isAdmin) {
        stmtUpdateUserRolePlan.run(planSpec.roleGranted, typedPlan, now, authUser.id);
      }
      stmtInsertSubscriptionOrder.run(
        orderId,
        authUser.id,
        typedPlan,
        planSpec.priceUsd,
        'WALLET_BALANCE',
        now
      );
      stmtInsertWalletLedger.run(
        `ldg_${crypto.randomUUID()}`,
        authUser.id,
        'subscription_purchase',
        -planSpec.priceUsd,
        balanceAfter,
        orderId,
        JSON.stringify({ planId: typedPlan, roleGranted: planSpec.roleGranted }),
        now
      );
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback
      }
      res.status(500).json({ success: false, error: 'تعذر إتمام عملية الاشتراك.' });
      return;
    }

    const updatedUser = authService.getUserById(authUser.id);
    res.json({
      success: true,
      user: updatedUser,
      message: `تم خصم $${planSpec.priceUsd} USDT وتفعيل ${planSpec.name} فوراً.`,
    });
  });

  // Protected wallet debit (session user only)
  app.post('/api/wallet/debit', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const body = (req.body ?? {}) as { amountUsd?: unknown };
    const rawAmount = typeof body.amountUsd === 'number' ? body.amountUsd : Number(body.amountUsd);

    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 50_000) {
      res.status(400).json({ success: false, error: 'بيانات الخصم غير صالحة.' });
      return;
    }

    const cleanAmount = Math.round(rawAmount * 10000) / 10000;
    const now = Date.now();
    try {
      db.exec('BEGIN IMMEDIATE');
      const result = stmtDebitWallet.run(cleanAmount, now, authUser.id, cleanAmount);
      const walletRow = stmtGetWalletBalance.get(authUser.id) as
        | { balance_usd?: number }
        | undefined;
      const balanceAfter =
        typeof walletRow?.balance_usd === 'number' ? walletRow.balance_usd : 0;
      if (result.changes > 0) {
        stmtInsertWalletLedger.run(
          `ldg_${crypto.randomUUID()}`,
          authUser.id,
          'wallet_debit',
          -cleanAmount,
          balanceAfter,
          null,
          null,
          now
        );
      }
      db.exec('COMMIT');
      res.json({
        success: true,
        debited: result.changes > 0,
        balanceUsd: balanceAfter,
      });
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      res.status(500).json({ success: false, error: 'تعذر تحديث الرصيد.' });
    }
  });

  // ---------------- Withdrawals & Server Hold/Refund Flows ----------------
  const formatWithdrawalRow = (row: {
    id: string;
    user_id: string;
    user_name: string;
    user_email: string;
    telegram_handle: string | null;
    amount_usd: number;
    network: string;
    wallet_address: string;
    status: 'pending' | 'approved' | 'rejected';
    created_at: number;
    processed_at: number | null;
    reviewed_by: string | null;
  }) => ({
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    telegramHandle: row.telegram_handle || 'غير محدد',
    amountUsd: row.amount_usd,
    network: 'USDT_BEP20' as const,
    walletAddress: row.wallet_address,
    status: row.status,
    createdAt: row.created_at,
    processedAt: row.processed_at ?? undefined,
    reviewedBy: row.reviewed_by ?? undefined,
  });

  app.get('/api/withdrawals/me', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const rows = stmtListUserWithdrawals.all(authUser.id) as Array<
      Parameters<typeof formatWithdrawalRow>[0]
    >;
    res.json({
      success: true,
      withdrawals: rows.map(formatWithdrawalRow),
    });
  });

  app.post('/api/withdrawals', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const limit = checkServerRateLimit(`wd_${authUser.id}`, 5, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        success: false,
        error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إرسال طلب سحب جديد.`,
      });
      return;
    }

    const body = (req.body ?? {}) as { amountUsd?: unknown; walletAddress?: unknown };
    const rawAmount = typeof body.amountUsd === 'number' ? body.amountUsd : Number(body.amountUsd);
    const amountUsd = Math.round(rawAmount * 100) / 100;
    const walletAddress = typeof body.walletAddress === 'string' ? body.walletAddress.trim() : '';

    if (!Number.isFinite(amountUsd) || amountUsd < 20 || amountUsd > 50_000) {
      res.status(400).json({
        success: false,
        error: 'الحد الأدنى لطلب السحب هو $20 والحد الأقصى $50,000.',
      });
      return;
    }

    if (!ADDRESS_REGEX.test(walletAddress)) {
      res.status(400).json({
        success: false,
        error: 'يرجى إدخال عنوان محفظة BEP20 صحيح يبدأ بـ 0x (42 رمزاً سداسياً).',
      });
      return;
    }

    const wdId = `wd_${crypto.randomUUID()}`;
    const now = Date.now();
    let balanceAfter = 0;

    try {
      db.exec('BEGIN IMMEDIATE');
      const debit = stmtDebitWallet.run(amountUsd, now, authUser.id, amountUsd);
      if (debit.changes === 0) {
        db.exec('ROLLBACK');
        res.status(402).json({
          success: false,
          error: 'الرصيد المتاح لا يكفي هذا الطلب.',
        });
        return;
      }

      const walletRow = stmtGetWalletBalance.get(authUser.id) as
        | { balance_usd?: number }
        | undefined;
      balanceAfter = typeof walletRow?.balance_usd === 'number' ? walletRow.balance_usd : 0;

      stmtInsertWithdrawal.run(
        wdId,
        authUser.id,
        authUser.name,
        authUser.email,
        authUser.telegramHandle ?? null,
        amountUsd,
        walletAddress,
        now
      );
      stmtInsertWalletLedger.run(
        `ldg_${crypto.randomUUID()}`,
        authUser.id,
        'withdrawal_hold',
        -amountUsd,
        balanceAfter,
        wdId,
        JSON.stringify({ walletAddress }),
        now
      );
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback
      }
      res.status(500).json({ success: false, error: 'تعذر تسجيل طلب السحب.' });
      return;
    }

    const inserted = stmtFindWithdrawalById.get(wdId) as Parameters<typeof formatWithdrawalRow>[0];
    res.status(201).json({
      success: true,
      balanceUsd: balanceAfter,
      withdrawal: formatWithdrawalRow(inserted),
    });
  });

  app.get(
    '/api/admin/withdrawals',
    authService.authenticate,
    authService.requireAdmin,
    (_req: Request, res: Response) => {
      const rows = stmtListAllWithdrawals.all() as Array<
        Parameters<typeof formatWithdrawalRow>[0]
      >;
      res.json({
        success: true,
        withdrawals: rows.map(formatWithdrawalRow),
      });
    }
  );

  app.post(
    '/api/admin/withdrawals/:id/review',
    authService.authenticate,
    authService.requireAdmin,
    (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const wdId = String(req.params.id ?? '').trim();
      const body = (req.body ?? {}) as { decision?: unknown };
      const decision =
        body.decision === 'approved' || body.decision === 'rejected' ? body.decision : null;

      if (!decision) {
        res.status(400).json({ success: false, error: 'قرار المراجعة غير صالح.' });
        return;
      }

      const now = Date.now();
      try {
        db.exec('BEGIN IMMEDIATE');
        const existing = stmtFindWithdrawalById.get(wdId) as
          | Parameters<typeof formatWithdrawalRow>[0]
          | undefined;
        if (!existing) {
          db.exec('ROLLBACK');
          res.status(404).json({ success: false, error: 'طلب السحب غير موجود.' });
          return;
        }

        const updateRes = stmtApproveOrRejectWithdrawal.run(decision, now, authUser.email, wdId);
        if (updateRes.changes === 0) {
          db.exec('ROLLBACK');
          res.status(409).json({
            success: false,
            error: 'تمت معالجة طلب السحب هذا مسبقاً ولا يمكن تعديله.',
          });
          return;
        }

        if (decision === 'approved') {
          stmtIncrementUserWithdrawn.run(existing.amount_usd, now, existing.user_id);
        } else {
          stmtUpsertWalletCredit.run(existing.user_id, existing.amount_usd, now);
          const walletRow = stmtGetWalletBalance.get(existing.user_id) as
            | { balance_usd?: number }
            | undefined;
          const balanceAfter =
            typeof walletRow?.balance_usd === 'number'
              ? walletRow.balance_usd
              : existing.amount_usd;
          stmtInsertWalletLedger.run(
            `ldg_${crypto.randomUUID()}`,
            existing.user_id,
            'withdrawal_refund',
            existing.amount_usd,
            balanceAfter,
            existing.id,
            JSON.stringify({ reviewedBy: authUser.email }),
            now
          );
        }
        db.exec('COMMIT');
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback
        }
        res.status(500).json({ success: false, error: 'تعذر تحديث حالة طلب السحب.' });
        return;
      }

      const updated = stmtFindWithdrawalById.get(wdId) as Parameters<typeof formatWithdrawalRow>[0];
      res.json({
        success: true,
        withdrawal: formatWithdrawalRow(updated),
      });
    }
  );

  // ---------------- Phase 1 Server-Side VIP Signal Gating (Feature Flagged, OFF by default) ----------------
  app.get('/api/signals/vip', (req: Request, res: Response) => {
    if (!vipSignalsFlag) {
      res.status(503).json({
        success: false,
        enabled: false,
        featureFlag: 'ENABLE_SERVER_VIP_SIGNALS',
        error: 'بوابة إشارات VIP الخادمية غير مفعّلة حالياً (ENABLE_SERVER_VIP_SIGNALS=false).',
      });
      return;
    }

    authService.authenticate(req, res, () => {
      authService.requireVipOrAdmin(req, res, () => {
        const authUser = (req as AuthenticatedRequest).authUser!;
        res.json({
          success: true,
          enabled: true,
          tier: authUser.isAdmin ? 'ADMIN' : 'VIP',
          vipPairs: [
            'XAUUSD',
            'BTCUSDT',
            'ETHUSDT',
            'SOLUSDT',
            'TAOUSDT',
            'INJUSDT',
            'AAVEUSDT',
            'RENDERUSDT',
            'ONDOUSDT',
            'LTCUSDT',
            'APTUSDT',
            'ARBUSDT',
            'FETUSDT',
            'HBARUSDT',
            'BCHUSDT',
            'DOGEUSDT',
          ],
          serverTimestamp: Date.now(),
        });
      });
    });
  });

  // ---------------- Website <-> Telegram Bot Linkage Routes ----------------
  app.get('/api/telegram/config', (_req: Request, res: Response) => {
    const countRow = stmtCountTelegramLinks.get() as { total?: number } | undefined;
    res.json({
      success: true,
      botUsername: resolveTelegramBotUsername(),
      botApiConfigured: Boolean(resolveTelegramBotToken()),
      linkedUsersCount: typeof countRow?.total === 'number' ? countRow.total : 0,
    });
  });

  app.get(
    '/api/telegram/status/:userId',
    authService.authenticate,
    authService.ownOrAdmin,
    (req: Request, res: Response) => {
      const rawUserId = String(req.params.userId ?? '').trim();
      if (!USER_ID_REGEX.test(rawUserId)) {
        res.status(400).json({ success: false, error: 'معرف المستخدم غير صالح.' });
        return;
      }

      const row = stmtGetTelegramLinkByUser.get(rawUserId) as TelegramLinkRow | undefined;
      const outboxRows = stmtListUserBotOutbox.all(rawUserId) as Array<{
        id: string;
        message_type: string;
        title: string;
        body: string;
        delivery_status: string;
        telegram_message_id: number | null;
        error_detail: string | null;
        created_at: number;
      }>;

      res.json({
        success: true,
        botUsername: resolveTelegramBotUsername(),
        botApiConfigured: Boolean(resolveTelegramBotToken()),
        linked: Boolean(row && (row.telegram_chat_id || row.telegram_user_id)),
        link: row
          ? {
              userId: row.user_id,
              telegramUserId: row.telegram_user_id,
              telegramChatId: row.telegram_chat_id,
              telegramUsername: row.telegram_username,
              alertsEnabled: row.alerts_enabled === 1,
              signalPushEnabled: row.signal_push_enabled === 1,
              linkedVia: row.linked_via,
              linkedAt: row.linked_at,
              updatedAt: row.updated_at,
            }
          : null,
        outbox: outboxRows.map((item) => ({
          id: item.id,
          messageType: item.message_type,
          title: item.title,
          body: item.body,
          deliveryStatus: item.delivery_status,
          telegramMessageId: item.telegram_message_id,
          errorDetail: item.error_detail,
          createdAt: item.created_at,
        })),
      });
    }
  );

  app.post('/api/telegram/link-token', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const rawUserId = authUser.id;

    const limit = checkServerRateLimit(`tg_token_${rawUserId}`, 8, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        success: false,
        error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل توليد رمز ربط جديد.`,
      });
      return;
    }

    const now = Date.now();
    stmtPurgeExpiredLinkTokens.run(now, now - LINK_TOKEN_TTL_MS);

    const token = crypto.randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = now + LINK_TOKEN_TTL_MS;
    const botUsername = resolveTelegramBotUsername();
    const planLabel =
      authUser.role === 'vip'
        ? 'باقة VIP'
        : authUser.role === 'pro'
        ? 'باقة Pro'
        : authUser.isAdmin
        ? 'الإدارة'
        : 'الخطة المجانية';

    stmtInsertLinkToken.run(
      token,
      rawUserId,
      authUser.email,
      authUser.name,
      planLabel,
      expiresAt,
      now
    );

    res.json({
      success: true,
      token,
      botUsername,
      startCommand: `/start link_${token}`,
      deepLinkUrl: `https://t.me/${botUsername}?start=${encodeURIComponent(`link_${token}`)}`,
      expiresAt,
    });
  });

  // Sync session strictly from verified initData or update notification toggles for session user
  app.post('/api/telegram/sync-session', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    const rawUserId = authUser.id;
    const body = (req.body ?? {}) as {
      initData?: unknown;
      alertsEnabled?: unknown;
      signalPushEnabled?: unknown;
    };

    const botToken = resolveTelegramBotToken();
    const rawInitData = typeof body.initData === 'string' ? body.initData.trim() : '';

    let verifiedTgUserId: string | null = null;
    let verifiedTgUsername: string | null = null;
    let linkedVia: 'miniapp' | 'web' = 'web';

    if (rawInitData) {
      if (!botToken) {
        res.status(503).json({
          success: false,
          error: 'يتطلب التحقق من Telegram Mini App وجود TELEGRAM_BOT_TOKEN على الخادم.',
        });
        return;
      }
      const check = verifyTelegramWebAppInitData(rawInitData, botToken);
      if (!check.valid) {
        res.status(401).json({
          success: false,
          error: 'فشل التحقق من توقيع جلسة Telegram Mini App.',
        });
        return;
      }
      verifiedTgUserId = check.user?.id ?? null;
      verifiedTgUsername = check.user?.username ?? null;
      linkedVia = 'miniapp';
    }

    const existing = stmtGetTelegramLinkByUser.get(rawUserId) as TelegramLinkRow | undefined;
    if (!existing && !verifiedTgUserId) {
      res.json({
        success: true,
        linked: false,
        link: null,
      });
      return;
    }

    const alertsEnabled =
      typeof body.alertsEnabled === 'boolean'
        ? body.alertsEnabled
          ? 1
          : 0
        : existing?.alerts_enabled ?? 1;
    const signalPushEnabled =
      typeof body.signalPushEnabled === 'boolean'
        ? body.signalPushEnabled
          ? 1
          : 0
        : existing?.signal_push_enabled ?? 1;

    const now = Date.now();
    try {
      db.exec('BEGIN IMMEDIATE');
      if (verifiedTgUserId) {
        stmtClearConflictingTgUser.run(verifiedTgUserId, rawUserId);
      }
      stmtUpsertTelegramLink.run(
        rawUserId,
        verifiedTgUserId ?? existing?.telegram_user_id ?? null,
        existing?.telegram_chat_id ?? null,
        verifiedTgUsername ?? existing?.telegram_username ?? null,
        alertsEnabled,
        signalPushEnabled,
        existing?.linked_via === 'bot_token' ? 'bot_token' : linkedVia,
        existing?.linked_at ?? now,
        now
      );
      db.exec('COMMIT');
    } catch {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ success: false, error: 'تعذر مزامنة ربط تيليغرام.' });
      return;
    }

    const updated = stmtGetTelegramLinkByUser.get(rawUserId) as TelegramLinkRow | undefined;
    res.json({
      success: true,
      linked: Boolean(updated && (updated.telegram_chat_id || updated.telegram_user_id)),
      link: updated
        ? {
            userId: updated.user_id,
            telegramUserId: updated.telegram_user_id,
            telegramChatId: updated.telegram_chat_id,
            telegramUsername: updated.telegram_username,
            alertsEnabled: updated.alerts_enabled === 1,
            signalPushEnabled: updated.signal_push_enabled === 1,
            linkedVia: updated.linked_via,
            linkedAt: updated.linked_at,
            updatedAt: updated.updated_at,
          }
        : null,
    });
  });

  app.post('/api/telegram/unlink', authService.authenticate, (req: Request, res: Response) => {
    const authUser = (req as AuthenticatedRequest).authUser!;
    stmtDeleteTelegramLink.run(authUser.id);
    res.json({ success: true });
  });

  app.post(
    '/api/telegram/push-signal',
    authService.authenticate,
    async (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const rawUserId = authUser.id;
      const body = (req.body ?? {}) as {
        pair?: unknown;
        displayName?: unknown;
        direction?: unknown;
        timeframe?: unknown;
        entryRange?: unknown;
        tp1?: unknown;
        tp2?: unknown;
        tp3?: unknown;
        stopLoss?: unknown;
        riskReward?: unknown;
      };

      const limit = checkServerRateLimit(`tg_push_${rawUserId}`, 10, 60_000);
      if (!limit.allowed) {
        res.status(429).json({
          success: false,
          error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إرسال توصية جديدة.`,
        });
        return;
      }

      const link = stmtGetTelegramLinkByUser.get(rawUserId) as TelegramLinkRow | undefined;
      if (!link || !link.telegram_chat_id) {
        res.status(400).json({
          success: false,
          error: 'أكمل ربط محادثة بوت تيليغرام عبر أمر /start من صفحة "حسابي والبوت" أولاً.',
        });
        return;
      }
      if (link.signal_push_enabled === 0) {
        res.status(400).json({
          success: false,
          error: 'تم تعطيل إشعارات التوصيات في إعدادات البوت الخاصة بك.',
        });
        return;
      }

      const displayName = sanitizeShortText(body.displayName, 60) || sanitizeShortText(body.pair, 32);
      const direction = body.direction === 'SELL' ? 'بيع SELL' : 'شراء BUY';
      const timeframe = sanitizeShortText(body.timeframe, 12) || '15m';
      const entryRange = sanitizeShortText(body.entryRange, 64);
      const tp1 = sanitizeShortText(body.tp1, 32);
      const tp2 = sanitizeShortText(body.tp2, 32);
      const tp3 = sanitizeShortText(body.tp3, 32);
      const stopLoss = sanitizeShortText(body.stopLoss, 32);
      const riskReward = sanitizeShortText(body.riskReward, 24);

      if (!displayName || !entryRange || !tp1 || !stopLoss) {
        res.status(400).json({ success: false, error: 'بيانات التوصية غير مكتملة.' });
        return;
      }

      const title = `توصية ${displayName} (${direction} · ${timeframe})`;
      const text = [
        `Alliance-strategy | ${title}`,
        `نطاق الدخول: ${entryRange}`,
        `الأهداف: TP1 ${tp1} | TP2 ${tp2} | TP3 ${tp3}`,
        `وقف الخسارة (SL): ${stopLoss}`,
        riskReward ? `نسبة العائد للمخاطرة: ${riskReward}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const result = await dispatchBotMessageAndLog({
        userId: rawUserId,
        chatId: link.telegram_chat_id,
        messageType: 'signal',
        title,
        body: text,
        replyMarkup: {
          inline_keyboard: [[{ text: 'فتح المنصة والشارت المباشر', url: resolvePublicAppUrl(req) }]],
        },
      });

      res.json({
        success: true,
        deliveryStatus: result.deliveryStatus,
        telegramMessageId: result.messageId ?? null,
        reason: result.error ?? null,
        message:
          result.deliveryStatus === 'sent'
            ? 'تم إرسال التوصية مباشرة إلى محادثة بوت تيليغرام الخاصة بك.'
            : 'تم تسجيل التوصية في طابور البوت بانتظار استجابة Telegram API.',
      });
    }
  );

  // Admin-Only Telegram Broadcast
  app.post(
    '/api/telegram/broadcast',
    authService.authenticate,
    authService.requireAdmin,
    async (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const body = (req.body ?? {}) as {
        title?: unknown;
        message?: unknown;
        userIds?: unknown;
      };

      const limit = checkServerRateLimit(`tg_bcast_${authUser.id}`, 10, 60_000);
      if (!limit.allowed) {
        res.status(429).json({
          success: false,
          error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إرسال بث جديد.`,
        });
        return;
      }

      const title = sanitizeShortText(body.title, 120);
      const message = sanitizeShortText(body.message, 800);
      if (title.length < 3 || message.length < 5) {
        res.status(400).json({ success: false, error: 'نص الإشعار غير مكتمل.' });
        return;
      }

      const targetIds = Array.isArray(body.userIds)
        ? new Set(body.userIds.filter((id): id is string => typeof id === 'string'))
        : null;

      const allLinked = stmtListAlertSubscribers.all() as Array<{
        user_id: string;
        telegram_user_id: string | null;
        telegram_chat_id: string | null;
        telegram_username: string | null;
      }>;

      const recipients = targetIds
        ? allLinked.filter((r) => targetIds.has(r.user_id))
        : allLinked;

      const formatted = `[Alliance-strategy] ${title}\n\n${message}`;
      let sentCount = 0;
      let queuedCount = 0;
      let failedCount = 0;

      for (const sub of recipients) {
        const outcome = await dispatchBotMessageAndLog({
          userId: sub.user_id,
          chatId: sub.telegram_chat_id,
          messageType: 'broadcast',
          title,
          body: formatted,
        });
        if (outcome.deliveryStatus === 'sent') sentCount += 1;
        else if (outcome.deliveryStatus === 'queued') queuedCount += 1;
        else failedCount += 1;
      }

      res.json({
        success: true,
        totalLinked: recipients.length,
        sentCount,
        queuedCount,
        failedCount,
        botApiConfigured: Boolean(resolveTelegramBotToken()),
      });
    }
  );

  // Webhook Handler shared between /api/telegram/webhook and /api/webhook
  const handleTelegramWebhook = async (req: Request, res: Response) => {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '';
    if (IS_PRODUCTION && !expectedSecret) {
      res.status(503).json({
        ok: false,
        error: 'TELEGRAM_WEBHOOK_SECRET is required in production.',
      });
      return;
    }

    if (expectedSecret) {
      const provided = String(req.headers['x-telegram-bot-api-secret-token'] ?? '');
      const a = Buffer.from(expectedSecret, 'utf8');
      const b = Buffer.from(provided, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ ok: false, error: 'Invalid webhook secret' });
        return;
      }
    }

    const update = (req.body ?? {}) as {
      message?: {
        text?: string;
        chat?: { id?: number | string };
        from?: { id?: number | string; username?: string; first_name?: string };
      };
    };

    const msg = update.message;
    const chatId = msg?.chat?.id !== undefined ? String(msg.chat.id) : '';
    const tgUserId = msg?.from?.id !== undefined ? String(msg.from.id) : '';
    const tgUsername = normalizeTelegramUsername(msg?.from?.username);
    const text = typeof msg?.text === 'string' ? msg.text.trim() : '';

    if (!chatId) {
      res.json({ ok: true, ignored: true });
      return;
    }

    const appUrl = resolvePublicAppUrl(req);
    const now = Date.now();

    if (text.startsWith('/start')) {
      const arg = text.replace(/^\/start(@\S+)?\s*/i, '').trim();

      if (/^link_[A-Za-z0-9]{6,24}$/i.test(arg)) {
        const tokenCode = arg.slice(5).toUpperCase();
        const tokenRow = stmtGetLinkToken.get(tokenCode) as
          | {
              token: string;
              user_id: string;
              user_email: string | null;
              user_name: string | null;
              plan_label: string | null;
              expires_at: number;
              consumed_at: number | null;
            }
          | undefined;

        if (!tokenRow || tokenRow.consumed_at !== null || tokenRow.expires_at < now) {
          await sendTelegramBotMessage(
            chatId,
            'انتهت صلاحية رمز الربط أو تم استخدامه مسبقاً. يرجى توليد رمز ربط جديد من صفحة "حسابي والبوت" داخل المنصة.'
          );
          res.json({ ok: true, action: 'link_expired' });
          return;
        }

        try {
          db.exec('BEGIN IMMEDIATE');
          stmtConsumeLinkToken.run(now, tokenRow.token);
          if (tgUserId) {
            stmtClearConflictingTgUser.run(tgUserId, tokenRow.user_id);
          }
          stmtClearConflictingChatId.run(chatId, tokenRow.user_id);
          stmtUpsertTelegramLink.run(
            tokenRow.user_id,
            tgUserId || null,
            chatId,
            tgUsername,
            1,
            1,
            'bot_token',
            now,
            now
          );
          db.exec('COMMIT');
        } catch {
          try {
            db.exec('ROLLBACK');
          } catch {
            // ignore rollback
          }
          res.status(500).json({ ok: false });
          return;
        }

        const welcomeText = [
          'تم ربط حسابك بنجاح في بوت Alliance-strategy!',
          tokenRow.user_name ? `الحساب: ${tokenRow.user_name}` : '',
          tokenRow.plan_label ? `الخطة: ${tokenRow.plan_label}` : '',
          '',
          'ستصلك الآن إشعارات الإدارة والتوصيات المختارة مباشرة هنا.',
          'الأوامر المتاحة: /status · /alerts off · /alerts on',
        ]
          .filter(Boolean)
          .join('\n');

        await dispatchBotMessageAndLog({
          userId: tokenRow.user_id,
          chatId,
          messageType: 'welcome',
          title: 'تأكيد ربط البوت بحسابك',
          body: welcomeText,
          replyMarkup: {
            inline_keyboard: [[{ text: 'فتح منصة Alliance-strategy', url: appUrl }]],
          },
        });

        res.json({ ok: true, action: 'linked', userId: tokenRow.user_id });
        return;
      }

      const refMatch = /^ref_([A-Za-z0-9_-]{4,24})$/i.exec(arg);
      const launchUrl = refMatch ? `${appUrl}/?startapp=ref_${refMatch[1].toUpperCase()}` : appUrl;
      await sendTelegramBotMessage(
        chatId,
        'أهلاً بك في بوت Alliance-strategy الرسمي لتوصيات الذهب والعملات الرقمية وعملات الميم.\nلربط حسابك مع البوت لاستلام الإشعارات، افتح "حسابي والبوت" واضغط "توليد رابط ربط البوت".',
        {
          inline_keyboard: [[{ text: 'فتح تطبيق Alliance-strategy', url: launchUrl }]],
        }
      );
      res.json({ ok: true, action: 'start' });
      return;
    }

    if (text === '/status') {
      const existing = stmtGetTelegramLinkByChat.get(chatId) as TelegramLinkRow | undefined;
      if (!existing) {
        await sendTelegramBotMessage(
          chatId,
          'هذه المحادثة غير مرتبطة بحساب على المنصة بعد. افتح صفحة "حسابي والبوت" في الموقع لإنشاء رمز ربط فوري.'
        );
      } else {
        await sendTelegramBotMessage(
          chatId,
          [
            'حالة الربط مع Alliance-strategy: متصل ونشط',
            `المعرف: ${existing.user_id}`,
            `التنبيهات الفورية: ${existing.alerts_enabled ? 'مفعّلة' : 'متوقفة'}`,
            `إرسال التوصيات للبوت: ${existing.signal_push_enabled ? 'مفعّل' : 'متوقف'}`,
          ].join('\n'),
          {
            inline_keyboard: [[{ text: 'إدارة حسابي والبوت', url: appUrl }]],
          }
        );
      }
      res.json({ ok: true, action: 'status' });
      return;
    }

    if (text === '/alerts off' || text === '/alerts on') {
      const enable = text === '/alerts on' ? 1 : 0;
      const result = stmtUpdateTelegramAlertsByChat.run(enable, now, chatId);
      await sendTelegramBotMessage(
        chatId,
        result.changes > 0
          ? enable === 1
            ? 'تم تفعيل تنبيهات البوت الفورية لحسابك.'
            : 'تم إيقاف تنبيهات البوت مؤقتاً. يمكنك إعادة تفعيلها بأمر /alerts on.'
          : 'يرجى ربط حسابك بالبوت أولاً من صفحة "حسابي والبوت" داخل المنصة.'
      );
      res.json({ ok: true, action: enable === 1 ? 'alerts_on' : 'alerts_off' });
      return;
    }

    await sendTelegramBotMessage(
      chatId,
      'الأوامر المتاحة في بوت Alliance-strategy:\n/status — التحقق من حالة ربط حسابك\n/alerts on — تفعيل التنبيهات\n/alerts off — إيقاف التنبيهات مؤقتاً',
      {
        inline_keyboard: [[{ text: 'الدخول للمنصة الآن', url: appUrl }]],
      }
    );
    res.json({ ok: true, action: 'help' });
  };

  app.post('/api/webhook', handleTelegramWebhook);
  app.post('/api/telegram/webhook', handleTelegramWebhook);

  const squareModule = registerSquareModule(app, {
    db,
    authService,
    checkRateLimit: checkServerRateLimit,
  });
  syncSquareUserProfile = squareModule.syncUserProfile;

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ success: false, error: 'نقطة النهاية غير موجودة.' });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('[API Error]', err);
      res.status(500).json({ success: false, error: 'حدث خطأ داخلي في الخادم.' });
      return;
    }
    res.status(500).send('Internal Server Error');
  });

  return {
    app,
    db,
    authService,
    attachWebSocket: squareModule.attachWebSocket,
    close: () => {
      try {
        squareModule.closeWebSocket();
      } catch {
        // ignore ws close failure
      }
      try {
        db.close();
      } catch {
        // ignore close failure
      }
    },
  };
}

export async function startServer(): Promise<void> {
  const { app, attachWebSocket } = await createServerApp();
  const httpServer = http.createServer(app);
  attachWebSocket(httpServer);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Alliance-strategy server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}


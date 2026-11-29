import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';

export type ServerUserRole = 'free' | 'pro' | 'vip' | 'admin';
export type ServerPlanId =
  | 'free'
  | 'pro_monthly'
  | 'pro_quarterly'
  | 'vip_monthly'
  | 'vip_quarterly'
  | 'vip_annual';
export type ServerSubscriptionStatus =
  | 'active'
  | 'pending_verification'
  | 'none'
  | 'rejected'
  | 'expired';

export interface DbUserRow {
  id: string;
  uid: string | null;
  name: string;
  email: string;
  password_hash: string | null;
  role: ServerUserRole;
  plan_id: ServerPlanId;
  telegram_handle: string;
  telegram_user_id: string | null;
  avatar_url: string;
  auth_provider: 'email' | 'telegram';
  referral_code: string;
  referred_by_code: string | null;
  referred_by_user_id: string | null;
  is_suspended: number;
  token_version: number;
  points_balance: number;
  total_earned_commission_usd: number;
  total_withdrawn_usd: number;
  created_at: number;
  updated_at: number;
}

export interface DbSubscriptionRow {
  id: string;
  user_id: string;
  plan: ServerPlanId;
  status: ServerSubscriptionStatus;
  expires_at: number | null;
  source: string;
  created_at: number;
  updated_at: number;
}

export interface AuthenticatedSessionUser {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: ServerUserRole;
  effectiveRole: ServerUserRole;
  hasProAccess: boolean;
  hasVipAccess: boolean;
  isAdmin: boolean;
  planId: ServerPlanId;
  subscriptionStatus: ServerSubscriptionStatus;
  subscriptionExpiresAt: number | null;
  telegramHandle: string;
  telegramUserId: string | null;
  avatarUrl: string;
  authProvider: 'email' | 'telegram';
  referralCode: string;
  referredByCode: string | null;
  walletBalanceUsd: number;
  pointsBalance: number;
  totalEarnedCommissionUsd: number;
  totalWithdrawnUsd: number;
  isSuspended: boolean;
  hasPassword: boolean;
  tokenVersion: number;
  createdAt: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedSessionUser;
}

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

export const SERVER_PLAN_CATALOG: Record<
  Exclude<ServerPlanId, 'free'>,
  { name: string; priceUsd: number; durationDays: number; roleGranted: 'pro' | 'vip' }
> = {
  pro_monthly: { name: 'باقة المحترف Pro (شهري)', priceUsd: 29, durationDays: 30, roleGranted: 'pro' },
  pro_quarterly: { name: 'باقة المحترف Pro (ربع سنوي)', priceUsd: 69, durationDays: 90, roleGranted: 'pro' },
  vip_monthly: { name: 'الباقة المؤسسية VIP (شهري)', priceUsd: 59, durationDays: 30, roleGranted: 'vip' },
  vip_quarterly: { name: 'الباقة المؤسسية VIP (ربع سنوي)', priceUsd: 139, durationDays: 90, roleGranted: 'vip' },
  vip_annual: { name: 'الباقة المؤسسية VIP (سنوي)', priceUsd: 449, durationDays: 365, roleGranted: 'vip' },
};

// Runtime secret fallback when SESSION_SECRET env var is unset (never a hardcoded static secret)
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
let warnedEphemeralSecret = false;

export function validateBootSecurityConfig(): void {
  const configured = process.env.SESSION_SECRET?.trim() ?? '';
  if (process.env.NODE_ENV === 'production') {
    if (configured.length > 0 && configured.length < 16) {
      throw new Error(
        '[Alliance-strategy][Security] SESSION_SECRET must be at least 16 characters when configured in NODE_ENV=production.'
      );
    }
    if (configured.length === 0 && !warnedEphemeralSecret) {
      warnedEphemeralSecret = true;
      console.warn(
        '[Alliance-strategy][Security] SESSION_SECRET is not set; using an ephemeral in-memory crypto.randomBytes(32) signing key for this instance.'
      );
    }
  }
}

function getSessionSecret(): Buffer {
  validateBootSecurityConfig();
  const configured = process.env.SESSION_SECRET?.trim() ?? '';
  if (configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  return Buffer.from(EPHEMERAL_FALLBACK_SECRET, 'utf8');
}

export function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS?.trim() ?? '';
  const set = new Set<string>();
  for (const part of raw.split(',')) {
    const email = part.trim().toLowerCase();
    if (EMAIL_REGEX.test(email)) {
      set.add(email);
    }
  }
  return set;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function normalizeHandle(raw: unknown): string {
  const clean = sanitizeText(raw, 48).replace(/^@+/, '');
  if (!clean || !/^[a-zA-Z0-9_]{3,40}$/.test(clean)) return '';
  return `@${clean}`;
}

const MAX_AVATAR_DATA_URL_CHARS = 450_000;
const RASTER_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function normalizeAvatarDataUrl(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === null || raw === '') {
    return { ok: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'صيغة الصورة الشخصية غير صالحة.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  if (!RASTER_DATA_URL_REGEX.test(trimmed)) {
    return {
      ok: false,
      error: 'صيغة الصورة الشخصية غير مدعومة. يرجى رفع صورة PNG أو JPG أو WEBP أو GIF فقط.',
    };
  }
  if (trimmed.length > MAX_AVATAR_DATA_URL_CHARS) {
    return {
      ok: false,
      error: 'حجم الصورة الشخصية كبير جداً. يرجى اختيار صورة أصغر.',
    };
  }
  return { ok: true, value: trimmed };
}

export function hashPasswordScrypt(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(password, salt, 64, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(
        `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString('hex')}$${derivedKey.toString('hex')}`
      );
    });
  });
}

export function verifyPasswordScrypt(password: string, storedHash: string | null): Promise<boolean> {
  return new Promise((resolve) => {
    if (!storedHash) {
      resolve(false);
      return;
    }
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const saltHex = parts[4];
    const expectedHex = parts[5];
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !saltHex || !expectedHex) {
      resolve(false);
      return;
    }
    try {
      const salt = Buffer.from(saltHex, 'hex');
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      crypto.scrypt(password, salt, expectedBuf.length, { N, r, p }, (err, derivedKey) => {
        if (err || derivedKey.length !== expectedBuf.length) {
          resolve(false);
          return;
        }
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      });
    } catch {
      resolve(false);
    }
  });
}

interface TokenPayload {
  sub: string;
  tv: number;
  iat: number;
  exp: number;
}

export function signSessionToken(userId: string, tokenVersion: number): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: userId,
    tv: tokenVersion,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return null;
    const encodedPayload = token.slice(0, dotIdx);
    const providedSig = token.slice(dotIdx + 1);
    if (!encodedPayload || !providedSig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<TokenPayload>;

    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.tv !== 'number' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return parsed as TokenPayload;
  } catch {
    return null;
  }
}

export interface AuthService {
  bootstrapAdminAccounts: () => Promise<void>;
  getUserById: (userId: string) => AuthenticatedSessionUser | null;
  authenticate: (req: Request, res: Response, next: NextFunction) => void;
  optionalAuthenticate: (req: Request, _res: Response, next: NextFunction) => void;
  requireAdmin: (req: Request, res: Response, next: NextFunction) => void;
  ownOrAdmin: (req: Request, res: Response, next: NextFunction) => void;
  requireVipOrAdmin: (req: Request, res: Response, next: NextFunction) => void;
  registerAuthRoutes: (app: Express) => void;
}

export function createAuthService(
  db: DatabaseSync,
  deps: {
    checkRateLimit: (key: string, max: number, windowMs: number) => { allowed: boolean; retryAfterSec: number };
    verifyTelegramInitData: (initData: string, botToken: string) => {
      valid: boolean;
      user?: { id: string; username?: string; firstName?: string };
    };
    resolveTelegramBotToken: () => string;
    onProfileUpdated?: (user: AuthenticatedSessionUser) => void;
  }
): AuthService {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      uid TEXT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'free' CHECK (role IN ('free', 'pro', 'vip', 'admin')),
      plan_id TEXT NOT NULL DEFAULT 'free',
      telegram_handle TEXT NOT NULL DEFAULT '',
      telegram_user_id TEXT UNIQUE,
      avatar_url TEXT NOT NULL DEFAULT '',
      auth_provider TEXT NOT NULL DEFAULT 'email' CHECK (auth_provider IN ('email', 'telegram')),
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

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_tg_id ON users(telegram_user_id);

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      plan TEXT NOT NULL DEFAULT 'free',
      status TEXT NOT NULL DEFAULT 'none' CHECK (status IN ('active', 'pending_verification', 'none', 'rejected', 'expired')),
      expires_at INTEGER,
      source TEXT NOT NULL DEFAULT 'free_trial',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id, status, expires_at);
  `);

  const userTableCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name?: string }>;
  if (!userTableCols.some((c) => c.name === 'uid')) {
    db.exec(`ALTER TABLE users ADD COLUMN uid TEXT;`);
  }
  if (!userTableCols.some((c) => c.name === 'avatar_url')) {
    db.exec(`ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT '';`);
  }

  const stmtFindUserById = db.prepare(`SELECT * FROM users WHERE id = ? LIMIT 1`);
  const stmtFindUserByUid = db.prepare(`SELECT id FROM users WHERE uid = ? LIMIT 1`);
  const stmtAssignUserUid = db.prepare(
    `UPDATE users SET uid = ?, updated_at = ? WHERE id = ? AND (uid IS NULL OR TRIM(uid) = '')`
  );
  const stmtFindUserByEmail = db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`);
  const stmtFindUserByTgId = db.prepare(`SELECT * FROM users WHERE telegram_user_id = ? LIMIT 1`);
  const stmtFindUserByReferral = db.prepare(`SELECT id, referral_code FROM users WHERE UPPER(referral_code) = UPPER(?) LIMIT 1`);
  const stmtListUsers = db.prepare(`SELECT * FROM users ORDER BY created_at DESC LIMIT 500`);
  const stmtInsertUser = db.prepare(`
    INSERT INTO users (
      id, uid, name, email, password_hash, role, plan_id, telegram_handle, telegram_user_id,
      auth_provider, referral_code, referred_by_code, referred_by_user_id,
      is_suspended, token_version, points_balance, total_earned_commission_usd, total_withdrawn_usd,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 0, 0, 0, ?, ?)
  `);
  const stmtUpdatePasswordAndBumpToken = db.prepare(`
    UPDATE users
    SET password_hash = ?, token_version = token_version + 1, updated_at = ?
    WHERE id = ?
  `);
  const stmtUpdateUserProfile = db.prepare(`
    UPDATE users SET name = ?, telegram_handle = ?, avatar_url = ?, updated_at = ? WHERE id = ?
  `);
  const stmtUpdateUserSuspension = db.prepare(`
    UPDATE users
    SET is_suspended = ?, token_version = CASE WHEN ? = 1 THEN token_version + 1 ELSE token_version END, updated_at = ?
    WHERE id = ?
  `);
  const stmtUpdateAdminUserRecord = db.prepare(`
    UPDATE users
    SET name = ?, password_hash = ?, role = 'admin', plan_id = 'vip_annual', is_suspended = 0, updated_at = ?
    WHERE id = ?
  `);
  const stmtGetWalletBalance = db.prepare(`SELECT balance_usd FROM user_wallets WHERE user_id = ? LIMIT 1`);
  const stmtEnsureWallet = db.prepare(`
    INSERT INTO user_wallets (user_id, balance_usd, updated_at)
    VALUES (?, 0, ?)
    ON CONFLICT(user_id) DO NOTHING
  `);
  const stmtGetSubscriptionByUser = db.prepare(`
    SELECT id, user_id, plan, status, expires_at, source, created_at, updated_at
    FROM subscriptions
    WHERE user_id = ?
    LIMIT 1
  `);
  const stmtUpsertSubscription = db.prepare(`
    INSERT INTO subscriptions (id, user_id, plan, status, expires_at, source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      plan = excluded.plan,
      status = excluded.status,
      expires_at = excluded.expires_at,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);
  const stmtUpdateUserRoleAndPlan = db.prepare(`
    UPDATE users SET role = ?, plan_id = ?, updated_at = ? WHERE id = ?
  `);

  function generateUniqueUserUid(): string {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const candidate = String(crypto.randomInt(10_000_000, 100_000_000));
      if (!stmtFindUserByUid.get(candidate)) return candidate;
    }
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const candidate = String(crypto.randomInt(100_000_000, 1_000_000_000));
      if (!stmtFindUserByUid.get(candidate)) return candidate;
    }
    return String(crypto.randomInt(1_000_000_000, 9_999_999_999));
  }

  // Backfill unique uid for any pre-existing user rows before enforcing unique index
  const missingUidRows = db
    .prepare(`SELECT id FROM users WHERE uid IS NULL OR TRIM(uid) = ''`)
    .all() as Array<{ id: string }>;
  if (missingUidRows.length > 0) {
    const backfillTs = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const u of missingUidRows) {
        stmtAssignUserUid.run(generateUniqueUserUid(), backfillTs, u.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_uid ON users(uid);`);

  function generateUniqueReferralCode(): string {
    for (let i = 0; i < 6; i += 1) {
      const code = `AL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      if (!stmtFindUserByReferral.get(code)) return code;
    }
    return `AL-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  }

  function buildAuthUser(row: DbUserRow): AuthenticatedSessionUser {
    let resolvedUid = typeof row.uid === 'string' ? row.uid.trim() : '';
    if (!resolvedUid) {
      resolvedUid = generateUniqueUserUid();
      stmtAssignUserUid.run(resolvedUid, Date.now(), row.id);
    }

    const adminEmails = getAdminEmails();
    const isAdminEmail = adminEmails.has(row.email.toLowerCase());
    const walletRow = stmtGetWalletBalance.get(row.id) as { balance_usd?: number } | undefined;
    const subRow = stmtGetSubscriptionByUser.get(row.id) as DbSubscriptionRow | undefined;
    const now = Date.now();

    let subStatus: ServerSubscriptionStatus = subRow?.status ?? 'none';
    const subPlan: ServerPlanId = (subRow?.plan as ServerPlanId) || row.plan_id || 'free';
    const subExpiresAt = subRow?.expires_at ?? null;

    if (subStatus === 'active' && subExpiresAt !== null && subExpiresAt < now && !isAdminEmail && row.role !== 'admin') {
      subStatus = 'expired';
    }

    const isAdmin = isAdminEmail && row.role === 'admin';
    const activeSubGrantedRole: ServerUserRole =
      subStatus === 'active' && (subPlan.startsWith('vip') || subPlan.startsWith('pro'))
        ? subPlan.startsWith('vip')
          ? 'vip'
          : 'pro'
        : 'free';

    const effectiveRole: ServerUserRole = isAdmin
      ? 'admin'
      : subStatus === 'active'
      ? activeSubGrantedRole
      : 'free';

    const hasVipAccess = isAdmin || (subStatus === 'active' && effectiveRole === 'vip');
    const hasProAccess =
      isAdmin || (subStatus === 'active' && (effectiveRole === 'vip' || effectiveRole === 'pro'));

    return {
      id: row.id,
      uid: resolvedUid,
      name: row.name,
      email: row.email,
      role: isAdmin ? 'admin' : effectiveRole,
      effectiveRole,
      hasProAccess,
      hasVipAccess,
      isAdmin,
      planId: isAdmin ? 'vip_annual' : subPlan,
      subscriptionStatus: isAdmin ? 'active' : subStatus,
      subscriptionExpiresAt: isAdmin ? null : subExpiresAt,
      telegramHandle: row.telegram_handle,
      telegramUserId: row.telegram_user_id,
      avatarUrl: typeof row.avatar_url === 'string' ? row.avatar_url : '',
      authProvider: row.auth_provider,
      referralCode: row.referral_code,
      referredByCode: row.referred_by_code,
      walletBalanceUsd: typeof walletRow?.balance_usd === 'number' ? walletRow.balance_usd : 0,
      pointsBalance: row.points_balance ?? 0,
      totalEarnedCommissionUsd: row.total_earned_commission_usd ?? 0,
      totalWithdrawnUsd: row.total_withdrawn_usd ?? 0,
      isSuspended: row.is_suspended === 1,
      hasPassword: Boolean(row.password_hash),
      tokenVersion: row.token_version,
      createdAt: row.created_at,
    };
  }

  function getUserById(userId: string): AuthenticatedSessionUser | null {
    const row = stmtFindUserById.get(userId) as DbUserRow | undefined;
    if (!row) return null;
    return buildAuthUser(row);
  }

  async function bootstrapAdminAccounts(): Promise<void> {
    const adminEmails = getAdminEmails();
    const adminPassword = process.env.ADMIN_PASSWORD?.trim() ?? '';
    if (adminEmails.size === 0 || adminPassword.length < 8) {
      if (process.env.NODE_ENV === 'production') {
        console.warn(
          '[Alliance-strategy][Security] ADMIN_EMAILS or ADMIN_PASSWORD (min 8 chars) is not configured. Admin bootstrap skipped.'
        );
      }
      return;
    }

    const passwordHash = await hashPasswordScrypt(adminPassword);
    const now = Date.now();

    for (const adminEmail of adminEmails) {
      const existing = stmtFindUserByEmail.get(adminEmail) as DbUserRow | undefined;
      let adminUserId = existing?.id;
      if (!existing) {
        adminUserId = `usr_admin_${crypto.randomUUID().slice(0, 12)}`;
        stmtInsertUser.run(
          adminUserId,
          generateUniqueUserUid(),
          'إدارة Alliance-strategy',
          adminEmail,
          passwordHash,
          'admin',
          'vip_annual',
          '',
          null,
          'email',
          generateUniqueReferralCode(),
          null,
          null,
          now,
          now
        );
      } else {
        stmtUpdateAdminUserRecord.run(
          existing.name || 'إدارة Alliance-strategy',
          passwordHash,
          now,
          existing.id
        );
        adminUserId = existing.id;
      }

      if (adminUserId) {
        stmtEnsureWallet.run(adminUserId, now);
        stmtUpsertSubscription.run(
          `sub_${crypto.randomUUID()}`,
          adminUserId,
          'vip_annual',
          'active',
          null,
          'admin',
          now,
          now
        );
      }
    }
  }

  function extractTokenFromReq(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      return token || null;
    }
    return null;
  }

  function resolveSessionFromReq(req: Request): AuthenticatedSessionUser | null {
    const rawToken = extractTokenFromReq(req);
    if (!rawToken) return null;
    const payload = verifySessionToken(rawToken);
    if (!payload) return null;

    const row = stmtFindUserById.get(payload.sub) as DbUserRow | undefined;
    if (!row || row.is_suspended === 1 || row.token_version !== payload.tv) {
      return null;
    }
    return buildAuthUser(row);
  }

  function authenticate(req: Request, res: Response, next: NextFunction): void {
    const user = resolveSessionFromReq(req);
    if (!user) {
      res.status(401).json({
        success: false,
        error: 'انتهت جلسة الدخول أو أنها غير صالحة. يرجى تسجيل الدخول مجدداً.',
      });
      return;
    }
    (req as AuthenticatedRequest).authUser = user;
    next();
  }

  function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): void {
    const user = resolveSessionFromReq(req);
    if (user) {
      (req as AuthenticatedRequest).authUser = user;
    }
    next();
  }

  function requireAdmin(req: Request, res: Response, next: NextFunction): void {
    const authUser = (req as AuthenticatedRequest).authUser;
    if (!authUser) {
      res.status(401).json({ success: false, error: 'يلزم تسجيل الدخول أولاً.' });
      return;
    }
    if (!authUser.isAdmin || authUser.role !== 'admin') {
      res.status(403).json({ success: false, error: 'غير مصرح — هذا الإجراء متاح لمدير المنصة فقط.' });
      return;
    }
    next();
  }

  function ownOrAdmin(req: Request, res: Response, next: NextFunction): void {
    const authUser = (req as AuthenticatedRequest).authUser;
    if (!authUser) {
      res.status(401).json({ success: false, error: 'يلزم تسجيل الدخول أولاً.' });
      return;
    }
    const targetUserId = String(req.params.userId ?? '').trim();
    if (authUser.isAdmin || (targetUserId && authUser.id === targetUserId)) {
      next();
      return;
    }
    res.status(403).json({ success: false, error: 'غير مصرح بالوصول إلى بيانات حساب آخر.' });
  }

  function requireVipOrAdmin(req: Request, res: Response, next: NextFunction): void {
    const authUser = (req as AuthenticatedRequest).authUser;
    if (!authUser) {
      res.status(401).json({ success: false, error: 'يلزم تسجيل الدخول أولاً.' });
      return;
    }
    if (!authUser.hasVipAccess && !authUser.isAdmin) {
      res.status(403).json({
        success: false,
        error: 'هذه الميزة متاحة حصرياً لمشتركي باقة VIP المفعّلين.',
      });
      return;
    }
    next();
  }

  function registerAuthRoutes(app: Express): void {
    app.post('/api/auth/register', async (req: Request, res: Response) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const ipLimit = deps.checkRateLimit(`auth_reg_ip_${clientIp}`, 10, 15 * 60_000);
      if (!ipLimit.allowed) {
        res.status(429).json({
          success: false,
          error: `تم تجاوز الحد المسموح لمحاولات التسجيل. يرجى الانتظار ${ipLimit.retryAfterSec} ثانية.`,
        });
        return;
      }

      const body = (req.body ?? {}) as {
        name?: unknown;
        email?: unknown;
        password?: unknown;
        telegramHandle?: unknown;
        referralCodeInput?: unknown;
      };

      const name = sanitizeText(body.name, 80);
      const email = sanitizeText(body.email, 140).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const telegramHandle = normalizeHandle(body.telegramHandle);
      const referralCodeInput = sanitizeText(body.referralCodeInput, 24).toUpperCase();

      if (name.length < 2) {
        res.status(400).json({ success: false, error: 'يرجى إدخال الاسم الكامل (حرفين على الأقل).' });
        return;
      }
      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({ success: false, error: 'يرجى إدخال بريد إلكتروني صحيح.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({
          success: false,
          error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.',
        });
        return;
      }

      const emailLimit = deps.checkRateLimit(`auth_reg_email_${email}`, 5, 15 * 60_000);
      if (!emailLimit.allowed) {
        res.status(429).json({
          success: false,
          error: `يرجى الانتظار ${emailLimit.retryAfterSec} ثانية قبل إعادة المحاولة.`,
        });
        return;
      }

      if (getAdminEmails().has(email) || email.endsWith('@telegram.alliance-strategy.app')) {
        res.status(403).json({
          success: false,
          error: 'لا يمكن تسجيل هذا البريد الإلكتروني عبر التسجيل العام.',
        });
        return;
      }

      const existing = stmtFindUserByEmail.get(email) as DbUserRow | undefined;
      if (existing) {
        res.status(409).json({
          success: false,
          error: 'هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول.',
        });
        return;
      }

      let referredByCode: string | null = null;
      let referredByUserId: string | null = null;
      if (referralCodeInput) {
        const refOwner = stmtFindUserByReferral.get(referralCodeInput) as
          | { id: string; referral_code: string }
          | undefined;
        if (refOwner) {
          referredByCode = refOwner.referral_code;
          referredByUserId = refOwner.id;
        }
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const userUid = generateUniqueUserUid();
      const passwordHash = await hashPasswordScrypt(password);
      const now = Date.now();
      const myRefCode = generateUniqueReferralCode();

      try {
        db.exec('BEGIN IMMEDIATE');
        stmtInsertUser.run(
          userId,
          userUid,
          name,
          email,
          passwordHash,
          'free',
          'free',
          telegramHandle,
          null,
          'email',
          myRefCode,
          referredByCode,
          referredByUserId,
          now,
          now
        );
        stmtEnsureWallet.run(userId, now);
        stmtUpsertSubscription.run(
          `sub_${crypto.randomUUID()}`,
          userId,
          'free',
          'none',
          now + 30 * DAY_MS,
          'free_trial',
          now,
          now
        );
        db.exec('COMMIT');
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ success: false, error: 'تعذر إنشاء الحساب حالياً.' });
        return;
      }

      const authUser = getUserById(userId);
      if (!authUser) {
        res.status(500).json({ success: false, error: 'تعذر قراءة الحساب بعد الإنشاء.' });
        return;
      }
      const token = signSessionToken(authUser.id, authUser.tokenVersion);
      res.status(201).json({ success: true, token, user: authUser });
    });

    app.post('/api/auth/login', async (req: Request, res: Response) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const ipLimit = deps.checkRateLimit(`auth_login_ip_${clientIp}`, 20, 10 * 60_000);
      if (!ipLimit.allowed) {
        res.status(429).json({
          success: false,
          error: `تم تجاوز عدد محاولات الدخول المسموح. يرجى الانتظار ${ipLimit.retryAfterSec} ثانية.`,
        });
        return;
      }

      const body = (req.body ?? {}) as { email?: unknown; password?: unknown };
      const email = sanitizeText(body.email, 140).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';

      if (!EMAIL_REGEX.test(email) || !password) {
        res.status(400).json({ success: false, error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
        return;
      }

      const emailLimit = deps.checkRateLimit(`auth_login_email_${email}`, 8, 10 * 60_000);
      if (!emailLimit.allowed) {
        res.status(429).json({
          success: false,
          error: `تم تقييد محاولات الدخول مؤقتاً. يرجى الانتظار ${emailLimit.retryAfterSec} ثانية.`,
        });
        return;
      }

      const row = stmtFindUserByEmail.get(email) as DbUserRow | undefined;
      if (!row || !row.password_hash) {
        res.status(401).json({ success: false, error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
        return;
      }

      const validPassword = await verifyPasswordScrypt(password, row.password_hash);
      if (!validPassword) {
        res.status(401).json({ success: false, error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
        return;
      }

      if (row.is_suspended === 1) {
        res.status(403).json({
          success: false,
          error: 'تم تعليق هذا الحساب من قبل الإدارة. يرجى التواصل مع الدعم الفني.',
        });
        return;
      }

      const authUser = buildAuthUser(row);
      const token = signSessionToken(authUser.id, authUser.tokenVersion);
      res.json({ success: true, token, user: authUser });
    });

    app.post('/api/auth/telegram', (req: Request, res: Response) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const ipLimit = deps.checkRateLimit(`auth_tg_ip_${clientIp}`, 20, 10 * 60_000);
      if (!ipLimit.allowed) {
        res.status(429).json({
          success: false,
          error: `يرجى الانتظار ${ipLimit.retryAfterSec} ثانية قبل إعادة المحاولة.`,
        });
        return;
      }

      const body = (req.body ?? {}) as { initData?: unknown; referralCodeInput?: unknown };
      const rawInitData = typeof body.initData === 'string' ? body.initData.trim() : '';
      const botToken = deps.resolveTelegramBotToken();

      if (!botToken) {
        res.status(503).json({
          success: false,
          error: 'تسجيل الدخول عبر تيليغرام يتطلب تفعيل TELEGRAM_BOT_TOKEN على الخادم.',
        });
        return;
      }
      if (!rawInitData) {
        res.status(400).json({
          success: false,
          error: 'بيانات التحقق المشفرة (Telegram Mini App initData) مطلوبة.',
        });
        return;
      }

      const check = deps.verifyTelegramInitData(rawInitData, botToken);
      if (!check.valid || !check.user?.id) {
        res.status(401).json({
          success: false,
          error: 'فشل التحقق من توقيع Telegram Mini App. افتح التطبيق مباشرة من البوت.',
        });
        return;
      }

      const tgId = check.user.id;
      const tgUsername = check.user.username ? normalizeHandle(check.user.username) : '';
      const displayName =
        sanitizeText(check.user.firstName, 80) ||
        (tgUsername ? tgUsername.replace(/^@/, '') : `Telegram #${tgId}`);
      const referralCodeInput = sanitizeText(body.referralCodeInput, 24).toUpperCase();

      let existing = stmtFindUserByTgId.get(tgId) as DbUserRow | undefined;
      let isNew = false;

      if (!existing) {
        const syntheticEmail = `tg_${tgId}@telegram.alliance-strategy.app`;
        existing = stmtFindUserByEmail.get(syntheticEmail) as DbUserRow | undefined;
      }

      if (existing) {
        if (existing.is_suspended === 1) {
          res.status(403).json({
            success: false,
            error: 'تم تعليق هذا الحساب من قبل الإدارة.',
          });
          return;
        }
        const authUser = buildAuthUser(existing);
        const token = signSessionToken(authUser.id, authUser.tokenVersion);
        res.json({ success: true, isNew: false, token, user: authUser });
        return;
      }

      isNew = true;
      let referredByCode: string | null = null;
      let referredByUserId: string | null = null;
      if (referralCodeInput) {
        const refOwner = stmtFindUserByReferral.get(referralCodeInput) as
          | { id: string; referral_code: string }
          | undefined;
        if (refOwner) {
          referredByCode = refOwner.referral_code;
          referredByUserId = refOwner.id;
        }
      }

      const newUserId = `usr_tg_${crypto.randomUUID().slice(0, 12)}`;
      const newUserUid = generateUniqueUserUid();
      const now = Date.now();
      const myRefCode = generateUniqueReferralCode();

      try {
        db.exec('BEGIN IMMEDIATE');
        stmtInsertUser.run(
          newUserId,
          newUserUid,
          displayName,
          `tg_${tgId}@telegram.alliance-strategy.app`,
          null,
          'free',
          'free',
          tgUsername,
          tgId,
          'telegram',
          myRefCode,
          referredByCode,
          referredByUserId,
          now,
          now
        );
        stmtEnsureWallet.run(newUserId, now);
        stmtUpsertSubscription.run(
          `sub_${crypto.randomUUID()}`,
          newUserId,
          'free',
          'none',
          now + 30 * DAY_MS,
          'free_trial',
          now,
          now
        );
        db.exec('COMMIT');
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ success: false, error: 'تعذر إنشاء الحساب عبر تيليغرام.' });
        return;
      }

      const authUser = getUserById(newUserId);
      if (!authUser) {
        res.status(500).json({ success: false, error: 'تعذر قراءة بيانات الحساب.' });
        return;
      }
      const token = signSessionToken(authUser.id, authUser.tokenVersion);
      res.status(201).json({ success: true, isNew, token, user: authUser });
    });

    app.get('/api/auth/me', authenticate, (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser;
      res.json({ success: true, user: authUser });
    });

    app.patch('/api/auth/profile', authenticate, (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const body = (req.body ?? {}) as {
        name?: unknown;
        telegramHandle?: unknown;
        avatarUrl?: unknown;
      };

      let nextName = authUser.name;
      if (body.name !== undefined) {
        const cleanName = sanitizeText(body.name, 80);
        if (cleanName.length < 2) {
          res.status(400).json({
            success: false,
            error: 'يجب أن يتكون الاسم الظاهر من حرفين على الأقل.',
          });
          return;
        }
        nextName = cleanName;
      }

      const nextHandle =
        body.telegramHandle !== undefined ? normalizeHandle(body.telegramHandle) : authUser.telegramHandle;

      let nextAvatarUrl = authUser.avatarUrl;
      if (body.avatarUrl !== undefined) {
        const avatarCheck = normalizeAvatarDataUrl(body.avatarUrl);
        if (avatarCheck.ok === false) {
          res.status(400).json({ success: false, error: avatarCheck.error });
          return;
        }
        nextAvatarUrl = avatarCheck.value;
      }

      stmtUpdateUserProfile.run(nextName, nextHandle, nextAvatarUrl, Date.now(), authUser.id);
      const updated = getUserById(authUser.id);
      if (updated) {
        deps.onProfileUpdated?.(updated);
      }
      res.json({ success: true, user: updated });
    });

    app.post('/api/auth/change-password', authenticate, async (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const body = (req.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown };
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({
          success: false,
          error: 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.',
        });
        return;
      }

      const row = stmtFindUserById.get(authUser.id) as DbUserRow | undefined;
      if (!row) {
        res.status(404).json({ success: false, error: 'الحساب غير موجود.' });
        return;
      }

      if (row.password_hash) {
        const ok = await verifyPasswordScrypt(currentPassword, row.password_hash);
        if (!ok) {
          res.status(400).json({ success: false, error: 'كلمة المرور الحالية غير صحيحة.' });
          return;
        }
      }

      const nextHash = await hashPasswordScrypt(newPassword);
      stmtUpdatePasswordAndBumpToken.run(nextHash, Date.now(), authUser.id);

      const updated = getUserById(authUser.id);
      if (!updated) {
        res.status(500).json({ success: false, error: 'تعذر تحديث الجلسة.' });
        return;
      }
      const nextToken = signSessionToken(updated.id, updated.tokenVersion);
      res.json({ success: true, token: nextToken, user: updated });
    });

    // Server Subscriptions routes
    app.get('/api/subscription/me', authenticate, (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const row = stmtGetSubscriptionByUser.get(authUser.id) as DbSubscriptionRow | undefined;
      res.json({
        success: true,
        subscription: row
          ? {
              id: row.id,
              userId: row.user_id,
              plan: row.plan,
              status: authUser.subscriptionStatus,
              expiresAt: authUser.subscriptionExpiresAt,
              source: row.source,
              updatedAt: row.updated_at,
            }
          : {
              id: null,
              userId: authUser.id,
              plan: authUser.planId,
              status: authUser.subscriptionStatus,
              expiresAt: authUser.subscriptionExpiresAt,
              source: 'none',
              updatedAt: Date.now(),
            },
        hasProAccess: authUser.hasProAccess,
        hasVipAccess: authUser.hasVipAccess,
        walletBalanceUsd: authUser.walletBalanceUsd,
      });
    });

    // Admin User & Subscription Management
    app.get('/api/admin/users', authenticate, requireAdmin, (_req: Request, res: Response) => {
      const rows = stmtListUsers.all() as unknown as DbUserRow[];
      const users = rows.map((row) => buildAuthUser(row));
      res.json({ success: true, users });
    });

    app.patch('/api/admin/users/:userId', authenticate, requireAdmin, (req: Request, res: Response) => {
      const targetUserId = String(req.params.userId ?? '').trim();
      const target = stmtFindUserById.get(targetUserId) as DbUserRow | undefined;
      if (!target) {
        res.status(404).json({ success: false, error: 'المستخدم غير موجود.' });
        return;
      }
      if (getAdminEmails().has(target.email.toLowerCase())) {
        res.status(400).json({ success: false, error: 'لا يمكن تعليق حساب المدير الرئيسي.' });
        return;
      }
      const body = (req.body ?? {}) as { isSuspended?: unknown };
      if (typeof body.isSuspended === 'boolean') {
        const flag = body.isSuspended ? 1 : 0;
        stmtUpdateUserSuspension.run(flag, flag, Date.now(), targetUserId);
      }
      res.json({ success: true, user: getUserById(targetUserId) });
    });

    app.post(
      '/api/admin/users/:userId/reset-password',
      authenticate,
      requireAdmin,
      async (req: Request, res: Response) => {
        const targetUserId = String(req.params.userId ?? '').trim();
        const target = stmtFindUserById.get(targetUserId) as DbUserRow | undefined;
        if (!target) {
          res.status(404).json({ success: false, error: 'المستخدم غير موجود.' });
          return;
        }
        const body = (req.body ?? {}) as { newPassword?: unknown };
        const rawNew = typeof body.newPassword === 'string' ? body.newPassword : '';
        const newPassword = rawNew.length >= 8 ? rawNew : crypto.randomBytes(6).toString('base64url');

        const nextHash = await hashPasswordScrypt(newPassword);
        stmtUpdatePasswordAndBumpToken.run(nextHash, Date.now(), targetUserId);

        res.json({
          success: true,
          temporaryPassword: rawNew.length >= 8 ? undefined : newPassword,
          message: 'تم إعادة تعيين كلمة مرور المستخدم وإبطال جميع جلساته السابقة.',
        });
      }
    );

    app.post('/api/admin/subscriptions', authenticate, requireAdmin, (req: Request, res: Response) => {
      const body = (req.body ?? {}) as {
        userId?: unknown;
        plan?: unknown;
        status?: unknown;
        durationDays?: unknown;
      };
      const userId = sanitizeText(body.userId, 80);
      const target = stmtFindUserById.get(userId) as DbUserRow | undefined;
      if (!target) {
        res.status(404).json({ success: false, error: 'المستخدم غير موجود.' });
        return;
      }

      const allowedPlans: ServerPlanId[] = [
        'free',
        'pro_monthly',
        'pro_quarterly',
        'vip_monthly',
        'vip_quarterly',
        'vip_annual',
      ];
      const plan: ServerPlanId = allowedPlans.includes(body.plan as ServerPlanId)
        ? (body.plan as ServerPlanId)
        : 'vip_monthly';

      const allowedStatuses: ServerSubscriptionStatus[] = [
        'active',
        'pending_verification',
        'none',
        'rejected',
        'expired',
      ];
      const status: ServerSubscriptionStatus = allowedStatuses.includes(
        body.status as ServerSubscriptionStatus
      )
        ? (body.status as ServerSubscriptionStatus)
        : 'active';

      const days = Math.max(1, Math.min(3650, Math.floor(Number(body.durationDays) || 30)));
      const now = Date.now();
      const expiresAt = status === 'active' ? now + days * DAY_MS : null;
      const nextRole: ServerUserRole = getAdminEmails().has(target.email.toLowerCase())
        ? 'admin'
        : status === 'active'
        ? plan.startsWith('vip')
          ? 'vip'
          : plan.startsWith('pro')
          ? 'pro'
          : 'free'
        : 'free';

      db.exec('BEGIN IMMEDIATE');
      try {
        stmtUpsertSubscription.run(
          `sub_${crypto.randomUUID()}`,
          userId,
          plan,
          status,
          expiresAt,
          'admin',
          now,
          now
        );
        stmtUpdateUserRoleAndPlan.run(nextRole, plan, now, userId);
        db.exec('COMMIT');
      } catch {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        res.status(500).json({ success: false, error: 'تعذر تحديث الاشتراك.' });
        return;
      }

      res.json({ success: true, user: getUserById(userId) });
    });
  }

  return {
    bootstrapAdminAccounts,
    getUserById,
    authenticate,
    optionalAuthenticate,
    requireAdmin,
    ownOrAdmin,
    requireVipOrAdmin,
    registerAuthRoutes,
  };
}

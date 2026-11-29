// Input sanitization, BEP20 address/TxHash validation, password strength, and client rate-limiting helpers.

const SECURITY_LOG_KEY = 'alliance_security_events_v1';

export interface SecurityEventRecord {
  id: string;
  type:
    | 'tamper_detected'
    | 'rate_limit'
    | 'duplicate_tx'
    | 'unauthorized_admin_attempt'
    | 'payment_tamper'
    | 'password_reset'
    | 'referral_abuse';
  detail: string;
  createdAt: number;
}

export function sanitizePlainText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '')
    .trim()
    .slice(0, maxLen);
}

export function safeJsonParse<T>(raw: string): T | null {
  try {
    return JSON.parse(raw, (key, val) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return val;
    }) as T;
  } catch {
    return null;
  }
}

export function getSecurityEvents(): SecurityEventRecord[] {
  try {
    const raw = localStorage.getItem(SECURITY_LOG_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse<SecurityEventRecord[]>(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordSecurityEvent(
  type: SecurityEventRecord['type'],
  detail: string
): void {
  try {
    const existing = getSecurityEvents();
    const next: SecurityEventRecord[] = [
      {
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        detail: sanitizePlainText(detail, 220),
        createdAt: Date.now(),
      },
      ...existing,
    ].slice(0, 40);
    localStorage.setItem(SECURITY_LOG_KEY, JSON.stringify(next));
  } catch {
    // ignore storage limits
  }
}

export function writeLocalStore<T>(key: string, payload: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ v: 3, ts: Date.now(), payload }));
  } catch {
    // ignore quota
  }
}

export function readLocalStore<T>(
  key: string,
  fallback: T,
  validator?: (candidate: unknown) => boolean
): { data: T; tampered: boolean } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { data: fallback, tampered: false };
    const parsed = safeJsonParse<unknown>(raw);
    if (!parsed) return { data: fallback, tampered: true };

    if (typeof parsed === 'object' && parsed !== null && 'payload' in parsed) {
      const inner = (parsed as { payload: T }).payload;
      if (validator && !validator(inner)) return { data: fallback, tampered: true };
      return { data: inner, tampered: false };
    }
    if (validator && !validator(parsed)) {
      return { data: fallback, tampered: true };
    }
    return { data: parsed as T, tampered: false };
  } catch {
    return { data: fallback, tampered: false };
  }
}

/**
 * Validates USDT BEP20 (BSC) TxID / Transaction Hash format strictly (0x + 64 hex chars).
 */
export function isValidUsdtTxId(txId: string, _network: 'USDT_BEP20' = 'USDT_BEP20'): boolean {
  const clean = txId.trim();
  return /^0x[a-fA-F0-9]{64}$/.test(clean);
}

/**
 * Validates USDT BEP20 (BSC) wallet address format strictly (0x + 40 hex chars).
 */
export function isValidUsdtWalletAddress(
  address: string,
  _network: 'USDT_BEP20' = 'USDT_BEP20'
): boolean {
  const clean = address.trim();
  return /^0x[a-fA-F0-9]{40}$/.test(clean);
}

export function generateSecureToken(length = 10): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const chars: string[] = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) {
      chars.push(alphabet[bytes[i] % alphabet.length]);
    }
    return chars.join('');
  }
  for (let i = 0; i < length; i += 1) {
    chars.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
  }
  return chars.join('');
}

export interface PasswordStrengthResult {
  level: 'weak' | 'medium' | 'strong';
  score: number;
  label: string;
  hints: string[];
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hints: string[] = [];
  let checks = 0;

  if (password.length >= 8) checks += 1;
  else hints.push('8 أحرف على الأقل');

  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) checks += 1;
  else hints.push('أحرف كبيرة وصغيرة');

  if (/\d/.test(password)) checks += 1;
  else hints.push('رقم واحد على الأقل');

  if (/[^A-Za-z0-9]/.test(password)) checks += 1;
  else hints.push('رمز خاص مثل (!@#$)');

  if (password.length >= 12 && checks >= 3) {
    checks = 4;
  }

  if (password.length < 8 || checks <= 1) {
    return { level: 'weak', score: Math.max(1, checks), label: 'ضعيفة', hints };
  }
  if (checks === 2 || checks === 3) {
    return { level: 'medium', score: checks, label: 'متوسطة', hints };
  }
  return { level: 'strong', score: 4, label: 'قوية', hints };
}

const actionTimestamps = new Map<string, number[]>();

export function checkRateLimit(
  actionKey: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = (actionTimestamps.get(actionKey) ?? []).filter((t) => now - t < windowMs);
  if (prev.length >= maxAttempts) {
    const oldest = prev[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  actionTimestamps.set(actionKey, [...prev, now]);
  return { allowed: true, retryAfterSec: 0 };
}

export function canonicalEmailKey(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

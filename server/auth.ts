import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db';

const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getJwtSecret(): Uint8Array {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return new TextEncoder().encode(envSecret);
  }
  return EPHEMERAL_SECRET;
}

export const SESSION_COOKIE_NAME = 'avq_session';

export function timingSafeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyPasswordCandidate(candidate: string, storedSecretOrHash: string): boolean {
  if (
    storedSecretOrHash.startsWith('$2a$') ||
    storedSecretOrHash.startsWith('$2b$') ||
    storedSecretOrHash.startsWith('$2y$')
  ) {
    return bcrypt.compareSync(candidate, storedSecretOrHash);
  }
  return timingSafeStringMatch(candidate, storedSecretOrHash);
}

export function hasEnvAdminConfigured(): boolean {
  const uid = process.env.ADMIN_USER_ID?.trim();
  const pwd = process.env.ADMIN_PASSWORD?.trim();
  return Boolean(uid && pwd);
}

export function getClaimedAdmin(): { userId: string; passwordHash: string } | null {
  const db = getDb();
  const row = db
    .prepare('SELECT user_id, password_hash FROM admin_auth WHERE id = ?')
    .get('owner') as { user_id: string; password_hash: string } | undefined;
  if (!row) return null;
  return { userId: row.user_id, passwordHash: row.password_hash };
}

export function isSetupRequired(): boolean {
  if (hasEnvAdminConfigured()) return false;
  return getClaimedAdmin() === null;
}

export function claimFirstRunAdmin(userId: string, password: string): { ok: boolean; error?: string } {
  if (hasEnvAdminConfigured()) {
    return { ok: false, error: 'Admin credentials are already configured via environment.' };
  }
  const db = getDb();
  const passwordHash = bcrypt.hashSync(password, 12);
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db.prepare('SELECT id FROM admin_auth WHERE id = ?').get('owner');
    if (existing) {
      db.exec('ROLLBACK');
      return { ok: false, error: 'Admin account has already been claimed.' };
    }
    db.prepare(
      'INSERT INTO admin_auth (id, user_id, password_hash, claimed_at) VALUES (?, ?, ?, ?)',
    ).run('owner', userId, passwordHash, new Date().toISOString());
    db.exec('COMMIT');
    return { ok: true };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function verifyAdminCredentials(userId: string, password: string): boolean {
  const envUid = process.env.ADMIN_USER_ID?.trim();
  const envPwd = process.env.ADMIN_PASSWORD?.trim();
  if (envUid && envPwd) {
    const uidOk = timingSafeStringMatch(userId.trim(), envUid);
    const pwdOk = verifyPasswordCandidate(password, envPwd);
    return uidOk && pwdOk;
  }
  const claimed = getClaimedAdmin();
  if (!claimed) return false;
  const uidOk = timingSafeStringMatch(userId.trim(), claimed.userId);
  const pwdOk = verifyPasswordCandidate(password, claimed.passwordHash);
  return uidOk && pwdOk;
}

export async function signSessionToken(userId: string, rememberMe = false): Promise<{
  token: string;
  maxAgeSeconds: number;
}> {
  const maxAgeSeconds = rememberMe ? 7 * 24 * 60 * 60 : 8 * 60 * 60;
  const token = await new SignJWT({ sub: userId, role: 'owner' })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(getJwtSecret());
  return { token, maxAgeSeconds };
}

export async function verifySessionToken(token: string): Promise<{ sub: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (typeof payload.sub === 'string' && payload.sub.length > 0) {
      return { sub: payload.sub };
    }
    return null;
  } catch {
    return null;
  }
}

export function setSessionCookie(req: Request, res: Response, token: string, maxAgeSeconds: number) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps ? true : undefined,
    path: '/',
    maxAge: maxAgeSeconds * 1000,
  });
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps ? true : undefined,
    path: '/',
  });
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    return;
  }
  const session = await verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Session expired or invalid' } });
    return;
  }

  // CSRF check for cookie-authenticated mutating requests
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasBearer && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const xrw = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    let originHostMatches = false;
    if (origin && host) {
      try {
        originHostMatches = new URL(origin).host === host;
      } catch {
        originHostMatches = false;
      }
    }
    if (xrw !== 'XMLHttpRequest' && !originHostMatches) {
      res.status(403).json({ error: { code: 'CSRF_BLOCKED', message: 'Invalid request origin' } });
      return;
    }
  }

  (req as Request & { adminUser?: string }).adminUser = session.sub;
  next();
}

// Simple in-memory rate limiter (5 attempts / 15 min / IP for login; customizable)
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (bucket.count >= maxRequests) {
    return { allowed: false, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function resetRateLimit(key: string) {
  rateBuckets.delete(key);
}

export function hashShareToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateShareToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: hashShareToken(token) };
}

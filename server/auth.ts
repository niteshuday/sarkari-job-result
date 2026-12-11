import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { readDatabase, writeDatabase } from './store';

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface SessionPayload {
  sub: 'admin';
  iat: number;
  exp: number;
}

export function getAdminAuthStatus(): {
  envConfigured: boolean;
  needsBootstrap: boolean;
} {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return { envConfigured: true, needsBootstrap: false };
  }
  const db = readDatabase();
  return {
    envConfigured: false,
    needsBootstrap: !db.adminCredentialHash,
  };
}

const PBKDF2_PREFIX = 'pbkdf2_sha256';
const PBKDF2_ITERATIONS = 120_000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256')
    .toString('hex');
  return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${salt.toString('hex')}$${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  if (stored.startsWith(`${PBKDF2_PREFIX}$`)) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number.parseInt(parts[1], 10);
    if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) {
      return false;
    }
    const saltHex = parts[2];
    const originalHex = parts[3];
    if (!saltHex || !originalHex) return false;
    const saltBuf = Buffer.from(saltHex, 'hex');
    const originalBuf = Buffer.from(originalHex, 'hex');
    const derivedBuf = crypto.pbkdf2Sync(password, saltBuf, iterations, originalBuf.length, 'sha256');
    if (derivedBuf.length !== originalBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, originalBuf);
  }

  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export function verifyAdminPasscode(input: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = crypto.createHash('sha256').update(input).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const db = readDatabase();
  if (!db.adminCredentialHash) return false;
  return verifyPasswordHash(input, db.adminCredentialHash);
}

export function bootstrapAdminCredential(password: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return false;
  }
  const db = readDatabase();
  if (db.adminCredentialHash) {
    return false;
  }
  db.adminCredentialHash = hashPassword(password);
  writeDatabase(db);
  return true;
}

export function createAdminToken(): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: 'admin',
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf-8')
    ) as SessionPayload;
    return decoded.sub === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  next();
}

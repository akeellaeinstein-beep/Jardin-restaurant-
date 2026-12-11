import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { mutateStore, readStore } from './store.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expectedBuffer = Buffer.from(keyHex, 'hex');
  const actualBuffer = crypto.scryptSync(password, salt, 64);
  if (expectedBuffer.length !== actualBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

interface SessionPayload {
  role: 'admin';
  iat: number;
  exp: number;
  nonce: string;
}

export function issueAdminToken(): { token: string; expiresAt: string } {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + 60 * 60 * 8; // 8 hours
  const payload: SessionPayload = {
    role: 'admin',
    iat: now,
    exp,
    nonce: crypto.randomBytes(12).toString('hex'),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (payload.role !== 'admin') return false;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function getAdminAuthStatus(): Promise<{
  mode: 'env' | 'claimed' | 'unconfigured';
  needsSetup: boolean;
}> {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (envPassword) {
    return { mode: 'env', needsSetup: false };
  }
  const store = await readStore();
  if (store.adminPasswordHash) {
    return { mode: 'claimed', needsSetup: false };
  }
  return { mode: 'unconfigured', needsSetup: true };
}

export async function setupInitialAdminPassword(password: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (envPassword) {
    return {
      ok: false,
      error: 'Un mot de passe administrateur est déjà défini dans la configuration serveur.',
    };
  }
  if (typeof password !== 'string' || password.trim().length < 8) {
    return {
      ok: false,
      error: 'Le mot de passe doit contenir au moins 8 caractères.',
    };
  }

  return mutateStore((draft) => {
    if (draft.adminPasswordHash) {
      return {
        ok: false,
        error: 'Le compte administrateur a déjà été initialisé.',
      };
    }
    draft.adminPasswordHash = hashPassword(password.trim());
    return { ok: true };
  });
}

export async function verifyAdminCredentials(password: string): Promise<boolean> {
  if (typeof password !== 'string' || !password) return false;
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (envPassword) {
    return constantTimeCompareStrings(password, envPassword);
  }
  const store = await readStore();
  if (!store.adminPasswordHash) return false;
  return verifyPasswordHash(password, store.adminPasswordHash);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentification administrateur requise.',
    });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({
      error: 'Session administrateur invalide ou expirée. Veuillez vous reconnecter.',
    });
    return;
  }
  next();
}

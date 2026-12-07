import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { ownerSettings, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

const OWNER_KEY = 'owner_passcode';
const INITIAL_ADMIN_EMAIL = (process.env.OWNER_EMAIL || 'edwinmunene558@gmail.com').toLowerCase();

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface AuthenticatedActor {
  uid: string;
  email: string;
  name: string;
  role: 'buyer' | 'owner';
  dbUserId?: number;
  authType: 'firebase' | 'owner_token';
}

export interface AuthRequest extends Request {
  actor?: AuthenticatedActor;
}

export function hashPasscode(passcode: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPasscode(passcode: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPasscode(passcode, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signOwnerToken(email: string): string {
  const payload = {
    sub: 'owner-console',
    email,
    role: 'owner',
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `own_${encoded}.${sig}`;
}

export function verifyOwnerToken(token: string): { email: string } | null {
  if (!token.startsWith('own_')) return null;
  const raw = token.slice(4);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp || parsed.role !== 'owner') {
      return null;
    }
    return { email: String(parsed.email || INITIAL_ADMIN_EMAIL) };
  } catch {
    return null;
  }
}

export async function getOrCreateDbUser(uid: string, email: string, name?: string) {
  const normalizedEmail = email.toLowerCase();
  const isInitialAdmin = normalizedEmail === INITIAL_ADMIN_EMAIL;

  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    const current = existing[0];
    if (isInitialAdmin && current.role !== 'owner') {
      const [updated] = await db
        .update(users)
        .set({ role: 'owner', email: normalizedEmail, name: name || current.name })
        .where(eq(users.uid, uid))
        .returning();
      return updated;
    }
    return current;
  }

  const [created] = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      name: name || normalizedEmail.split('@')[0] || 'Guest',
      role: isInitialAdmin ? 'owner' : 'buyer',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        name: name || normalizedEmail.split('@')[0] || 'Guest',
      },
    })
    .returning();

  return created;
}

export async function resolveBearerActor(authHeader?: string): Promise<AuthenticatedActor | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  if (token.startsWith('own_')) {
    const verified = verifyOwnerToken(token);
    if (!verified) return null;
    return {
      uid: 'owner-console',
      email: verified.email,
      name: 'Restaurant Owner',
      role: 'owner',
      authType: 'owner_token',
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const dbUser = await getOrCreateDbUser(decoded.uid, email, decoded.name);
    const role: 'buyer' | 'owner' =
      dbUser.role === 'owner' || email === INITIAL_ADMIN_EMAIL ? 'owner' : 'buyer';

    return {
      uid: decoded.uid,
      email,
      name: dbUser.name || decoded.name || email.split('@')[0] || 'Guest',
      role,
      dbUserId: dbUser.id,
      authType: 'firebase',
    };
  } catch {
    return null;
  }
}

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const actor = await resolveBearerActor(req.headers.authorization);
  if (actor) {
    req.actor = actor;
  }
  next();
};

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const actor = await resolveBearerActor(req.headers.authorization);
  if (!actor) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.actor = actor;
  next();
};

export const requireOwner = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const actor = await resolveBearerActor(req.headers.authorization);
  if (!actor) {
    return res.status(401).json({ error: 'Owner authentication required' });
  }
  if (actor.role !== 'owner') {
    return res.status(403).json({ error: 'Owner permissions required' });
  }
  req.actor = actor;
  next();
};

export async function getOwnerAuthStatus(): Promise<{
  envPasscodeConfigured: boolean;
  ownerClaimed: boolean;
}> {
  const envConfigured = Boolean(process.env.OWNER_ADMIN_PASSCODE?.trim());
  if (envConfigured) {
    return { envPasscodeConfigured: true, ownerClaimed: true };
  }
  const rows = await db
    .select()
    .from(ownerSettings)
    .where(eq(ownerSettings.key, OWNER_KEY))
    .limit(1);
  return {
    envPasscodeConfigured: false,
    ownerClaimed: rows.length > 0,
  };
}

export async function claimInitialOwnerPasscode(passcode: string): Promise<string> {
  const status = await getOwnerAuthStatus();
  if (status.envPasscodeConfigured || status.ownerClaimed) {
    throw new Error('Owner passcode is already configured.');
  }
  const { hash, salt } = hashPasscode(passcode);
  await db.insert(ownerSettings).values({
    key: OWNER_KEY,
    valueHash: hash,
    salt,
  });
  return signOwnerToken(INITIAL_ADMIN_EMAIL);
}

export async function verifyOwnerPasscodeAndIssueToken(passcode: string): Promise<string | null> {
  const envPass = process.env.OWNER_ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return signOwnerToken(INITIAL_ADMIN_EMAIL);
    }
    return null;
  }

  const rows = await db
    .select()
    .from(ownerSettings)
    .where(eq(ownerSettings.key, OWNER_KEY))
    .limit(1);
  if (rows.length === 0) return null;

  const valid = verifyPasscode(passcode, rows[0].valueHash, rows[0].salt);
  return valid ? signOwnerToken(INITIAL_ADMIN_EMAIL) : null;
}

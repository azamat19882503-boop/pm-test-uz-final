import type { NextFunction, Request, Response } from 'express';
import { PRIMARY_ADMIN_EMAILS } from '../src/lib/adminConfig.ts';
import {
  extractBearerToken,
  getFirebaseDatabaseId,
  getFirebaseProjectId,
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from './firebaseToken.js';

const ADMIN_DOC_CACHE_TTL_MS = 5 * 60 * 1000;
const adminDocCache = new Map<string, { allowed: boolean; expiresAt: number }>();

export type AdminRoleSource = 'primary' | 'env' | 'firestore_doc';

export interface AuthenticatedAdminRequest extends Request {
  adminUser?: VerifiedFirebaseToken;
  adminRoleSource?: AdminRoleSource;
}

export function getEnvAdminEmails(): string[] {
  const extra = (process.env.ADMIN_EMAILS || '').trim();
  if (!extra) return [];
  const emails = new Set<string>();
  for (const part of extra.split(/[,\s]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned && cleaned.includes('@')) {
      emails.add(cleaned);
    }
  }
  return Array.from(emails);
}

function getPrimaryAdminEmailSet(): Set<string> {
  return new Set<string>(PRIMARY_ADMIN_EMAILS.map((e) => e.toLowerCase()));
}

async function hasFirestoreAdminDoc(uid: string, bearerToken: string): Promise<boolean> {
  if (!uid || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;

  const now = Date.now();
  const cached = adminDocCache.get(uid);
  if (cached && cached.expiresAt > now) {
    return cached.allowed;
  }

  const projectId = getFirebaseProjectId();
  if (!projectId) return false;
  const dbId = getFirebaseDatabaseId() || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(uid)}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
      signal: AbortSignal.timeout(5000),
    });
    const allowed = res.ok;
    if (adminDocCache.size > 500) {
      for (const [k, v] of adminDocCache) {
        if (v.expiresAt <= now) adminDocCache.delete(k);
      }
    }
    adminDocCache.set(uid, { allowed, expiresAt: now + ADMIN_DOC_CACHE_TTL_MS });
    return allowed;
  } catch {
    return false;
  }
}

/**
 * Verifies the caller's Firebase ID token and ensures they are a verified
 * administrator (primary allowlist email, ADMIN_EMAILS env var, or /admins/{uid}).
 * Always fails closed when auth is missing, invalid, or unconfigured.
 */
export async function requireAdminAuth(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    res.status(503).json({
      error: 'Serverda administrator autentifikatsiyasi sozlanmagan (FIREBASE_PROJECT_ID).',
      code: 'AUTH_NOT_CONFIGURED',
    });
    return;
  }

  const bearer = extractBearerToken(req.headers.authorization);
  if (!bearer) {
    res.status(401).json({
      error: 'Administrator sifatida tizimga kirish talab qilinadi.',
      code: 'ADMIN_AUTH_REQUIRED',
    });
    return;
  }

  const verified = await verifyFirebaseIdToken(bearer);
  if (!verified) {
    res.status(401).json({
      error: 'Sessiya muddati tugagan yoki token yaroqsiz. Qaytadan kiring.',
      code: 'INVALID_ADMIN_TOKEN',
    });
    return;
  }

  if (!verified.emailVerified) {
    res.status(403).json({
      error: 'Administrator email manzili tasdiqlanmagan.',
      code: 'EMAIL_NOT_VERIFIED',
    });
    return;
  }

  const emailLower = verified.email.trim().toLowerCase();
  const isPrimaryAdmin = emailLower.length > 0 && getPrimaryAdminEmailSet().has(emailLower);

  if (isPrimaryAdmin) {
    req.adminUser = verified;
    req.adminRoleSource = 'primary';
    next();
    return;
  }

  const isDynamicAdmin = await hasFirestoreAdminDoc(verified.uid, bearer);
  if (isDynamicAdmin) {
    req.adminUser = verified;
    req.adminRoleSource = 'firestore_doc';
    next();
    return;
  }

  const isEnvAdmin = emailLower.length > 0 && getEnvAdminEmails().includes(emailLower);
  if (isEnvAdmin) {
    req.adminUser = verified;
    req.adminRoleSource = 'env';
    next();
    return;
  }

  res.status(403).json({
    error: 'Bu amal faqat tasdiqlangan administratorlar uchun ruxsat etilgan.',
    code: 'ADMIN_FORBIDDEN',
  });
}

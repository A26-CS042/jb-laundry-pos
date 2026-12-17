/**
 * Middleware Autentikasi (JWT) & Otorisasi Peran (RBAC OWNER/STAFF)
 */

import { RequestHandler } from 'express';
import { UserRole } from '@prisma/client';
import { AUTH_COOKIE, CLIENT_ORIGINS, isOriginAllowed } from '../config/env';
import { findActiveUser, verifyAccessToken } from '../services/auth.service';
import AppError from '../utils/appError';
import asyncHandler from '../utils/asyncHandler';

export type TokenSource = 'cookie' | 'bearer';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ROLE_LABELS: Record<UserRole, string> = { OWNER: 'pemilik usaha', STAFF: 'kasir' };
const LOGIN_REQUIRED = 'Autentikasi diperlukan. Silakan login terlebih dahulu.';
const UNTRUSTED_ORIGIN = 'Permintaan ditolak karena asal (Origin) request tidak diizinkan.';

/** Cookie HttpOnly diutamakan; header `Authorization: Bearer` untuk klien non-browser. */
export const extractAccessToken = (
  cookieValue: unknown,
  authorizationHeader: string | undefined
): { token: string; source: TokenSource } | null => {
  if (typeof cookieValue === 'string' && cookieValue.trim()) {
    return { token: cookieValue.trim(), source: 'cookie' };
  }
  const match = authorizationHeader?.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? { token: match[1], source: 'bearer' } : null;
};

/** Origin pemanggil dari header `Origin`, atau dari `Referer` bila browser tidak mengirim Origin. */
export const resolveRequestOrigin = (origin: string | undefined, referer: string | undefined): string | null => {
  if (origin?.trim()) {
    return origin.trim();
  }
  if (!referer) {
    return null;
  }
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
};

/**
 * Proteksi CSRF dasar: cookie ikut terkirim otomatis dari situs lain, jadi request mutasi yang
 * diautentikasi lewat cookie wajib berasal dari origin frontend yang terdaftar. Origin kosong ditolak,
 * dan pola `*` tidak dihitung karena akan meloloskan situs mana pun.
 */
export const isTrustedMutationOrigin = (origin: string | null, allowedOrigins: string[]): boolean =>
  Boolean(origin) && isOriginAllowed(origin as string, allowedOrigins.filter((pattern) => pattern !== '*'));

/**
 * Proteksi CSRF untuk endpoint publik berbasis cookie (mis. POST /auth/logout):
 * bila cookie sesi ikut terkirim, Origin/Referer wajib terdaftar di CLIENT_ORIGINS.
 * Request tanpa cookie (klien non-browser/Bearer) tetap diizinkan.
 */
export const createCookieOriginGuard =
  (allowedOrigins: string[] = CLIENT_ORIGINS, cookieName: string = AUTH_COOKIE.name): RequestHandler =>
  (req, _res, next) => {
    const cookieValue = req.cookies?.[cookieName];
    if (typeof cookieValue === 'string' && cookieValue.trim()) {
      if (!isTrustedMutationOrigin(resolveRequestOrigin(req.get('origin'), req.get('referer')), allowedOrigins)) {
        next(new AppError(403, UNTRUSTED_ORIGIN));
        return;
      }
    }
    next();
  };

export const requireTrustedOriginIfCookiePresent: RequestHandler = createCookieOriginGuard();

export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const extracted = extractAccessToken(req.cookies?.[AUTH_COOKIE.name], req.get('authorization'));
  if (!extracted) {
    throw new AppError(401, LOGIN_REQUIRED);
  }

  if (
    extracted.source === 'cookie' &&
    MUTATING_METHODS.has(req.method) &&
    !isTrustedMutationOrigin(resolveRequestOrigin(req.get('origin'), req.get('referer')), CLIENT_ORIGINS)
  ) {
    throw new AppError(403, UNTRUSTED_ORIGIN);
  }

  const claims = verifyAccessToken(extracted.token);
  const user = await findActiveUser(claims.sub);
  if (!user) {
    throw new AppError(401, 'Sesi tidak valid: akun tidak ditemukan atau sudah dinonaktifkan. Silakan login kembali.');
  }

  req.user = { id: user.id, role: user.role };
  next();
});

/**
 * Autentikasi opsional untuk endpoint publik yang perilakunya membedakan staf login
 * (mis. staf kasir memindahkan thread chat ke antrean pick-up tanpa nomor WA).
 */
export const optionalAuthenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const extracted = extractAccessToken(req.cookies?.[AUTH_COOKIE.name], req.get('authorization'));
  if (!extracted) {
    req.user = undefined;
    next();
    return;
  }

  if (
    extracted.source === 'cookie' &&
    MUTATING_METHODS.has(req.method) &&
    !isTrustedMutationOrigin(resolveRequestOrigin(req.get('origin'), req.get('referer')), CLIENT_ORIGINS)
  ) {
    req.user = undefined;
    next();
    return;
  }

  try {
    const claims = verifyAccessToken(extracted.token);
    const user = await findActiveUser(claims.sub);
    req.user = user ? { id: user.id, role: user.role } : undefined;
  } catch {
    req.user = undefined;
  }
  next();
});

export const authorize =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) {
      next(new AppError(401, LOGIN_REQUIRED));
      return;
    }
    if (!roles.includes(req.user.role)) {
      const allowed = roles.map((role) => ROLE_LABELS[role]).join(' & ');
      next(new AppError(403, `Akses ditolak: fitur ini khusus ${allowed}.`));
      return;
    }
    next();
  };

/** Layar kasir: STAFF dan OWNER. */
export const requireCashier: RequestHandler[] = [authenticate, authorize('STAFF', 'OWNER')];
/** Dasbor, laporan, dan analitik pelanggan: hanya OWNER. */
export const requireOwner: RequestHandler[] = [authenticate, authorize('OWNER')];

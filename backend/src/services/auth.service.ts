import bcrypt from 'bcryptjs';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import prisma from '../config/prisma';
import { JWT_SECRET } from '../config/env';
import AppError from '../utils/appError';

// Sesi biasa sepanjang satu hari kerja; "ingat saya" untuk perangkat kasir milik outlet.
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const REMEMBER_ME_TTL_SECONDS = 7 * 24 * 60 * 60;

const JWT_ISSUER = 'jb-laundry-backend';
const JWT_AUDIENCE = 'jb-laundry-pos';
const USER_ROLES: readonly UserRole[] = ['OWNER', 'STAFF'];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
}

export interface IssuedAccessToken {
  token: string;
  expiresAt: Date;
}

const INVALID_CREDENTIALS = 'Email atau kata sandi salah.';

const requireJwtSecret = (secret: string | null): string => {
  if (!secret) {
    throw new AppError(500, 'Konfigurasi autentikasi server belum lengkap (JWT_SECRET). Hubungi admin sistem.');
  }
  return secret;
};

export const issueAccessToken = (
  user: { id: string; role: UserRole },
  ttlSeconds: number,
  secret: string | null = JWT_SECRET
): IssuedAccessToken => {
  const token = jwt.sign({ role: user.role }, requireJwtSecret(secret), {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: ttlSeconds,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
  const { exp } = jwt.decode(token) as JwtPayload;
  return { token, expiresAt: new Date((exp as number) * 1000) };
};

export const verifyAccessToken = (token: string, secret: string | null = JWT_SECRET): AccessTokenClaims => {
  const key = requireJwtSecret(secret);

  let payload: string | JwtPayload;
  try {
    // Algoritma dikunci ke HS256 agar token `alg: none` atau algoritma lain tidak pernah diterima.
    payload = jwt.verify(token, key, { algorithms: ['HS256'], issuer: JWT_ISSUER, audience: JWT_AUDIENCE });
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(401, 'Sesi login sudah berakhir. Silakan login kembali.');
    }
    if (err instanceof jwt.JsonWebTokenError) {
      throw new AppError(401, 'Token autentikasi tidak valid. Silakan login kembali.');
    }
    throw err;
  }

  if (
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    !USER_ROLES.includes(payload.role)
  ) {
    throw new AppError(401, 'Token autentikasi tidak valid. Silakan login kembali.');
  }
  return { sub: payload.sub, role: payload.role };
};

let dummyHash: Promise<string> | null = null;

// Email yang tidak terdaftar tetap menjalani bcrypt.compare agar waktu respons tidak membocorkan
// email mana yang punya akun.
const getDummyHash = (): Promise<string> => {
  dummyHash ??= bcrypt.hash('jb-laundry-dummy-password', 10);
  return dummyHash;
};

export const verifyCredentials = async (email: string, password: string): Promise<AuthUser> => {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = await bcrypt.compare(password, user?.password_hash ?? (await getDummyHash()));

  if (!user || !passwordMatches) {
    throw new AppError(401, INVALID_CREDENTIALS);
  }
  // Dicek setelah kata sandi cocok agar status akun tidak bisa ditebak tanpa kata sandi.
  if (!user.is_active) {
    throw new AppError(403, 'Akun Anda sedang dinonaktifkan. Hubungi pemilik usaha.');
  }

  return { id: user.id, name: user.name, email: user.email, role: user.role };
};

/**
 * Dipanggil di setiap request terproteksi: peran dan status aktif dibaca ulang dari database,
 * sehingga akun kasir yang dinonaktifkan pemilik langsung kehilangan akses meski tokennya belum kedaluwarsa.
 */
export const findActiveUser = async (id: string): Promise<{ id: string; role: UserRole } | null> => {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true, is_active: true } });
  return user && user.is_active ? { id: user.id, role: user.role } : null;
};

export const getProfile = async (id: string): Promise<AuthUser> => {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!user) {
    throw new AppError(401, 'Sesi tidak valid: akun tidak ditemukan. Silakan login kembali.');
  }
  return user;
};

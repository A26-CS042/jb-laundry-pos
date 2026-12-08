import { CookieOptions, Response } from 'express';
import { AUTH_COOKIE, AuthCookieConfig } from '../config/env';

// Browser hanya menghapus cookie bila name, domain, dan path-nya sama persis dengan saat dibuat,
// jadi set dan clear wajib memakai atribut dari satu sumber ini.
export const authCookieOptions = (config: AuthCookieConfig = AUTH_COOKIE): CookieOptions => ({
  httpOnly: true,
  secure: config.secure,
  sameSite: config.sameSite,
  path: '/',
  ...(config.domain ? { domain: config.domain } : {}),
});

/** `maxAgeMs` kosong = session cookie (hilang saat browser ditutup). */
export const setAuthCookie = (res: Response, token: string, maxAgeMs?: number): void => {
  res.cookie(AUTH_COOKIE.name, token, maxAgeMs ? { ...authCookieOptions(), maxAge: maxAgeMs } : authCookieOptions());
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie(AUTH_COOKIE.name, authCookieOptions());
};

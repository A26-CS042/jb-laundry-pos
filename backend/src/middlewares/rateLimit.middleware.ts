/**
 * Middleware Pembatasan Laju Permintaan (In-Memory Fixed-Window Rate Limiter)
 * Tanpa dependency eksternal maupun background timer agar aman di serverless dan test runner.
 */

import { Request, RequestHandler } from 'express';
import {
  RATE_LIMIT_API_MAX,
  RATE_LIMIT_API_WINDOW_MS,
  RATE_LIMIT_CHAT_MAX,
  RATE_LIMIT_CHAT_WINDOW_MS,
  RATE_LIMIT_LOGIN_MAX,
  RATE_LIMIT_LOGIN_WINDOW_MS,
} from '../config/env';
import { error } from '../utils/response';

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message: string;
  maxEntries?: number;
  now?: () => number;
  keyGenerator?: (req: Request) => string;
}

export type RateLimiterMiddleware = RequestHandler & { reset: () => void };

interface WindowEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_ENTRIES = 10_000;

/**
 * Mengekstrak IP klien dengan menormalisasi IPv4-mapped IPv6 (`::ffff:127.0.0.1` -> `127.0.0.1`).
 */
export const resolveClientIp = (req: Request): string => {
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
};

/**
 * Membuat middleware rate limiter fixed-window dengan pembersihan entri kedaluwarsa secara lazy.
 */
export const createRateLimiter = (options: RateLimiterOptions): RateLimiterMiddleware => {
  const {
    windowMs,
    max,
    message,
    maxEntries = DEFAULT_MAX_ENTRIES,
    now = () => Date.now(),
    keyGenerator = resolveClientIp,
  } = options;

  const store = new Map<string, WindowEntry>();

  const pruneIfNeeded = (currentTime: number): void => {
    if (store.size < maxEntries) {
      return;
    }

    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= currentTime) {
        store.delete(key);
      }
    }

    while (store.size >= maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      store.delete(oldestKey);
    }
  };

  const middleware: RateLimiterMiddleware = (req, res, next) => {
    const currentTime = now();
    const key = keyGenerator(req);
    const existing = store.get(key);

    let entry: WindowEntry;
    if (!existing || existing.resetAt <= currentTime) {
      if (!existing) {
        pruneIfNeeded(currentTime);
      }
      entry = { count: 1, resetAt: currentTime + windowMs };
      store.set(key, entry);
    } else {
      existing.count += 1;
      entry = existing;
    }

    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000));
    const remaining = Math.max(0, max - entry.count);

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return error(res, {
        statusCode: 429,
        message,
      });
    }

    next();
  };

  middleware.reset = () => {
    store.clear();
  };

  return middleware;
};

export const loginRateLimiter: RateLimiterMiddleware = createRateLimiter({
  windowMs: RATE_LIMIT_LOGIN_WINDOW_MS,
  max: RATE_LIMIT_LOGIN_MAX,
  message: 'Terlalu banyak percobaan login. Silakan coba kembali beberapa saat lagi.',
});

export const chatRateLimiter: RateLimiterMiddleware = createRateLimiter({
  windowMs: RATE_LIMIT_CHAT_WINDOW_MS,
  max: RATE_LIMIT_CHAT_MAX,
  message: 'Terlalu banyak permintaan ke asisten chat. Silakan tunggu sebentar sebelum mengirim pesan lagi.',
});

export const apiRateLimiter: RateLimiterMiddleware = createRateLimiter({
  windowMs: RATE_LIMIT_API_WINDOW_MS,
  max: RATE_LIMIT_API_MAX,
  message: 'Terlalu banyak permintaan API. Silakan coba kembali beberapa saat lagi.',
});

export const resetAllRateLimiters = (): void => {
  loginRateLimiter.reset();
  chatRateLimiter.reset();
  apiRateLimiter.reset();
};

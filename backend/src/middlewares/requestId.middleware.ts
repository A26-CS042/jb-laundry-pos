import crypto from 'node:crypto';
import { RequestHandler } from 'express';
import { runWithRequestContext } from '../utils/requestContext';

export const REQUEST_ID_HEADER = 'X-Request-Id';
export const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{8,64}$/;

/**
 * Memvalidasi X-Request-Id dari proxy/klien agar bebas newline/log-injection,
 * atau membuat UUID v4 baru bila kosong / tidak valid.
 */
export const resolveRequestId = (rawHeader: unknown): string => {
  if (typeof rawHeader === 'string') {
    const trimmed = rawHeader.trim();
    if (REQUEST_ID_PATTERN.test(trimmed)) {
      return trimmed;
    }
  }
  return crypto.randomUUID();
};

export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const requestId = resolveRequestId(req.get(REQUEST_ID_HEADER));
  res.setHeader(REQUEST_ID_HEADER, requestId);
  runWithRequestContext({ requestId }, () => {
    next();
  });
};

export default requestIdMiddleware;

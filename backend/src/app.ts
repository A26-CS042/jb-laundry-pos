/**
 * Express Application Configuration
 */

import express, { Application, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import { CLIENT_ORIGINS, isOriginAllowed, NODE_ENV, REQUEST_BODY_LIMIT, TRUST_PROXY } from './config/env';
import v1Router from './routes/v1';
import errorHandler from './middlewares/error.middleware';
import requestIdMiddleware from './middlewares/requestId.middleware';
import { getRequestId } from './utils/requestContext';
import { error } from './utils/response';

morgan.token('request-id', () => getRequestId() ?? '-');

export const app: Application = express();

app.set('trust proxy', TRUST_PROXY);

app.use(helmet());
app.use(requestIdMiddleware);

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, isOriginAllowed(origin, CLIENT_ORIGINS));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['Idempotency-Replayed', 'X-Request-Id'],
    credentials: true,
  })
);

if (NODE_ENV !== 'test') {
  app.use(
    morgan(
      NODE_ENV === 'development'
        ? ':method :url :status :response-time ms [req=:request-id]'
        : ':remote-addr - :remote-user [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] [req=:request-id]'
    )
  );
}

app.use(express.json({ limit: REQUEST_BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: REQUEST_BODY_LIMIT }));
app.use(cookieParser());

app.get('/', (_req: Request, res: Response) => {
  res.json({
    name: 'JB Laundry POS & Rekap Kas Otomatis MVP - Backend Gateway API',
    team: 'A26-CS042',
    author: 'Daffa Ramadhia Nova (FS)',
    documentation: '/api/v1/health',
    status: 'online',
  });
});

app.use('/api/v1', v1Router);

app.use((req: Request, res: Response) => {
  return error(res, {
    statusCode: 404,
    message: `Rute '${req.method} ${req.originalUrl}' tidak ditemukan pada server ini.`,
  });
});

app.use(errorHandler);

export default app;

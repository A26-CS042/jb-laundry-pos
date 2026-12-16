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
import { error } from './utils/response';

export const app: Application = express();

app.set('trust proxy', TRUST_PROXY);

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, isOriginAllowed(origin, CLIENT_ORIGINS));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key'],
    exposedHeaders: ['Idempotency-Replayed'],
    credentials: true,
  })
);

if (NODE_ENV !== 'test') {
  app.use(morgan(NODE_ENV === 'development' ? 'dev' : 'combined'));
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

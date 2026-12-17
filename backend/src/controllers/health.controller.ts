import { Request, Response } from 'express';
import prisma from '../config/prisma';
import fastApiClient from '../config/axios';
import { error as sendError, success } from '../utils/response';

const DB_READY_TIMEOUT_MS = 3000;
const AI_READY_TIMEOUT_MS = 1500;

export interface ReadinessDeps {
  checkDatabase: () => Promise<unknown>;
  checkAiService: () => Promise<unknown>;
  dbTimeoutMs?: number;
  aiTimeoutMs?: number;
}

const defaultDeps: ReadinessDeps = {
  checkDatabase: () => prisma.$queryRaw`SELECT 1`,
  checkAiService: () => fastApiClient.get('/health', { timeout: AI_READY_TIMEOUT_MS }),
  dbTimeoutMs: DB_READY_TIMEOUT_MS,
  aiTimeoutMs: AI_READY_TIMEOUT_MS,
};

const runWithTimeout = async <T>(
  task: () => Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
};

export const getLiveness = (_req: Request, res: Response): Response => {
  return success(res, {
    statusCode: 200,
    message: 'Backend Express API Gateway JB Laundry siap melayani.',
    data: {
      service: 'JB Laundry Backend Gateway',
      environment: process.env.NODE_ENV || 'development',
      version: '1.0.0',
      uptime_seconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      gateway_pattern: 'Strict Server-to-Server Gateway (Frontend -> Express -> FastAPI)',
    },
  });
};

export const createReadinessHandler =
  (deps: ReadinessDeps = defaultDeps) =>
  async (req: Request, res: Response): Promise<void> => {
    const dbTimeoutMs = deps.dbTimeoutMs ?? DB_READY_TIMEOUT_MS;
    const aiTimeoutMs = deps.aiTimeoutMs ?? AI_READY_TIMEOUT_MS;
    const shouldCheckAi = String(req.query.check_ai ?? '').toLowerCase() === 'true';

    const dbStarted = Date.now();
    try {
      await runWithTimeout(deps.checkDatabase, dbTimeoutMs, 'Database readiness timeout');
    } catch {
      const latencyMs = Date.now() - dbStarted;
      // Jangan pernah membocorkan error SQL atau string koneksi database ke klien.
      sendError(res, {
        statusCode: 503,
        message: 'Layanan belum siap: koneksi basis data tidak tersedia.',
        errors: [
          {
            field: 'database',
            message: 'unavailable',
          },
        ],
      });
      void latencyMs;
      return;
    }

    const dbLatencyMs = Date.now() - dbStarted;
    const checks: Record<string, { status: 'up' | 'down'; latency_ms: number }> = {
      database: { status: 'up', latency_ms: dbLatencyMs },
    };

    let overallStatus: 'ready' | 'degraded' = 'ready';

    if (shouldCheckAi) {
      const aiStarted = Date.now();
      try {
        await runWithTimeout(deps.checkAiService, aiTimeoutMs, 'AI service readiness timeout');
        checks.ai_service = { status: 'up', latency_ms: Date.now() - aiStarted };
      } catch {
        overallStatus = 'degraded';
        checks.ai_service = { status: 'down', latency_ms: Date.now() - aiStarted };
      }
    }

    success(res, {
      statusCode: 200,
      message:
        overallStatus === 'ready'
          ? 'Sistem siap melayani permintaan.'
          : 'Basis data siap, namun layanan AI sedang tidak tersedia (mode fallback aktif).',
      data: {
        status: overallStatus,
        service: 'JB Laundry Backend Gateway',
        timestamp: new Date().toISOString(),
        checks,
      },
    });
  };

export const getReadiness = createReadinessHandler();

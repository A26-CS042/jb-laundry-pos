/**
 * Prisma Client Singleton Instance
 * Mencegah multiple connections pada hot-reload maupun serverless warm container
 */

import { PrismaClient } from '@prisma/client';
import { NODE_ENV } from './env';

const prismaClientSingleton = (): PrismaClient => {
  return new PrismaClient({
    log: NODE_ENV === 'development' ? ['query', 'info', 'warn', 'error'] : ['error'],
  });
};

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient = globalForPrisma.prisma ?? prismaClientSingleton();

globalForPrisma.prisma = prisma;

export default prisma;

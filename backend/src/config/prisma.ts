/**
 * Prisma Client Singleton Instance
 * Menghindari multiple connections pada development hot-reload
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

if (NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;

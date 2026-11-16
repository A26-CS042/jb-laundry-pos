/**
 * Prisma Client Singleton Instance
 * Menghindari multiple connections pada development hot-reload
 */

const { PrismaClient } = require('@prisma/client');
const { NODE_ENV } = require('./env');

const prismaClientSingleton = () => {
  return new PrismaClient({
    log: NODE_ENV === 'development' ? ['query', 'info', 'warn', 'error'] : ['error'],
  });
};

const globalForPrisma = globalThis;
const prisma = globalForPrisma.prisma ?? prismaClientSingleton();

if (NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

module.exports = prisma;

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSeed, SeedPrismaClient, shouldSeedDemoUsers } from '../prisma/seed';
import { settings, tariffs } from '../prisma/seed-data';

const createFakePrisma = () => {
  const calls = {
    users: [] as string[],
    services: [] as string[],
    settings: [] as string[],
  };

  const client: SeedPrismaClient = {
    user: {
      upsert: async (args) => {
        calls.users.push(args.where.email);
        return { name: args.create.name };
      },
    },
    service: {
      upsert: async (args) => {
        calls.services.push(`${args.where.dimension_code.dimension}:${args.where.dimension_code.code}`);
        return args.create;
      },
    },
    setting: {
      upsert: async (args) => {
        calls.settings.push(args.where.key);
        return args.create;
      },
    },
  };

  return { client, calls };
};

test('shouldSeedDemoUsers returns false in production and true elsewhere', () => {
  assert.equal(shouldSeedDemoUsers('production'), false);
  assert.equal(shouldSeedDemoUsers('PRODUCTION'), false);
  assert.equal(shouldSeedDemoUsers(' production '), false);
  assert.equal(shouldSeedDemoUsers('development'), true);
  assert.equal(shouldSeedDemoUsers('test'), true);
  assert.equal(shouldSeedDemoUsers(undefined), true);
  assert.equal(shouldSeedDemoUsers(''), true);
});

test('runSeed skips demo users in production while still seeding master tariffs and settings', async (t) => {
  t.mock.method(console, 'log', () => {});
  const warn = t.mock.method(console, 'warn', () => {});
  const { client, calls } = createFakePrisma();

  const result = await runSeed(client, { nodeEnv: 'production' });

  assert.equal(result.demoUsersSeeded, false);
  assert.equal(result.tariffsCount, tariffs.length);
  assert.equal(result.settingsCount, settings.length);
  assert.equal(calls.users.length, 0);
  assert.equal(calls.services.length, tariffs.length);
  assert.equal(calls.settings.length, settings.length);
  assert.equal(warn.mock.callCount(), 1);
});

test('runSeed seeds demo users and master data in development unless masterOnly is true', async (t) => {
  t.mock.method(console, 'log', () => {});

  const dev = createFakePrisma();
  const devResult = await runSeed(dev.client, { nodeEnv: 'development' });
  assert.equal(devResult.demoUsersSeeded, true);
  assert.deepEqual(dev.calls.users, ['pemilik.demo@example.com', 'kasir.demo@example.com']);
  assert.equal(dev.calls.services.length, tariffs.length);
  assert.equal(dev.calls.settings.length, settings.length);

  const masterOnly = createFakePrisma();
  const masterResult = await runSeed(masterOnly.client, { nodeEnv: 'development', masterOnly: true });
  assert.equal(masterResult.demoUsersSeeded, false);
  assert.equal(masterOnly.calls.users.length, 0);
  assert.equal(masterOnly.calls.services.length, tariffs.length);
  assert.equal(masterOnly.calls.settings.length, settings.length);
});

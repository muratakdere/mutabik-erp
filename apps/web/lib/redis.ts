import 'server-only';

import Redis from 'ioredis';

const globalForRedis = globalThis as typeof globalThis & {
  mutabikRedis?: Redis;
};

export const redis =
  globalForRedis.mutabikRedis ??
  new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForRedis.mutabikRedis = redis;
}

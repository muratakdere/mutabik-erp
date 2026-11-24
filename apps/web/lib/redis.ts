import 'server-only';

import Redis from 'ioredis';

const globalForRedis = globalThis as typeof globalThis & {
  mutabikRedis?: Redis;
};

const isNewClient = !globalForRedis.mutabikRedis;

export const redis =
  globalForRedis.mutabikRedis ??
  new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });

if (isNewClient) {
  redis.on('error', (error) => {
    console.error('Web Redis connection error:', error.message);
  });
}

if (process.env.NODE_ENV !== 'production') {
  globalForRedis.mutabikRedis = redis;
}

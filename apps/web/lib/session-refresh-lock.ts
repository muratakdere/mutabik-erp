import 'server-only';

import { randomUUID } from 'node:crypto';
import { redis } from '@/lib/redis';

const LOCK_KEY_PREFIX = 'mutabik:session-refresh-lock:';
const LOCK_TTL_MS = 10_000;

export async function acquireRefreshLock(sessionId: string): Promise<string | null> {
  const lockToken = randomUUID();
  const result = await redis.set(
    `${LOCK_KEY_PREFIX}${sessionId}`,
    lockToken,
    'PX',
    LOCK_TTL_MS,
    'NX',
  );

  return result === 'OK' ? lockToken : null;
}

export async function releaseRefreshLock(
  sessionId: string,
  lockToken: string,
): Promise<void> {
  await redis.eval(
    `if redis.call('get', KEYS[1]) == ARGV[1] then
      return redis.call('del', KEYS[1])
    else
      return 0
    end`,
    1,
    `${LOCK_KEY_PREFIX}${sessionId}`,
    lockToken,
  );
}

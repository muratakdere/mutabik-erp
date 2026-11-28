import 'server-only';

import { redis } from '@/lib/redis';
import {
  decryptSessionTokens,
  encryptSessionTokens,
  SessionTokens,
} from '@/lib/session-crypto';
import {
  createSessionId,
  getSessionTtlSeconds,
  SessionRecord,
  SESSION_ABSOLUTE_TIMEOUT_SECONDS,
  SESSION_IDLE_TIMEOUT_SECONDS,
} from '@/lib/session-policy';

const SESSION_KEY_PREFIX = 'mutabik:session:';
const USER_SESSIONS_KEY_PREFIX = 'mutabik:user-sessions:';
const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60 * 1000;

// Redis runs each script atomically, so a stale request cannot overwrite a
// newer token rotation or organization selection with an old full record.
const MUTATE_SESSION_SCRIPT = `
  local key = KEYS[1]
  local serialized = redis.call('GET', key)
  if not serialized then return nil end

  local record = cjson.decode(serialized)
  if ARGV[9] ~= '' and record.userId ~= ARGV[9] then return nil end

  local now = tonumber(ARGV[1])
  local idleSeconds = tonumber(ARGV[2])
  local absoluteRemaining = math.floor((record.absoluteExpiresAt - now) / 1000)
  if absoluteRemaining <= 0 or record.lastSeenAt + idleSeconds * 1000 <= now then
    redis.call('DEL', key)
    redis.call('SREM', ARGV[7] .. record.userId, ARGV[8])
    return nil
  end

  local ttl = math.min(idleSeconds, absoluteRemaining)
  local action = ARGV[4]
  if action == 'touch' then
    if record.lastSeenAt + tonumber(ARGV[3]) > now then
      if redis.call('EXPIRE', key, ttl) == 0 then return nil end
      return serialized
    end
    record.lastSeenAt = now
  elseif action == 'tokens' then
    record.encryptedTokens = ARGV[5]
    record.accessTokenExpiresAt = tonumber(ARGV[6])
  elseif action == 'organization' then
    record.activeOrganizationId = ARGV[5]
  else
    return redis.error_reply('Unknown session mutation')
  end

  local updated = cjson.encode(record)
  if not redis.call('SET', key, updated, 'EX', ttl, 'XX') then return nil end
  return updated
`;

const REMOVE_SESSION_SCRIPT = `
  local serialized = redis.call('GET', KEYS[1])
  if not serialized then return nil end

  local decoded, record = pcall(cjson.decode, serialized)
  redis.call('DEL', KEYS[1])
  if decoded and type(record) == 'table' and type(record.userId) == 'string' then
    redis.call('SREM', ARGV[1] .. record.userId, ARGV[2])
  end
  return serialized
`;

const DELETE_USER_SESSIONS_SCRIPT = `
  local ids = redis.call('SMEMBERS', KEYS[1])
  local removed = 0
  for _, id in ipairs(ids) do
    local key = ARGV[1] .. id
    local serialized = redis.call('GET', key)
    if serialized then
      local decoded, record = pcall(cjson.decode, serialized)
      if decoded and type(record) == 'table' and record.userId == ARGV[2] then
        removed = removed + redis.call('DEL', key)
      end
    end
  end
  redis.call('DEL', KEYS[1])
  return removed
`;

export type CreateSessionInput = SessionTokens & {
  userId: string;
  accessTokenExpiresAt: number;
  activeOrganizationId?: string | null;
};

export type ActiveSession = Omit<SessionRecord, 'encryptedTokens'> &
  SessionTokens;

function sessionKey(sessionId: string): string {
  return `${SESSION_KEY_PREFIX}${sessionId}`;
}

function userSessionsKey(userId: string): string {
  return `${USER_SESSIONS_KEY_PREFIX}${userId}`;
}

async function mutateSession(
  sessionId: string,
  action: 'touch' | 'tokens' | 'organization',
  value = '',
  accessTokenExpiresAt = 0,
  expectedUserId = '',
): Promise<SessionRecord | null> {
  const serialized = await redis.eval(
    MUTATE_SESSION_SCRIPT,
    1,
    sessionKey(sessionId),
    String(Date.now()),
    String(SESSION_IDLE_TIMEOUT_SECONDS),
    String(LAST_SEEN_WRITE_INTERVAL_MS),
    action,
    value,
    String(accessTokenExpiresAt),
    USER_SESSIONS_KEY_PREFIX,
    sessionId,
    expectedUserId,
  );

  if (serialized === null) return null;
  if (typeof serialized !== 'string') {
    throw new Error('Unexpected Redis session mutation response.');
  }
  return JSON.parse(serialized) as SessionRecord;
}

export async function createSession(input: CreateSessionInput) {
  const now = Date.now();
  const sessionId = createSessionId();
  const record: SessionRecord = {
    userId: input.userId,
    encryptedTokens: encryptSessionTokens({
      accessToken: input.accessToken,
      refreshToken: input.refreshToken,
    }),
    accessTokenExpiresAt: input.accessTokenExpiresAt,
    activeOrganizationId: input.activeOrganizationId ?? null,
    createdAt: now,
    lastSeenAt: now,
    absoluteExpiresAt: now + SESSION_ABSOLUTE_TIMEOUT_SECONDS * 1000,
  };
  const ttlSeconds = getSessionTtlSeconds(record, now);

  const results = await redis
    .multi()
    .set(sessionKey(sessionId), JSON.stringify(record), 'EX', ttlSeconds, 'NX')
    .sadd(userSessionsKey(input.userId), sessionId)
    .expire(userSessionsKey(input.userId), SESSION_ABSOLUTE_TIMEOUT_SECONDS)
    .exec();

  if (!results || results.some(([error]) => error)) {
    throw new Error('Could not create BFF session in Redis.');
  }

  return { sessionId };
}

export async function getSession(sessionId: string): Promise<ActiveSession | null> {
  const record = await mutateSession(sessionId, 'touch');
  if (!record) return null;

  const { encryptedTokens, ...session } = record;

  return {
    ...session,
    ...decryptSessionTokens(encryptedTokens),
  };
}

export async function deleteSession(sessionId: string, userId: string) {
  await redis
    .multi()
    .del(sessionKey(sessionId))
    .srem(userSessionsKey(userId), sessionId)
    .exec();
}

export async function deleteAllUserSessions(userId: string): Promise<number> {
  const removed = await redis.eval(
    DELETE_USER_SESSIONS_SCRIPT,
    1,
    userSessionsKey(userId),
    SESSION_KEY_PREFIX,
    userId,
  );
  if (typeof removed !== 'number') {
    throw new Error('Unexpected Redis session revocation response.');
  }
  return removed;
}

export async function removeSessionAndGetRefreshToken(
  sessionId: string,
): Promise<string | null> {
  const serialized = await redis.eval(
    REMOVE_SESSION_SCRIPT,
    1,
    sessionKey(sessionId),
    USER_SESSIONS_KEY_PREFIX,
    sessionId,
  );
  if (serialized === null) return null;
  if (typeof serialized !== 'string') {
    throw new Error('Unexpected Redis session removal response.');
  }

  try {
    const record = JSON.parse(serialized) as SessionRecord;
    return decryptSessionTokens(record.encryptedTokens).refreshToken;
  } catch {
    // The old session is already gone; an unreadable token cannot be revoked.
    return null;
  }
}

export async function updateSessionTokens(
  sessionId: string,
  session: ActiveSession,
  tokens: SessionTokens & { accessTokenExpiresAt: number },
): Promise<boolean> {
  const record = await mutateSession(
    sessionId,
    'tokens',
    encryptSessionTokens(tokens),
    tokens.accessTokenExpiresAt,
    session.userId,
  );
  return record !== null;
}

export async function updateActiveOrganization(
  sessionId: string,
  session: ActiveSession,
  organizationId: string,
): Promise<boolean> {
  const record = await mutateSession(
    sessionId,
    'organization',
    organizationId,
    0,
    session.userId,
  );
  return record !== null;
}

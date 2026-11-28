import { randomUUID } from 'node:crypto';
import { redis } from '@/lib/redis';
import {
  createSession,
  deleteAllUserSessions,
  deleteSession,
  getSession,
  updateActiveOrganization,
  updateSessionTokens,
} from './session-store';

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF session updates (Redis database 15)', () => {
  const created: Array<{ sessionId: string; userId: string }> = [];

  async function createTestSession() {
    const userId = randomUUID();
    const { sessionId } = await createSession({
      userId,
      accessToken: 'access-old',
      refreshToken: 'refresh-old',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    });
    created.push({ sessionId, userId });
    return { sessionId, session: (await getSession(sessionId))! };
  }

  beforeAll(async () => {
    await redis.ping();
  });

  afterEach(async () => {
    for (const { sessionId, userId } of created) {
      await deleteSession(sessionId, userId);
    }
    created.length = 0;
  });

  afterAll(() => redis.disconnect());

  it('keeps rotated tokens when an older organization selection finishes later', async () => {
    const { sessionId, session: staleSession } = await createTestSession();

    expect(await updateSessionTokens(sessionId, staleSession, {
      accessToken: 'access-new',
      refreshToken: 'refresh-new',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    })).toBe(true);
    expect(await updateActiveOrganization(sessionId, staleSession, 'org-new')).toBe(true);

    const current = await getSession(sessionId);
    expect(current?.accessToken).toBe('access-new');
    expect(current?.refreshToken).toBe('refresh-new');
    expect(current?.activeOrganizationId).toBe('org-new');
  });

  it('removes every session for one user while preserving another user session', async () => {
    const first = await createTestSession();
    const second = await createSession({
      userId: first.session.userId,
      accessToken: 'access-two',
      refreshToken: 'refresh-two',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    });
    created.push({ sessionId: second.sessionId, userId: first.session.userId });
    const other = await createTestSession();

    expect(await deleteAllUserSessions(first.session.userId)).toBe(2);
    expect(await getSession(first.sessionId)).toBeNull();
    expect(await getSession(second.sessionId)).toBeNull();
    expect(await getSession(other.sessionId)).not.toBeNull();
  });

  it('keeps the selected organization when an older refresh finishes later', async () => {
    const { sessionId, session: staleSession } = await createTestSession();

    expect(await updateActiveOrganization(sessionId, staleSession, 'org-new')).toBe(true);
    expect(await updateSessionTokens(sessionId, staleSession, {
      accessToken: 'access-new',
      refreshToken: 'refresh-new',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    })).toBe(true);

    const current = await getSession(sessionId);
    expect(current?.accessToken).toBe('access-new');
    expect(current?.refreshToken).toBe('refresh-new');
    expect(current?.activeOrganizationId).toBe('org-new');
  });

  it('does not recreate a session after logout from stale updates', async () => {
    const { sessionId, session: staleSession } = await createTestSession();
    await deleteSession(sessionId, staleSession.userId);

    expect(await updateActiveOrganization(sessionId, staleSession, 'org-new')).toBe(false);
    expect(await updateSessionTokens(sessionId, staleSession, {
      accessToken: 'access-new',
      refreshToken: 'refresh-new',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    })).toBe(false);
    expect(await getSession(sessionId)).toBeNull();
  });

  it('enforces absolute and idle expiry and removes expired session IDs from the user index', async () => {
    for (const expiredField of ['absoluteExpiresAt', 'lastSeenAt'] as const) {
      const { sessionId, session } = await createTestSession();
      const key = `mutabik:session:${sessionId}`;
      const serialized = await redis.get(key);
      const record = JSON.parse(serialized!) as Record<string, unknown>;
      record[expiredField] =
        expiredField === 'absoluteExpiresAt'
          ? Date.now() - 1_000
          : Date.now() - 30 * 60 * 1000 - 1_000;
      await redis.set(key, JSON.stringify(record), 'EX', 1_800);

      expect(await getSession(sessionId)).toBeNull();
      expect(await redis.exists(key)).toBe(0);
      expect(await redis.sismember(`mutabik:user-sessions:${session.userId}`, sessionId)).toBe(0);
    }
  });
});

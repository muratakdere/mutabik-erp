import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession, getSession } from '@/lib/session-store';
import { POST } from './route';

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF login session replacement (Redis database 15)', () => {
  const userId = randomUUID();

  function loginRequest(sessionId: string) {
    return new NextRequest('http://localhost:3001/api/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:3001',
        Cookie: `mutabik_session=${sessionId}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: 'test@example.invalid', password: 'test-password' }),
    });
  }

  async function oldSession() {
    return createSession({
      userId,
      accessToken: 'old-access-token',
      refreshToken: 'old-refresh-token',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    });
  }

  function mockSuccessfulUpstream() {
    const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 900 }))
      .toString('base64url');
    const newAccessToken = `header.${payload}.signature`;
    return jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/auth/login')) {
        return new Response(JSON.stringify({
          accessToken: newAccessToken,
          user: { id: userId, email: 'test@example.invalid', firstName: 'Test', lastName: 'User' },
          memberships: [],
        }), {
          status: 200,
          headers: { 'Set-Cookie': 'refresh_token=new-refresh-token; Path=/api/auth; HttpOnly' },
        });
      }
      return new Response(JSON.stringify({ message: 'Logged out.' }), { status: 200 });
    });
  }

  afterEach(async () => {
    jest.restoreAllMocks();
    const indexKey = `mutabik:user-sessions:${userId}`;
    for (const sessionId of await redis.smembers(indexKey)) {
      await deleteSession(sessionId, userId);
    }
  });

  afterAll(() => redis.disconnect());

  it('keeps the old session after a failed login', async () => {
    const { sessionId } = await oldSession();
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Invalid credentials.' }), { status: 401 }),
    );

    const response = await POST(loginRequest(sessionId));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ message: 'E-posta veya şifre hatalı.' });
    expect(await getSession(sessionId)).not.toBeNull();
  });

  it('explains email verification in Turkish', async () => {
    const { sessionId } = await oldSession();
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Verify your email before signing in.' }), { status: 403 }),
    );

    const response = await POST(loginRequest(sessionId));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: 'Giriş yapmadan önce e-posta adresini doğrulamalısın.' });
    expect(await getSession(sessionId)).not.toBeNull();
  });

  it('closes the previous session after a successful login and keeps the new one', async () => {
    const { sessionId: previousSessionId } = await oldSession();
    const fetchMock = mockSuccessfulUpstream();

    const response = await POST(loginRequest(previousSessionId));
    const newSessionId = response.cookies.get('mutabik_session')?.value;

    expect(response.status).toBe(200);
    expect(newSessionId).toBeTruthy();
    expect(newSessionId).not.toBe(previousSessionId);
    expect(await getSession(previousSessionId)).toBeNull();
    expect((await getSession(newSessionId!))?.refreshToken).toBe('new-refresh-token');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ headers: { Cookie: 'refresh_token=old-refresh-token', Origin: 'http://localhost:3001' } }),
    );
  });

  it('removes the new session if replacing the old one fails', async () => {
    const { sessionId: previousSessionId } = await oldSession();
    const fetchMock = mockSuccessfulUpstream();
    jest.spyOn(redis, 'eval').mockRejectedValueOnce(new Error('Redis removal failed'));

    const response = await POST(loginRequest(previousSessionId));

    expect(response.status).toBe(503);
    expect(response.cookies.get('mutabik_session')).toBeUndefined();
    expect(await getSession(previousSessionId)).not.toBeNull();
    expect(await redis.smembers(`mutabik:user-sessions:${userId}`)).toEqual([previousSessionId]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ headers: { Cookie: 'refresh_token=new-refresh-token', Origin: 'http://localhost:3001' } }),
    );
  });
});

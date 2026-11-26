import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { GET } from './route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF supplier list (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'supplier-test-token',
      refreshToken: 'supplier-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-supplier-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the organization from the server-side session', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([{ id: 'supplier-1', code: 'S-1', name: 'Tedarikçi A' }]), { status: 200 }),
    );
    const response = await GET(new NextRequest('http://localhost:3001/api/suppliers', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));

    expect(response.status).toBe(200);
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer supplier-test-token',
      'X-Organization-Id': 'org-supplier-test',
    });
  });

  it('rejects anonymous requests without calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest('http://localhost:3001/api/suppliers'));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

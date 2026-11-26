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

describeWithRedis('BFF product list (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-ali',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards only validated search, page, token and active organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [], meta: { page: 2, limit: 20, total: 0, totalPages: 0 } }), { status: 200 }),
    );
    const request = new NextRequest('http://localhost:3001/api/products?page=2&search=kalem', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    });

    const response = await GET(request);

    expect(response.status).toBe(200);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/products?page=2&limit=20&search=kalem');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer test-access-token',
      'X-Organization-Id': 'org-ali',
    });
  });

  it('rejects invalid page and unauthenticated requests before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await GET(new NextRequest('http://localhost:3001/api/products?page=-1', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));
    const anonymous = await GET(new NextRequest('http://localhost:3001/api/products'));

    expect(invalid.status).toBe(400);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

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

describeWithRedis('BFF sales order list (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'sales-orders-test-token',
      refreshToken: 'sales-orders-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-sales-orders-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards pagination and filters using the server-side session organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [], meta: { page: 2, limit: 10, total: 0, totalPages: 0 } }), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/sales-orders?page=2&limit=10&status=DRAFT&search=SO-100',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    const [url, options] = upstream.mock.calls[0];
    const forwardedUrl = new URL(String(url));
    expect(forwardedUrl.pathname).toBe('/api/sales-orders');
    expect(Object.fromEntries(forwardedUrl.searchParams)).toEqual({
      page: '2', limit: '10', status: 'DRAFT', search: 'SO-100',
    });
    expect(options?.headers).toEqual({
      Authorization: 'Bearer sales-orders-test-token',
      'X-Organization-Id': 'org-sales-orders-test',
    });
  });

  it('rejects invalid filters and anonymous requests before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await GET(new NextRequest(
      `http://localhost:3001/api/sales-orders?limit=101`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    expect(invalid.status).toBe(400);

    const anonymous = await GET(new NextRequest('http://localhost:3001/api/sales-orders'));
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

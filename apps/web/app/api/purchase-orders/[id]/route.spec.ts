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

describeWithRedis('BFF purchase order details (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'purchase-detail-test-token',
      refreshToken: 'purchase-detail-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-purchase-detail-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the order ID and organization from the server-side session', async () => {
    const detail = {
      id: 'order_1',
      status: 'PARTIALLY_RECEIVED',
      items: [{ id: 'item_1', quantity: '10', receivedQuantity: '6' }],
    };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(detail), { status: 200 }),
    );
    const response = await GET(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1', {
        headers: { Cookie: `mutabik_session=${sessionId}` },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(detail);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/purchase-orders/order_1');
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer purchase-detail-test-token',
      'X-Organization-Id': 'org-purchase-detail-test',
    });
  });

  it('returns not found for an order outside the active organization', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Purchase order not found.' }), { status: 404 }),
    );
    const response = await GET(
      new NextRequest('http://localhost:3001/api/purchase-orders/foreign_order', {
        headers: { Cookie: `mutabik_session=${sessionId}` },
      }),
      { params: Promise.resolve({ id: 'foreign_order' }) },
    );

    expect(response.status).toBe(404);
    expect((await response.json()).message).toBe('Purchase order not found.');
  });

  it('rejects anonymous requests before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1'),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

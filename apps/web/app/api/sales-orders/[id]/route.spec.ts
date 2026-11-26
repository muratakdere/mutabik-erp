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

describeWithRedis('BFF sales order detail (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'sales-order-detail-test-token',
      refreshToken: 'sales-order-detail-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-sales-order-detail-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the order id and server-side organization from the session', async () => {
    const order = {
      id: 'order_1',
      orderNumber: 'SO-001',
      status: 'DRAFT',
      customer: { id: 'customer_1', code: 'C-001', name: 'Demo Customer' },
      warehouse: { id: 'warehouse_1', code: 'WH-01', name: 'Main warehouse' },
      items: [],
      invoice: null,
    };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(order), { status: 200 }),
    );
    const response = await GET(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1', {
        headers: { Cookie: `mutabik_session=${sessionId}` },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(order);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/sales-orders/order_1');
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer sales-order-detail-test-token',
      'X-Organization-Id': 'org-sales-order-detail-test',
    });
  });

  it('rejects invalid order ids and anonymous requests before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await GET(
      new NextRequest('http://localhost:3001/api/sales-orders/%20', {
        headers: { Cookie: `mutabik_session=${sessionId}` },
      }),
      { params: Promise.resolve({ id: ' ' }) },
    );
    const anonymous = await GET(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1'),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(invalid.status).toBe(400);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves the API not-found result for an order outside the active organization', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Sales order not found.' }), { status: 404 }),
    );
    const response = await GET(
      new NextRequest('http://localhost:3001/api/sales-orders/foreign_order', {
        headers: { Cookie: `mutabik_session=${sessionId}` },
      }),
      { params: Promise.resolve({ id: 'foreign_order' }) },
    );

    expect(response.status).toBe(404);
    expect((await response.json()).message).toBe('Sales order not found.');
  });
});

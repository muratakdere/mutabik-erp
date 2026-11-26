import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { PATCH } from './route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF sales order shipment (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'sales-order-ship-test-token',
      refreshToken: 'sales-order-ship-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-sales-order-ship-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards shipment with the session access token and active organization', async () => {
    const shippedOrder = { id: 'order_1', status: 'SHIPPED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(shippedOrder), { status: 200 }),
    );
    const response = await PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/ship', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(shippedOrder);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/sales-orders/order_1/ship');
    expect(upstream.mock.calls[0][1]?.method).toBe('PATCH');
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer sales-order-ship-test-token',
      'X-Organization-Id': 'org-sales-order-ship-test',
    });
  });

  it('rejects foreign Origins and anonymous requests before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/ship', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'https://foreign.example',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const anonymous = await PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/ship', {
        method: 'PATCH',
        headers: { Origin: 'http://localhost:3001' },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(foreignOrigin.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves shipment stock and invalid-state errors from the API', async () => {
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Cannot ship more stock than reserved.' }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Only confirmed sales orders can be shipped.' }), { status: 400 }));
    const ship = () => PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/ship', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    const missingReservation = await ship();
    const wrongState = await ship();

    expect(missingReservation.status).toBe(409);
    expect((await missingReservation.json()).message).toContain('reserved');
    expect(wrongState.status).toBe(400);
    expect((await wrongState.json()).message).toContain('Only confirmed sales orders');
  });
});

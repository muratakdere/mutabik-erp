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

describeWithRedis('BFF sales order confirmation (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'sales-order-confirm-test-token',
      refreshToken: 'sales-order-confirm-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-sales-order-confirm-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards confirmation with the session access token and active organization', async () => {
    const confirmedOrder = { id: 'order_1', status: 'CONFIRMED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(confirmedOrder), { status: 200 }),
    );
    const response = await PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/confirm', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(confirmedOrder);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/sales-orders/order_1/confirm');
    expect(upstream.mock.calls[0][1]?.method).toBe('PATCH');
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer sales-order-confirm-test-token',
      'X-Organization-Id': 'org-sales-order-confirm-test',
    });
  });

  it('rejects foreign Origins and anonymous requests before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/confirm', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'https://foreign.example',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const anonymous = await PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/confirm', {
        method: 'PATCH',
        headers: { Origin: 'http://localhost:3001' },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(foreignOrigin.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves insufficient-stock and invalid-state responses from the API', async () => {
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Insufficient available stock to reserve.' }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Only draft sales orders can be confirmed.' }), { status: 400 }));
    const confirm = () => PATCH(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/confirm', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    const insufficientStock = await confirm();
    const wrongState = await confirm();

    expect(insufficientStock.status).toBe(409);
    expect((await insufficientStock.json()).message).toContain('Insufficient available stock');
    expect(wrongState.status).toBe(400);
    expect((await wrongState.json()).message).toContain('Only draft sales orders');
  });
});

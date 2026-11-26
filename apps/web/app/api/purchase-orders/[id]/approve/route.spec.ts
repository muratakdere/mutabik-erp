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

describeWithRedis('BFF purchase order approval (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'purchase-approval-test-token',
      refreshToken: 'purchase-approval-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-purchase-approval-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards approval with the authenticated user token and active organization', async () => {
    const approvedOrder = { id: 'order_1', status: 'APPROVED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(approvedOrder), { status: 200 }),
    );
    const response = await PATCH(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/approve', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(approvedOrder);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/purchase-orders/order_1/approve');
    expect(upstream.mock.calls[0][1]?.method).toBe('PATCH');
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer purchase-approval-test-token',
      'X-Organization-Id': 'org-purchase-approval-test',
    });
  });

  it('rejects a foreign Origin and anonymous request before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await PATCH(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/approve', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'https://foreign.example',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const anonymous = await PATCH(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/approve', {
        method: 'PATCH',
        headers: { Origin: 'http://localhost:3001' },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(foreignOrigin.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves the API response when the order is no longer in draft state', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Only draft purchase orders can be approved.' }), { status: 400 }),
    );
    const response = await PATCH(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/approve', {
        method: 'PATCH',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(400);
    expect((await response.json()).message).toBe('Only draft purchase orders can be approved.');
  });
});

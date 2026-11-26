import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { POST } from './route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF purchase order goods receipt (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'goods-receipt-test-token',
      refreshToken: 'goods-receipt-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-goods-receipt-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards partial receipt quantities with the session organization', async () => {
    const receipt = { id: 'receipt_1', receiptNumber: 'GR-001', status: 'COMPLETED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(receipt), { status: 201 }),
    );
    const response = await POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/receipts', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [{ purchaseOrderItemId: 'order_item_1', quantity: 6 }],
          notes: '  First delivery  ',
        }),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(201);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/api/purchase-orders/order_1/receipts');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer goods-receipt-test-token',
      'X-Organization-Id': 'org-goods-receipt-test',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      items: [{ purchaseOrderItemId: 'order_item_1', quantity: 6 }],
      notes: 'First delivery',
    });
  });

  it('rejects foreign origins, duplicate receipt lines, and invalid quantities', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const request = (payload: unknown, origin = 'http://localhost:3001') => POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/receipts', {
        method: 'POST',
        headers: { Cookie: `mutabik_session=${sessionId}`, Origin: origin },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const foreign = await request(
      { items: [{ purchaseOrderItemId: 'item_1', quantity: 1 }] },
      'https://foreign.example',
    );
    const duplicate = await request({
      items: [
        { purchaseOrderItemId: 'item_1', quantity: 1 },
        { purchaseOrderItemId: 'item_1', quantity: 2 },
      ],
    });
    const invalidQuantity = await request({
      items: [{ purchaseOrderItemId: 'item_1', quantity: 0 }],
    });

    expect(foreign.status).toBe(403);
    expect(duplicate.status).toBe(400);
    expect(invalidQuantity.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves the API response when a receipt exceeds the remaining quantity', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Receipt quantity exceeds the remaining quantity for SKU-001.' }), { status: 409 }),
    );
    const response = await POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/receipts', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
        body: JSON.stringify({ items: [{ purchaseOrderItemId: 'item_1', quantity: 3 }] }),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain('remaining quantity');
  });
});

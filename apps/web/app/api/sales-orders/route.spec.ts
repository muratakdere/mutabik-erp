import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { GET, POST } from './route';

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

  it('creates a draft using server session organization and forwards only accepted fields', async () => {
    const created = { id: 'sales_order_1', orderNumber: 'SO-001', status: 'DRAFT', grandTotal: '120' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(created), { status: 201 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/sales-orders', {
      method: 'POST',
      headers: {
        Cookie: `mutabik_session=${sessionId}`,
        Origin: 'http://localhost:3001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customerId: ' customer_1 ',
        warehouseId: 'warehouse_1',
        items: [{ productId: 'product_1', quantity: 2.5 }],
        notes: '  Web order  ',
      }),
    }));

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(created);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/api/sales-orders');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer sales-orders-test-token',
      'X-Organization-Id': 'org-sales-orders-test',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      customerId: 'customer_1',
      warehouseId: 'warehouse_1',
      items: [{ productId: 'product_1', quantity: 2.5 }],
      notes: 'Web order',
    });
  });

  it('rejects foreign origins, duplicate products, invalid quantities, and client prices', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const send = (origin: string, body: unknown) => POST(new NextRequest('http://localhost:3001/api/sales-orders', {
      method: 'POST',
      headers: {
        Cookie: `mutabik_session=${sessionId}`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }));
    const payload = { customerId: 'customer_1', warehouseId: 'warehouse_1', items: [{ productId: 'product_1', quantity: 1 }] };
    const foreignOrigin = await send('https://foreign.example', payload);
    const duplicateProducts = await send('http://localhost:3001', {
      ...payload,
      items: [payload.items[0], payload.items[0]],
    });
    const invalidQuantity = await send('http://localhost:3001', {
      ...payload,
      items: [{ productId: 'product_1', quantity: 1.0001 }],
    });
    const clientPrice = await send('http://localhost:3001', { ...payload, unitPrice: 1 });

    expect(foreignOrigin.status).toBe(403);
    expect(duplicateProducts.status).toBe(400);
    expect(invalidQuantity.status).toBe(400);
    expect(clientPrice.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves the API permission error for users who cannot create sales orders', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Insufficient permissions.' }), { status: 403 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/sales-orders', {
      method: 'POST',
      headers: {
        Cookie: `mutabik_session=${sessionId}`,
        Origin: 'http://localhost:3001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ customerId: 'customer_1', warehouseId: 'warehouse_1', items: [{ productId: 'product_1', quantity: 1 }] }),
    }));

    expect(response.status).toBe(403);
    expect((await response.json()).message).toBe('Insufficient permissions.');
  });
});

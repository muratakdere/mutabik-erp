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

describeWithRedis('BFF purchase order list (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'purchase-orders-test-token',
      refreshToken: 'purchase-orders-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-purchase-orders-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards pagination and purchase-specific filters with the session organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [], meta: { page: 2, limit: 10, total: 0, totalPages: 0 } }), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/purchase-orders?page=2&limit=10&status=PARTIALLY_RECEIVED&search=PO-100',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    const [url, options] = upstream.mock.calls[0];
    const forwardedUrl = new URL(String(url));
    expect(forwardedUrl.pathname).toBe('/api/purchase-orders');
    expect(Object.fromEntries(forwardedUrl.searchParams)).toEqual({
      page: '2', limit: '10', status: 'PARTIALLY_RECEIVED', search: 'PO-100',
    });
    expect(options?.headers).toEqual({
      Authorization: 'Bearer purchase-orders-test-token',
      'X-Organization-Id': 'org-purchase-orders-test',
    });
  });

  it('rejects an invalid purchase status and anonymous requests before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await GET(new NextRequest(
      `http://localhost:3001/api/purchase-orders?status=SHIPPED`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    expect(invalid.status).toBe(400);

    const anonymous = await GET(new NextRequest('http://localhost:3001/api/purchase-orders'));
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('creates a purchase draft with validated data and the session organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'purchase-order-1', orderNumber: 'PO-001', status: 'DRAFT' }), { status: 201 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/purchase-orders', {
      method: 'POST',
      headers: {
        Cookie: `mutabik_session=${sessionId}`,
        Origin: 'http://localhost:3001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        supplierId: ' supplier_1 ',
        warehouseId: 'warehouse_1',
        items: [{ productId: 'product_1', quantity: 5, unitCost: 12.5, taxRate: 20 }],
        notes: '  Acil teslimat  ',
      }),
    }));

    expect(response.status).toBe(201);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/purchase-orders');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer purchase-orders-test-token',
      'X-Organization-Id': 'org-purchase-orders-test',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      supplierId: 'supplier_1',
      warehouseId: 'warehouse_1',
      items: [{ productId: 'product_1', quantity: 5, unitCost: 12.5, taxRate: 20 }],
      notes: 'Acil teslimat',
    });
  });

  it('rejects foreign origins, duplicate products, and invalid quantities before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const payload = {
      supplierId: 'supplier_1',
      warehouseId: 'warehouse_1',
      items: [
        { productId: 'product_1', quantity: 1, unitCost: 2 },
        { productId: 'product_1', quantity: 2, unitCost: 2 },
      ],
    };
    const foreign = await POST(new NextRequest('http://localhost:3001/api/purchase-orders', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'https://foreign.example' },
      body: JSON.stringify(payload),
    }));
    const duplicate = await POST(new NextRequest('http://localhost:3001/api/purchase-orders', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify(payload),
    }));
    const invalidQuantity = await POST(new NextRequest('http://localhost:3001/api/purchase-orders', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({
        ...payload,
        items: [{ productId: 'product_1', quantity: 0, unitCost: 2 }],
      }),
    }));

    expect(foreign.status).toBe(403);
    expect(duplicate.status).toBe(400);
    expect(invalidQuantity.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});

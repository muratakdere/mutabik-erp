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
    const request = new NextRequest('http://localhost:3001/api/products?page=2&limit=75&search=kalem&isActive=true', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    });

    const response = await GET(request);

    expect(response.status).toBe(200);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/products?page=2&limit=75&search=kalem&isActive=true');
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

  it('forwards product creation with the active organization and normalized SKU', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'product-1', sku: 'KLM-001' }), { status: 201 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/products', {
      method: 'POST',
      headers: {
        Cookie: `mutabik_session=${sessionId}`,
        Origin: 'http://localhost:3001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sku: ' klm-001 ', name: 'Kalem', unit: 'adet',
        purchasePrice: 1.1, salePrice: 2.5, reorderPoint: 10,
      }),
    }));

    expect(response.status).toBe(201);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/products');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer test-access-token',
      'X-Organization-Id': 'org-ali',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      sku: 'KLM-001', name: 'Kalem', unit: 'adet',
      purchasePrice: 1.1, salePrice: 2.5, reorderPoint: 10,
    });
  });

  it('rejects a foreign Origin and invalid product before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const payload = JSON.stringify({ sku: '', name: 'Kalem', unit: 'adet', purchasePrice: 1, salePrice: 2 });
    const foreign = await POST(new NextRequest('http://localhost:3001/api/products', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'https://foreign.example' },
      body: payload,
    }));
    const invalid = await POST(new NextRequest('http://localhost:3001/api/products', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: payload,
    }));

    expect(foreign.status).toBe(403);
    expect(invalid.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('passes through the duplicate SKU conflict without removing the session', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'SKU already exists in this organization.' }), { status: 409 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/products', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ sku: 'KLM-001', name: 'Kalem', unit: 'adet', purchasePrice: 1, salePrice: 2 }),
    }));

    expect(response.status).toBe(409);
    expect((await response.json()).message).toBe('SKU already exists in this organization.');
    expect(response.cookies.get('mutabik_session')).toBeUndefined();
  });
});

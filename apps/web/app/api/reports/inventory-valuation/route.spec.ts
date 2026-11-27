import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { GET } from './route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

jest.mock('@/lib/authenticated-session', () => ({
  getAuthenticatedSession: jest.fn(),
}));

jest.mock('@/lib/session-store', () => ({
  deleteSession: jest.fn(),
}));

describe('BFF inventory-valuation report', () => {
  const sessionId = randomUUID();
  const userId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId,
      accessToken: 'inventory-valuation-token',
      refreshToken: 'inventory-valuation-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-inventory-valuation',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards pagination and warehouse filter with server-side organization context', async () => {
    const report = {
      data: [{ productId: 'product_1', sku: 'PEN-01', productName: 'Kalem', warehouseId: 'warehouse_1', warehouseCode: 'IST-01', warehouseName: 'İstanbul', onHand: '50', reserved: '10', available: '40', unitCost: '5', onHandValue: '250', availableValue: '200' }],
      meta: { page: 2, limit: 20, total: 21, totalPages: 2, totalOnHandValue: '250', totalAvailableValue: '200' },
    };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(report), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/reports/inventory-valuation?page=2&limit=20&warehouseId=warehouse_1',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(report);
    const url = new URL(String(upstream.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/reports/inventory-valuation');
    expect(url.searchParams.get('warehouseId')).toBe('warehouse_1');
    expect(url.searchParams.get('page')).toBe('2');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      headers: {
        Authorization: 'Bearer inventory-valuation-token',
        'X-Organization-Id': 'org-inventory-valuation',
      },
      cache: 'no-store',
    });
  });

  it('rejects duplicate, unsupported and invalid pagination parameters before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const call = (query: string) => GET(new NextRequest(
      `http://localhost:3001/api/reports/inventory-valuation?${query}`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    const duplicate = await call('page=1&page=2');
    const unsupported = await call('page=1&sortBy=cost');
    const invalidPage = await call('page=0');
    const invalidLimit = await call('limit=101');

    expect(duplicate.status).toBe(400);
    expect(unsupported.status).toBe(400);
    expect(invalidPage.status).toBe(400);
    expect(invalidLimit.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('requires authentication before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest('http://localhost:3001/api/reports/inventory-valuation'));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

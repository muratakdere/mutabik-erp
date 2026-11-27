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

describe('BFF sales-by-customer report', () => {
  const sessionId = randomUUID();
  const userId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId,
      accessToken: 'sales-by-customer-token',
      refreshToken: 'sales-by-customer-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-sales-by-customer',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards date, sort and limit with server-side session organization context', async () => {
    const report = {
      data: [{ customerId: 'customer_1', code: 'C-01', name: 'ABC Ltd.', salesCount: 2, soldQuantity: '12', revenue: '240' }],
      meta: { limit: 5, sortBy: 'revenue', from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T23:59:59.999Z' },
    };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(report), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/reports/sales-by-customer?from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-31T23%3A59%3A59.999Z&sortBy=revenue&limit=5',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(report);
    const url = new URL(String(upstream.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/reports/sales-by-customer');
    expect(url.searchParams.get('sortBy')).toBe('revenue');
    expect(url.searchParams.get('limit')).toBe('5');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      headers: {
        Authorization: 'Bearer sales-by-customer-token',
        'X-Organization-Id': 'org-sales-by-customer',
      },
      cache: 'no-store',
    });
  });

  it('rejects duplicate, unsupported and invalid parameters before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const call = (query: string) => GET(new NextRequest(
      `http://localhost:3001/api/reports/sales-by-customer?${query}`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    const duplicate = await call('from=2026-01-01&from=2026-01-02&to=2026-01-31');
    const unsupported = await call('from=2026-01-01&to=2026-01-31&sortBy=profit');
    const invalidLimit = await call('from=2026-01-01&to=2026-01-31&limit=101');
    const unknown = await call('from=2026-01-01&to=2026-01-31&organizationId=other');

    expect(duplicate.status).toBe(400);
    expect(unsupported.status).toBe(400);
    expect(invalidLimit.status).toBe(400);
    expect(unknown.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('requires authentication before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/reports/sales-by-customer?from=2026-01-01&to=2026-01-31',
    ));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

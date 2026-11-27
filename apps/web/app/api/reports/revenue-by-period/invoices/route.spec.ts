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

describe('BFF revenue-period invoice details', () => {
  const sessionId = randomUUID();
  const userId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId,
      accessToken: 'report-details-token',
      refreshToken: 'report-details-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-report-details',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards selected period, date range, pagination and server-side session context', async () => {
    const details = {
      data: [{ invoiceId: 'invoice_1', invoiceNumber: 'INV-001', grandTotal: '1500' }],
      meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
    };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(details), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/reports/revenue-by-period/invoices?from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-31T23%3A59%3A59.999Z&period=2026-01-01T00%3A00%3A00.000Z&groupBy=month&page=2&limit=20',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(details);
    const upstreamUrl = new URL(String(upstream.mock.calls[0][0]));
    expect(upstreamUrl.pathname).toBe('/api/reports/revenue-by-period/invoices');
    expect(upstreamUrl.searchParams.get('period')).toBe('2026-01-01T00:00:00.000Z');
    expect(upstreamUrl.searchParams.get('page')).toBe('2');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      headers: {
        Authorization: 'Bearer report-details-token',
        'X-Organization-Id': 'org-report-details',
      },
      cache: 'no-store',
    });
  });

  it('rejects duplicate, unsupported and invalid pagination parameters before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const call = (query: string) => GET(new NextRequest(
      `http://localhost:3001/api/reports/revenue-by-period/invoices?${query}`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    const duplicate = await call('from=2026-01-01&to=2026-01-31&period=2026-01-01&period=2026-01-02');
    const unsupported = await call('from=2026-01-01&to=2026-01-31&period=2026-01-01&organizationId=other');
    const invalidPage = await call('from=2026-01-01&to=2026-01-31&period=2026-01-01&page=0');
    const tooLargeLimit = await call('from=2026-01-01&to=2026-01-31&period=2026-01-01&limit=101');

    expect(duplicate.status).toBe(400);
    expect(unsupported.status).toBe(400);
    expect(invalidPage.status).toBe(400);
    expect(tooLargeLimit.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('requires an authenticated session before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/reports/revenue-by-period/invoices?from=2026-01-01&to=2026-01-31&period=2026-01-01',
    ));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});

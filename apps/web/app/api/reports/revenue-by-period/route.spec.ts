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

describe('BFF revenue-by-period report', () => {
  const sessionId = randomUUID();
  const userId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId,
      accessToken: 'reports-test-token',
      refreshToken: 'reports-test-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-reports-test',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the allowed date and grouping parameters with server-side session context', async () => {
    const report = {
      data: [{ period: '2026-01-01T00:00:00.000Z', revenue: '1500', invoiceCount: 2 }],
      summary: { totalRevenue: '1500', invoiceCount: 2 },
      meta: { from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T23:59:59.999Z', groupBy: 'day' },
    };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(report), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/reports/revenue-by-period?from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-31T23%3A59%3A59.999Z&groupBy=day',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(report);
    const upstreamUrl = new URL(String(upstream.mock.calls[0][0]));
    expect(upstreamUrl.pathname).toBe('/api/reports/revenue-by-period');
    expect(upstreamUrl.searchParams.get('from')).toBe('2026-01-01T00:00:00.000Z');
    expect(upstreamUrl.searchParams.get('to')).toBe('2026-01-31T23:59:59.999Z');
    expect(upstreamUrl.searchParams.get('groupBy')).toBe('day');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      headers: {
        Authorization: 'Bearer reports-test-token',
        'X-Organization-Id': 'org-reports-test',
      },
      cache: 'no-store',
    });
  });

  it('rejects unknown, duplicate, and unsupported query parameters before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const call = (query: string) => GET(new NextRequest(
      `http://localhost:3001/api/reports/revenue-by-period?${query}`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    const unknown = await call('from=2026-01-01&to=2026-01-31&organizationId=org_other');
    const duplicate = await call('from=2026-01-01&from=2026-01-02&to=2026-01-31');
    const unsupported = await call('from=2026-01-01&to=2026-01-31&groupBy=year');

    expect(unknown.status).toBe(400);
    expect(duplicate.status).toBe(400);
    expect(unsupported.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('requires authentication and forwards API permission and date-range errors', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Forbidden resource' }), { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'The report start date must be before or equal to the end date.' }), { status: 400 }));
    const request = (query: string) => GET(new NextRequest(
      `http://localhost:3001/api/reports/revenue-by-period?${query}`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));
    const anonymous = await GET(new NextRequest(
      'http://localhost:3001/api/reports/revenue-by-period?from=2026-01-01&to=2026-01-31',
    ));
    const forbidden = await request('from=2026-01-01&to=2026-01-31');
    const reversedRange = await request('from=2026-02-01&to=2026-01-01');

    expect(anonymous.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json()).message).toBe('Forbidden resource');
    expect(reversedRange.status).toBe(400);
    expect((await reversedRange.json()).message).toContain('start date');
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('returns an explicit error when the session has no active organization', async () => {
    jest.mocked(getAuthenticatedSession).mockResolvedValueOnce({
      userId,
      accessToken: 'reports-test-token',
      refreshToken: 'reports-test-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: null,
    });
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest(
      `http://localhost:3001/api/reports/revenue-by-period?from=2026-01-01&to=2026-01-31`,
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(409);
    expect(upstream).not.toHaveBeenCalled();
  });
});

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

jest.mock('@/lib/session-store', () => ({ deleteSession: jest.fn() }));

describe('BFF inventory movements', () => {
  const sessionId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId: randomUUID(),
      accessToken: 'movement-token',
      refreshToken: 'movement-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-movements',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards a validated larger page size for complete CSV exports', async () => {
    const payload = { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(payload), { status: 200 }),
    );
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/inventory/movements?page=1&limit=100&type=ADJUSTMENT',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(200);
    const url = new URL(String(upstream.mock.calls[0][0]));
    expect(url.searchParams.get('limit')).toBe('100');
    expect(url.searchParams.get('type')).toBe('ADJUSTMENT');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      headers: {
        Authorization: 'Bearer movement-token',
        'X-Organization-Id': 'org-movements',
      },
      cache: 'no-store',
    });
  });

  it('rejects page sizes above the API limit before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest(
      'http://localhost:3001/api/inventory/movements?limit=101',
      { headers: { Cookie: `mutabik_session=${sessionId}` } },
    ));

    expect(response.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});

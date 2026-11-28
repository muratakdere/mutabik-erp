import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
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

describe('BFF organization members list', () => {
  const sessionId = 'test-session-id';
  const session = {
    userId: 'test-user-id',
    accessToken: 'members-test-token',
    refreshToken: 'members-test-refresh',
    accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    activeOrganizationId: 'org-members-test',
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    absoluteExpiresAt: Date.now() + 12 * 60 * 60 * 1000,
  };

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue(session);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('forwards the server-side session token and selected organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([{ membershipId: 'membership-1', email: 'member@example.com' }]), { status: 200 }),
    );
    const response = await GET(new NextRequest('http://localhost:3001/api/organizations/members', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(upstream).toHaveBeenCalledWith(
      expect.stringMatching(/\/organizations\/members$/),
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer members-test-token',
          'X-Organization-Id': 'org-members-test',
        },
        cache: 'no-store',
      }),
    );
  });

  it('rejects anonymous requests without calling NestJS', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest('http://localhost:3001/api/organizations/members'));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves the API permission denial for a user without users.manage', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Forbidden resource.' }), { status: 403 }),
    );
    const response = await GET(new NextRequest('http://localhost:3001/api/organizations/members', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));

    expect(response.status).toBe(403);
    expect((await response.json()).message).toBe('Forbidden resource.');
  });

  it('clears the browser cookie when NestJS rejects the access token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Unauthorized.' }), { status: 401 }),
    );
    jest.mocked(deleteSession).mockRejectedValueOnce(new Error('Redis is unavailable'));
    const response = await GET(new NextRequest('http://localhost:3001/api/organizations/members', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));

    expect(response.status).toBe(401);
    expect(response.cookies.get('mutabik_session')?.value).toBe('');
  });
});

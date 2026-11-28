import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { GET, POST } from './route';

jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), connection: async () => undefined }));
jest.mock('@/lib/authenticated-session', () => ({ getAuthenticatedSession: jest.fn() }));
jest.mock('@/lib/session-store', () => ({ deleteSession: jest.fn() }));

const input = { email: 'ada@example.test', role: 'ACCOUNTANT' };
const session = {
  userId: 'user_1', accessToken: 'access-secret', refreshToken: 'refresh-secret',
  activeOrganizationId: 'org_1', accessTokenExpiresAt: Date.now() + 900_000,
  createdAt: Date.now(), lastSeenAt: Date.now(), absoluteExpiresAt: Date.now() + 3_600_000,
};
function request(body: unknown, origin = 'http://localhost:3001', cookie = 'mutabik_session=session_1') {
  return new NextRequest('http://localhost:3001/api/organizations/invitations', {
    method: 'POST', headers: { Origin: origin, Cookie: cookie }, body: JSON.stringify(body),
  });
}

describe('BFF organization invitation creation', () => {
  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue(session as never);
    jest.mocked(deleteSession).mockResolvedValue(undefined);
  });
  afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

  it('rejects foreign Origin and anonymous requests', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request(input, 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request(input, 'http://localhost:3001', ''))).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards the selected organization and session token', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Davet e-postası gönderildi.' }), { status: 201 }),
    );
    const response = await POST(request(input));
    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/organizations\/invitations$/),
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer access-secret', 'X-Organization-Id': 'org_1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input), cache: 'no-store',
      }));
  });

  it('preserves a permission rejection from NestJS', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }),
    );
    const response = await POST(request(input));
    expect(response.status).toBe(403);
  });

  it('lists only the selected organization invitations with the requested page', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ data: [], meta: { page: 2, total: 0, totalPages: 0 } }), { status: 200 }),
    );
    const response = await GET(new NextRequest('http://localhost:3001/api/organizations/invitations?page=2', {
      headers: { Cookie: 'mutabik_session=session_1' },
    }));
    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/organizations\/invitations\?page=2&limit=20$/),
      expect.objectContaining({
        headers: { Authorization: 'Bearer access-secret', 'X-Organization-Id': 'org_1' },
        cache: 'no-store',
      }));
  });

  it('rejects invalid invitation list pages before calling NestJS', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest('http://localhost:3001/api/organizations/invitations?page=0', {
      headers: { Cookie: 'mutabik_session=session_1' },
    }));
    expect(response.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
});

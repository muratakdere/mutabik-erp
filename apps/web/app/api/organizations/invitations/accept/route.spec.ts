import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { POST } from './route';

jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), connection: async () => undefined }));
jest.mock('@/lib/authenticated-session', () => ({ getAuthenticatedSession: jest.fn() }));
jest.mock('@/lib/session-store', () => ({ deleteSession: jest.fn() }));

const token = 'A'.repeat(43);
const session = {
  userId: 'user_1', accessToken: 'access-secret', refreshToken: 'refresh-secret',
  activeOrganizationId: null, accessTokenExpiresAt: Date.now() + 900_000,
  createdAt: Date.now(), lastSeenAt: Date.now(), absoluteExpiresAt: Date.now() + 3_600_000,
};
function request(origin = 'http://localhost:3001', cookie = 'mutabik_session=session_1') {
  return new NextRequest('http://localhost:3001/api/organizations/invitations/accept', {
    method: 'POST', headers: { Origin: origin, Cookie: cookie }, body: JSON.stringify({ token }),
  });
}

describe('BFF existing account invitation acceptance', () => {
  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue(session as never);
    jest.mocked(deleteSession).mockResolvedValue(undefined);
  });
  afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

  it('blocks foreign Origin and missing session', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request('https://attacker.example'))).status).toBe(403);
    expect((await POST(request('http://localhost:3001', ''))).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('uses the server-side access token without requiring an active organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ organizationId: 'org_1' }), { status: 200 }),
    );
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/invitations\/accept$/),
      expect.objectContaining({
        headers: { Authorization: 'Bearer access-secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }), cache: 'no-store',
      }));
  });

  it('clears the browser cookie if NestJS rejects the token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }),
    );
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(deleteSession).toHaveBeenCalledWith('session_1', 'user_1');
    expect(response.cookies.get('mutabik_session')?.value).toBe('');
  });
});

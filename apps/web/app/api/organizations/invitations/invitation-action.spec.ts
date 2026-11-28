import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { forwardInvitationAction } from './invitation-action';

jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), connection: async () => undefined }));
jest.mock('@/lib/authenticated-session', () => ({ getAuthenticatedSession: jest.fn() }));
jest.mock('@/lib/session-store', () => ({ deleteSession: jest.fn() }));

const session = {
  userId: 'user_1', accessToken: 'access-secret', refreshToken: 'refresh-secret',
  activeOrganizationId: 'org_1', accessTokenExpiresAt: Date.now() + 900_000,
  createdAt: Date.now(), lastSeenAt: Date.now(), absoluteExpiresAt: Date.now() + 3_600_000,
};
function request(origin = 'http://localhost:3001', cookie = 'mutabik_session=session_1') {
  return new NextRequest('http://localhost:3001/api/organizations/invitations/invite_1', {
    method: 'POST', headers: { Origin: origin, Cookie: cookie },
  });
}

describe('BFF invitation management', () => {
  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue(session as never);
    jest.mocked(deleteSession).mockResolvedValue(undefined);
  });
  afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

  it('blocks foreign Origin, missing session, and invalid IDs', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await forwardInvitationAction(request('https://attacker.example'), 'invite_1', 'revoke')).status).toBe(403);
    expect((await forwardInvitationAction(request('http://localhost:3001', ''), 'invite_1', 'revoke')).status).toBe(401);
    expect((await forwardInvitationAction(request(), '../other', 'revoke')).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('resends with selected organization and server-side token', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Davet e-postası yeniden gönderildi.' }), { status: 201 }),
    );
    const response = await forwardInvitationAction(request(), 'invite_1', 'resend');
    expect(response.status).toBe(201);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/organizations\/invitations\/invite_1\/resend$/),
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer access-secret', 'X-Organization-Id': 'org_1' },
        cache: 'no-store',
      }));
  });

  it('revokes the scoped invitation and preserves API errors', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }),
    );
    const response = await forwardInvitationAction(request(), 'invite_1', 'revoke');
    expect(response.status).toBe(403);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/organizations\/invitations\/invite_1$/),
      expect.objectContaining({ method: 'DELETE' }));
  });
});

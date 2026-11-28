import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteAllUserSessions, deleteSession } from '@/lib/session-store';
import { POST } from './route';

jest.mock('@/lib/authenticated-session', () => ({ getAuthenticatedSession: jest.fn() }));
jest.mock('@/lib/session-store', () => ({ deleteAllUserSessions: jest.fn(), deleteSession: jest.fn() }));

function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/change-password', {
    method: 'POST',
    headers: { Origin: origin, Cookie: 'mutabik_session=session_1', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('BFF password change', () => {
  const input = { currentPassword: 'old-password', newPassword: 'new-password' };
  const session = { userId: 'user_1', accessToken: 'access-token' };

  beforeEach(() => jest.mocked(getAuthenticatedSession).mockResolvedValue(session as never));
  afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

  it('blocks foreign origins and invalid input before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request(input, 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request({ ...input, newPassword: 'short' }))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards the access token and clears the user sessions after success', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Done' }), { status: 201 }));
    jest.mocked(deleteAllUserSessions).mockResolvedValueOnce(2);

    const response = await POST(request(input));

    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/change-password$/), expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer access-token' }), body: JSON.stringify(input) }));
    expect(deleteAllUserSessions).toHaveBeenCalledWith('user_1');
    expect(response.cookies.get('mutabik_session')?.value).toBe('');
  });

  it('keeps the session when the current password is wrong', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Current password is incorrect.' }), { status: 400 }));

    const response = await POST(request(input));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: 'Mevcut şifre yanlış.' });
    expect(deleteAllUserSessions).not.toHaveBeenCalled();
    expect(deleteSession).not.toHaveBeenCalled();
  });
});

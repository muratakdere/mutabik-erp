import { NextRequest } from 'next/server';
import { deleteAllUserSessions } from '@/lib/session-store';
import { POST } from './route';

jest.mock('@/lib/session-store', () => ({ deleteAllUserSessions: jest.fn() }));

function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/password-reset/complete', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('BFF password reset completion', () => {
  const completion = { token: 'A'.repeat(43), password: 'strong-password' };

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('rejects foreign origins and invalid tokens before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request(completion, 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request({ ...completion, token: 'invalid' }))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('clears all user sessions and hides the user id from the browser', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Done', userId: 'user_1' }), { status: 200 }));
    jest.mocked(deleteAllUserSessions).mockResolvedValueOnce(2);

    const response = await POST(request(completion));

    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/password-reset\/complete$/), expect.objectContaining({ method: 'POST', body: JSON.stringify(completion) }));
    expect(deleteAllUserSessions).toHaveBeenCalledWith('user_1');
    expect(JSON.stringify(await response.json())).not.toContain('user_1');
    expect(response.cookies.get('mutabik_session')?.value).toBe('');
  });

  it('does not revoke sessions for a rejected or expired link', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Invalid link' }), { status: 400 }));
    const response = await POST(request(completion));
    expect(response.status).toBe(400);
    expect(deleteAllUserSessions).not.toHaveBeenCalled();
  });
});

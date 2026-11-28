import { NextRequest } from 'next/server';
import { POST } from './route';

function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/verification/resend', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('BFF resend verification email', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects invalid addresses and untrusted Origins before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalidEmail = await POST(request({ email: 'not-an-email' }));
    const foreignOrigin = await POST(request({ email: 'a@example.test' }, 'https://attacker.example'));

    expect(invalidEmail.status).toBe(400);
    expect(foreignOrigin.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('normalizes email and forwards the API generic response', async () => {
    const body = { message: 'Hesap doğrulama için uygunsa yeni bir e-posta gönderilecektir.' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status: 200 }),
    );
    const response = await POST(request({ email: '  ADA@EXAMPLE.TEST ' }));

    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/verification\/resend$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ email: 'ada@example.test' }) }),
    );
    expect(await response.json()).toEqual(body);
  });
});

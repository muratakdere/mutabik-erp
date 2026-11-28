import { NextRequest } from 'next/server';
import { POST } from './route';

function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/verify-email', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('BFF email verification', () => {
  afterEach(() => jest.restoreAllMocks());

  const validCompletion = {
    token: 'A'.repeat(43),
    password: 'strong-password',
    firstName: 'Ada',
    lastName: 'Lovelace',
    organizationName: 'Analytical Engines Ltd.',
  };

  it('rejects untrusted Origins and malformed completion data before calling NestJS', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await POST(request(validCompletion, 'https://attacker.example'));
    const malformedToken = await POST(request({ token: 'too-short' }));

    expect(foreignOrigin.status).toBe(403);
    expect(malformedToken.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards a valid account completion and preserves the API result', async () => {
    const body = { message: 'E-posta doğrulandı. Şimdi giriş yapabilirsin.' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status: 200 }),
    );
    const response = await POST(request(validCompletion));

    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/verify-email$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify(validCompletion), cache: 'no-store' }),
    );
    expect(await response.json()).toEqual(body);
  });
});

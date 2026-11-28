import { NextRequest } from 'next/server';
import { POST } from './route';

function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/registration-details', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('BFF registration details', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects untrusted Origins and invalid tokens before calling NestJS', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await POST(request({ token: 'A'.repeat(43) }, 'https://attacker.example'));
    const malformedToken = await POST(request({ token: 'invalid' }));
    expect(foreignOrigin.status).toBe(403);
    expect(malformedToken.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards a valid token without caching and returns the pending signup details', async () => {
    const token = 'A'.repeat(43);
    const result = { email: 'owner@example.test', firstName: 'Ada', lastName: 'Lovelace', organizationName: 'Analytical Engines' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(result)));
    const response = await POST(request({ token }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(upstream).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/registration-details$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ token }), cache: 'no-store' }),
    );
    expect(await response.json()).toEqual(result);
  });
});

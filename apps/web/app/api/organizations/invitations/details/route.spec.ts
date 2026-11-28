import { NextRequest } from 'next/server';
import { POST } from './route';

const token = 'A'.repeat(43);
function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/organizations/invitations/details', {
    method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body),
  });
}

describe('BFF invitation details', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects foreign Origin and malformed tokens before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request({ token }, 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request({ token: 'bad' }))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('returns invitation details without caching them', async () => {
    const details = { email: 'ada@example.test', organizationName: 'Acme', role: 'ACCOUNTANT' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(details), { status: 200 }),
    );
    const response = await POST(request({ token }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual(details);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/invitations\/details$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ token }), cache: 'no-store' }));
  });
});

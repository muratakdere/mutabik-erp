import { NextRequest } from 'next/server';
import { POST } from './route';

const input = { token: 'A'.repeat(43), firstName: 'Ada', lastName: 'Yılmaz', password: 'password123' };
function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/organizations/invitations/accept-new', {
    method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body),
  });
}

describe('BFF new account invitation acceptance', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects untrusted Origin and bad input', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request(input, 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request({ ...input, token: 'bad' }))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards only validated account details', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ organizationId: 'org_1' }), { status: 200 }),
    );
    const response = await POST(request(input));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ organizationId: 'org_1' });
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/invitations\/accept-new$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify(input), cache: 'no-store' }));
  });
});

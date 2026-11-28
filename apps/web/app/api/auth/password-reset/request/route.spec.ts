import { NextRequest } from 'next/server';
import { POST } from './route';

function request(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/password-reset/request', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('BFF password reset request', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects foreign origins and invalid email before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    expect((await POST(request({ email: 'user@example.com' }, 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request({ email: 'invalid' }))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('normalizes the email and passes through the generic response', async () => {
    const generic = { message: 'Bağlantı gönderilecektir.' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(generic), { status: 201 }));
    const response = await POST(request({ email: '  USER@Example.com  ' }));

    expect(response.status).toBe(201);
    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/password-reset\/request$/), expect.objectContaining({ body: JSON.stringify({ email: 'user@example.com' }) }));
    expect(await response.json()).toEqual(generic);
  });
});

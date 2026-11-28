import { NextRequest } from 'next/server';
import { POST } from './route';

function registrationRequest(body: unknown, origin = 'http://localhost:3001') {
  return new NextRequest('http://localhost:3001/api/auth/register', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const validRegistration = {
  email: '  OWNER@Example.com ',
  firstName: '  Ada ',
  lastName: ' Lovelace  ',
  organizationName: '  Analytical Engines Ltd. ',
};

describe('BFF registration', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects untrusted Origins before calling NestJS', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await POST(registrationRequest(validRegistration, 'https://attacker.example'));

    expect(response.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('rejects missing and unexpected fields before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const missingField = await POST(registrationRequest({ ...validRegistration, organizationName: undefined }));
    const unexpectedField = await POST(registrationRequest({ ...validRegistration, role: 'OWNER' }));

    expect(missingField.status).toBe(400);
    expect(unexpectedField.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('normalizes public identity fields and forwards only the registration DTO', async () => {
    const responseBody = { verificationEmailSent: true };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(responseBody), { status: 201 }),
    );
    const response = await POST(registrationRequest(validRegistration));

    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(upstream).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/register$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'owner@example.com',
          firstName: 'Ada',
          lastName: 'Lovelace',
          organizationName: 'Analytical Engines Ltd.',
        }),
        cache: 'no-store',
      }),
    );
    expect(await response.json()).toEqual(responseBody);
  });

  it('preserves duplicate email conflicts', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'An account with this email already exists.' }), { status: 409 }),
    );
    const response = await POST(registrationRequest(validRegistration));

    expect(response.status).toBe(409);
    expect((await response.json()).message).toBe('Bu e-posta adresiyle kayıtlı bir hesap zaten var.');
  });

  it('returns 503 when the registration service cannot be reached', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Connection refused'));
    const response = await POST(registrationRequest(validRegistration));

    expect(response.status).toBe(503);
  });
});

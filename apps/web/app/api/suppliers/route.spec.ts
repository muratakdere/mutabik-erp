import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { GET, POST } from './route';
import { PATCH } from './[id]/route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF supplier list (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'supplier-test-token',
      refreshToken: 'supplier-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-supplier-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the organization from the server-side session', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([{ id: 'supplier-1', code: 'S-1', name: 'Tedarikçi A' }]), { status: 200 }),
    );
    const response = await GET(new NextRequest('http://localhost:3001/api/suppliers', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));

    expect(response.status).toBe(200);
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer supplier-test-token',
      'X-Organization-Id': 'org-supplier-test',
    });
  });

  it('rejects anonymous requests without calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest('http://localhost:3001/api/suppliers'));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('normalizes and forwards supplier creation with active organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'supplier-2', code: 'SUP-002' }), { status: 201 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/suppliers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: ' sup-002 ', name: 'Tedarikçi B', phone: '5551234567' }),
    }));

    expect(response.status).toBe(201);
    expect(upstream.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer supplier-test-token',
      'X-Organization-Id': 'org-supplier-test',
    });
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toEqual({
      code: 'SUP-002', name: 'Tedarikçi B', phone: '5551234567',
    });
  });

  it('rejects invalid input and untrusted Origins before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await POST(new NextRequest('http://localhost:3001/api/suppliers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: 'SUP-003', name: '', email: 'invalid' }),
    }));
    const foreignOrigin = await POST(new NextRequest('http://localhost:3001/api/suppliers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'https://foreign.example' },
      body: JSON.stringify({ code: 'SUP-003', name: 'Supplier' }),
    }));

    expect(invalid.status).toBe(400);
    expect(foreignOrigin.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('returns duplicate supplier code conflicts from the API', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(
      JSON.stringify({ message: 'Supplier code already exists in this organization.' }),
      { status: 409 },
    ));
    const response = await POST(new NextRequest('http://localhost:3001/api/suppliers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: 'SUP-001', name: 'Duplicate supplier' }),
    }));
    expect(response.status).toBe(409);
  });

  it.each([403, 404])('preserves API rejection status %i on update', async (status) => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Update rejected.' }), { status }),
    );
    const response = await PATCH(new NextRequest('http://localhost:3001/api/suppliers/supplier-other', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ name: 'Updated supplier' }),
    }), { params: Promise.resolve({ id: 'supplier-other' }) });

    expect(response.status).toBe(status);
    expect((await response.json()).message).toBe('Update rejected.');
  });
});

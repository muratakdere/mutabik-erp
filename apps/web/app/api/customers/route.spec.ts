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

describeWithRedis('BFF customer list (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'customer-test-token',
      refreshToken: 'customer-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-customer-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the organization from the server-side session', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([{ id: 'customer-1', code: 'C-1', name: 'Müşteri A' }]), { status: 200 }),
    );
    const response = await GET(new NextRequest('http://localhost:3001/api/customers', {
      headers: { Cookie: `mutabik_session=${sessionId}` },
    }));

    expect(response.status).toBe(200);
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer customer-test-token',
      'X-Organization-Id': 'org-customer-test',
    });
  });

  it('rejects anonymous requests without calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const response = await GET(new NextRequest('http://localhost:3001/api/customers'));

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('validates and forwards create data with the active organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'customer-2', code: 'C-002' }), { status: 201 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/customers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: ' c-002 ', name: 'Müşteri B', email: 'b@example.com' }),
    }));

    expect(response.status).toBe(201);
    expect(upstream.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer customer-test-token',
      'X-Organization-Id': 'org-customer-test',
    });
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toEqual({
      code: 'C-002', name: 'Müşteri B', email: 'b@example.com',
    });
  });

  it('rejects invalid fields and duplicate customer code before/after forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await POST(new NextRequest('http://localhost:3001/api/customers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: 'C-003', name: 'Bad Email', email: 'not-an-email' }),
    }));
    expect(invalid.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();

    upstream.mockResolvedValueOnce(new Response(
      JSON.stringify({ message: 'Customer code already exists in this organization.' }),
      { status: 409 },
    ));
    const duplicate = await POST(new NextRequest('http://localhost:3001/api/customers', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: 'C-001', name: 'Duplicate' }),
    }));
    expect(duplicate.status).toBe(409);
  });

  it.each([403, 404])('preserves API rejection status %i on update', async (status) => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Update rejected.' }), { status }),
    );
    const response = await PATCH(new NextRequest('http://localhost:3001/api/customers/customer-foreign', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ name: 'Updated name' }),
    }), { params: Promise.resolve({ id: 'customer-foreign' }) });

    expect(response.status).toBe(status);
    expect((await response.json()).message).toBe('Update rejected.');
  });
});

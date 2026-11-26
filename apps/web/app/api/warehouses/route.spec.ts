import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { POST } from './route';
import { PATCH } from './[id]/route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF warehouse mutations (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-warehouse-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('normalizes and forwards a valid create request with session organization', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'wh-1', code: 'IST-01' }), { status: 201 }),
    );
    const response = await POST(new NextRequest('http://localhost:3001/api/warehouses', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: ' ist-01 ', name: 'İstanbul', description: 'Ana depo' }),
    }));

    expect(response.status).toBe(201);
    expect(upstream.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer test-access-token',
      'X-Organization-Id': 'org-warehouse-test',
    });
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toEqual({
      code: 'IST-01', name: 'İstanbul', description: 'Ana depo',
    });
  });

  it('rejects invalid depot fields and foreign Origins before calling the API', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await POST(new NextRequest('http://localhost:3001/api/warehouses', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ code: ' ', name: 'Depo' }),
    }));
    const foreignOrigin = await POST(new NextRequest('http://localhost:3001/api/warehouses', {
      method: 'POST',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'https://attacker.example' },
      body: JSON.stringify({ code: 'DEP-1', name: 'Depo' }),
    }));

    expect(invalid.status).toBe(400);
    expect(foreignOrigin.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'missing warehouse.create/update permission'],
    [404, 'warehouse ID belongs to a different organization'],
  ])('passes API %i response through (%s)', async (status) => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Request rejected.' }), { status }),
    );
    const response = await PATCH(new NextRequest('http://localhost:3001/api/warehouses/foreign-wh', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ name: 'Updated name' }),
    }), { params: Promise.resolve({ id: 'foreign-wh' }) });

    expect(response.status).toBe(status);
    expect((await response.json()).message).toBe('Request rejected.');
    expect(response.cookies.get('mutabik_session')).toBeUndefined();
  });
});

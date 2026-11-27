import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { POST } from './route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

jest.mock('@/lib/authenticated-session', () => ({
  getAuthenticatedSession: jest.fn(),
}));

describe('BFF customer return', () => {
  const sessionId = randomUUID();
  const userId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId,
      accessToken: 'customer-return-test-token',
      refreshToken: 'customer-return-test-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-customer-return-test',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards a return with the session identity and company context', async () => {
    const returned = { id: 'return_1', returnNumber: 'RET-001', status: 'COMPLETED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(returned), { status: 201 }),
    );
    const payload = { items: [{ productId: 'product_1', quantity: 2 }], reason: 'Damaged' };
    const response = await POST(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/returns', {
        method: 'POST',
        headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(returned);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/sales-orders/order_1/returns');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer customer-return-test-token',
        'X-Organization-Id': 'org-customer-return-test',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  });

  it('rejects invalid quantities, foreign Origins, and anonymous requests before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const makeRequest = (headers: Record<string, string>, body = '{"items":[{"productId":"p1","quantity":1}]}') =>
      POST(new NextRequest('http://localhost:3001/api/sales-orders/order_1/returns', {
        method: 'POST', headers, body,
      }), { params: Promise.resolve({ id: 'order_1' }) });
    const invalid = await makeRequest({ Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' }, '{"items":[{"productId":"p1","quantity":0}]}');
    const foreignOrigin = await makeRequest({ Cookie: `mutabik_session=${sessionId}`, Origin: 'https://foreign.example' });
    const anonymous = await makeRequest({ Origin: 'http://localhost:3001' });

    expect(invalid.status).toBe(400);
    expect(foreignOrigin.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves API conflicts when the requested total exceeds the remaining shipped quantity', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Return quantity cannot exceed the shipped quantity.' }), { status: 409 }),
    );
    const response = await POST(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/returns', {
        method: 'POST',
        headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
        body: JSON.stringify({ items: [{ productId: 'product_1', quantity: 99 }] }),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain('cannot exceed');
  });
});

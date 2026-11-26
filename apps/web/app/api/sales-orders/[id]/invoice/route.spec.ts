import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { redis } from '@/lib/redis';
import { createSession, deleteSession } from '@/lib/session-store';
import { POST } from './route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));

const describeWithRedis = process.env.REDIS_TEST_URL ? describe : describe.skip;

describeWithRedis('BFF sales invoice creation (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'sales-invoice-test-token',
      refreshToken: 'sales-invoice-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-sales-invoice-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards invoice creation with the session access token and active organization', async () => {
    const invoice = { id: 'invoice_1', invoiceNumber: 'INV-001', status: 'ISSUED', grandTotal: '24' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(invoice), { status: 201 }),
    );
    const response = await POST(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/invoice', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(invoice);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/sales-orders/order_1/invoice');
    expect(upstream.mock.calls[0][1]?.method).toBe('POST');
    expect(upstream.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer sales-invoice-test-token',
      'X-Organization-Id': 'org-sales-invoice-test',
    });
  });

  it('rejects foreign Origins and anonymous requests before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await POST(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/invoice', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'https://foreign.example',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const anonymous = await POST(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/invoice', {
        method: 'POST',
        headers: { Origin: 'http://localhost:3001' },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(foreignOrigin.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves API errors for non-shipped orders and duplicate invoices', async () => {
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Only shipped sales orders can be invoiced.' }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'An invoice already exists for this sales order.' }), { status: 409 }));
    const createInvoice = () => POST(
      new NextRequest('http://localhost:3001/api/sales-orders/order_1/invoice', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
        },
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    const notShipped = await createInvoice();
    const duplicate = await createInvoice();

    expect(notShipped.status).toBe(400);
    expect((await notShipped.json()).message).toContain('Only shipped sales orders');
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).message).toContain('already exists');
  });
});

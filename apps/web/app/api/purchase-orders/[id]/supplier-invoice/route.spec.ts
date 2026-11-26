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

describeWithRedis('BFF supplier invoice creation (Redis database 15)', () => {
  const userId = randomUUID();
  let sessionId: string;

  beforeAll(async () => {
    ({ sessionId } = await createSession({
      userId,
      accessToken: 'supplier-invoice-test-token',
      refreshToken: 'supplier-invoice-test-refresh',
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-supplier-invoice-test',
    }));
  });

  afterAll(async () => {
    if (sessionId) await deleteSession(sessionId, userId);
    redis.disconnect();
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards the supplier document number with the session organization', async () => {
    const invoice = { id: 'invoice_1', invoiceNumber: 'SINV-123', status: 'ISSUED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(invoice), { status: 201 }),
    );
    const response = await POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/supplier-invoice', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: 'http://localhost:3001',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ supplierInvoiceNumber: '  SUP-2026-44  ' }),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(invoice);
    const [url, options] = upstream.mock.calls[0];
    expect(String(url)).toContain('/api/purchase-orders/order_1/supplier-invoice');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer supplier-invoice-test-token',
      'X-Organization-Id': 'org-supplier-invoice-test',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(options?.body))).toEqual({ supplierInvoiceNumber: 'SUP-2026-44' });
  });

  it('rejects foreign Origin and malformed supplier invoice numbers before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invoke = (origin: string, payload: unknown) => POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/supplier-invoice', {
        method: 'POST',
        headers: {
          Cookie: `mutabik_session=${sessionId}`,
          Origin: origin,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const foreignOrigin = await invoke('https://foreign.example', {});
    const tooLong = await invoke('http://localhost:3001', { supplierInvoiceNumber: 'x'.repeat(81) });
    const unknownField = await invoke('http://localhost:3001', { grandTotal: 1 });

    expect(foreignOrigin.status).toBe(403);
    expect(tooLong.status).toBe(400);
    expect(unknownField.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves the API response when the order is not fully received or already has an invoice', async () => {
    const apiResponses = [
      { message: 'Only fully received purchase orders can be invoiced.' },
      { message: 'An invoice already exists for this purchase order.' },
    ];
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(apiResponses[0]), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(apiResponses[1]), { status: 409 }));

    const invoke = () => POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/supplier-invoice', {
        method: 'POST',
        headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
        body: '{}',
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const incompleteOrder = await invoke();
    const duplicateInvoice = await invoke();

    expect(incompleteOrder.status).toBe(400);
    expect((await incompleteOrder.json()).message).toBe(apiResponses[0].message);
    expect(duplicateInvoice.status).toBe(409);
    expect((await duplicateInvoice.json()).message).toBe(apiResponses[1].message);
  });
});

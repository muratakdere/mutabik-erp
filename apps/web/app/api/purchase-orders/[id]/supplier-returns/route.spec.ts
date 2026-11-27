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

describe('BFF supplier return', () => {
  const sessionId = randomUUID();

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue({
      userId: randomUUID(),
      accessToken: 'supplier-return-test-token',
      refreshToken: 'supplier-return-test-refresh',
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      absoluteExpiresAt: Date.now() + 86_400_000,
      accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
      activeOrganizationId: 'org-supplier-return-test',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('forwards supplier return items with the session company context', async () => {
    const supplierReturn = { id: 'supplier_return_1', returnNumber: 'SRET-001', status: 'COMPLETED' };
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(supplierReturn), { status: 201 }),
    );
    const payload = { items: [{ purchaseOrderItemId: 'purchase_item_1', quantity: 2 }], reason: 'Damaged' };
    const response = await POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/supplier-returns', {
        method: 'POST',
        headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(supplierReturn);
    expect(String(upstream.mock.calls[0][0])).toContain('/api/purchase-orders/order_1/supplier-returns');
    expect(upstream.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer supplier-return-test-token',
        'X-Organization-Id': 'org-supplier-return-test',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  });

  it('rejects invalid, duplicate, cross-origin, and anonymous requests without forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const request = (headers: Record<string, string>, body: unknown) => POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/supplier-returns', {
        method: 'POST', headers, body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );
    const validHeaders = { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' };
    const invalidQuantity = await request(validHeaders, { items: [{ purchaseOrderItemId: 'item_1', quantity: 1.0001 }] });
    const duplicateItems = await request(validHeaders, { items: [
      { purchaseOrderItemId: 'item_1', quantity: 1 },
      { purchaseOrderItemId: 'item_1', quantity: 1 },
    ] });
    const foreignOrigin = await request({ ...validHeaders, Origin: 'https://foreign.example' }, { items: [{ purchaseOrderItemId: 'item_1', quantity: 1 }] });
    const anonymous = await request({ Origin: 'http://localhost:3001' }, { items: [{ purchaseOrderItemId: 'item_1', quantity: 1 }] });

    expect(invalidQuantity.status).toBe(400);
    expect(duplicateItems.status).toBe(400);
    expect(foreignOrigin.status).toBe(403);
    expect(anonymous.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('preserves API conflicts when returns exceed the received quantity', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Return quantity exceeds the received quantity.' }), { status: 409 }),
    );
    const response = await POST(
      new NextRequest('http://localhost:3001/api/purchase-orders/order_1/supplier-returns', {
        method: 'POST',
        headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
        body: JSON.stringify({ items: [{ purchaseOrderItemId: 'item_1', quantity: 20 }] }),
      }),
      { params: Promise.resolve({ id: 'order_1' }) },
    );

    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain('exceeds the received quantity');
  });
});

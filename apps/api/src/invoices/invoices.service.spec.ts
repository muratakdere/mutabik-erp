import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { InvoicesService } from './invoices.service';

const shippedOrder = {
  id: 'order_1',
  organizationId: 'org_1',
  status: 'SHIPPED',
  subtotal: new Prisma.Decimal('20'),
  taxTotal: new Prisma.Decimal('4'),
  grandTotal: new Prisma.Decimal('24'),
  invoice: null,
  items: [
    {
      id: 'item_1',
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unit: 'PCS',
      quantity: new Prisma.Decimal('2'),
      unitPrice: new Prisma.Decimal('10'),
      taxRate: new Prisma.Decimal('20'),
      lineSubtotal: new Prisma.Decimal('20'),
      lineTax: new Prisma.Decimal('4'),
      lineTotal: new Prisma.Decimal('24'),
    },
  ],
};

const invoice = {
  id: 'invoice_1',
  organizationId: 'org_1',
  salesOrderId: 'order_1',
  invoiceNumber: 'INV-TEST',
  status: 'ISSUED',
  subtotal: new Prisma.Decimal('20'),
  taxTotal: new Prisma.Decimal('4'),
  grandTotal: new Prisma.Decimal('24'),
  issuedAt: new Date('2026-11-18T00:00:00.000Z'),
  items: [
    {
      id: 'invoice_item_1',
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unit: 'PCS',
      quantity: new Prisma.Decimal('2'),
      unitPrice: new Prisma.Decimal('10'),
      taxRate: new Prisma.Decimal('20'),
      lineSubtotal: new Prisma.Decimal('20'),
      lineTax: new Prisma.Decimal('4'),
      lineTotal: new Prisma.Decimal('24'),
    },
  ],
};

describe('InvoicesService', () => {
  it('creates an invoice snapshot from a shipped order', async () => {
    const tx = {
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(shippedOrder),
        update: jest.fn().mockResolvedValue(undefined),
      },
      invoice: {
        create: jest.fn().mockResolvedValue(invoice),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new InvoicesService(prisma);

    const result = await service.createFromSalesOrder('org_1', 'order_1');
    const createCall = tx.invoice.create.mock.calls[0][0];

    expect(createCall.data.salesOrderId).toBe('order_1');
    expect(createCall.data.subtotal).toEqual(new Prisma.Decimal('20'));
    expect(createCall.data.items.create[0]).toMatchObject({
      productId: 'product_1',
      productSku: 'SKU-001',
      quantity: new Prisma.Decimal('2'),
      unitPrice: new Prisma.Decimal('10'),
    });
    expect(tx.salesOrder.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'INVOICED' },
    });
    expect(result.status).toBe('ISSUED');
  });

  it('rejects invoice creation before shipment', async () => {
    const tx = {
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue({
          ...shippedOrder,
          status: 'CONFIRMED',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new InvoicesService(prisma);

    await expect(
      service.createFromSalesOrder('org_1', 'order_1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a second invoice for the same order', async () => {
    const tx = {
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue({
          ...shippedOrder,
          invoice: invoice,
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new InvoicesService(prisma);

    await expect(
      service.createFromSalesOrder('org_1', 'order_1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateSupplierInvoiceDto } from './dto/create-supplier-invoice.dto';
import { SupplierInvoicesService } from './supplier-invoices.service';

const dto: CreateSupplierInvoiceDto = {
  supplierInvoiceNumber: 'ABC-2026-001',
};

const receivedOrder = {
  id: 'purchase_order_1',
  organizationId: 'org_1',
  supplierId: 'supplier_1',
  status: 'RECEIVED',
  subtotal: new Prisma.Decimal('90'),
  taxTotal: new Prisma.Decimal('18'),
  grandTotal: new Prisma.Decimal('108'),
  supplierInvoice: null,
  items: [
    {
      id: 'purchase_item_1',
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unit: 'PCS',
      quantity: new Prisma.Decimal('10'),
      unitCost: new Prisma.Decimal('9'),
      taxRate: new Prisma.Decimal('20'),
      lineSubtotal: new Prisma.Decimal('90'),
      lineTax: new Prisma.Decimal('18'),
      lineTotal: new Prisma.Decimal('108'),
    },
  ],
};

const supplierInvoice = {
  id: 'supplier_invoice_1',
  organizationId: 'org_1',
  purchaseOrderId: 'purchase_order_1',
  supplierId: 'supplier_1',
  invoiceNumber: 'SINV-TEST',
  supplierInvoiceNumber: 'ABC-2026-001',
  status: 'ISSUED',
  subtotal: new Prisma.Decimal('90'),
  taxTotal: new Prisma.Decimal('18'),
  grandTotal: new Prisma.Decimal('108'),
  issuedAt: new Date('2026-11-20T00:00:00.000Z'),
  items: [
    {
      id: 'supplier_invoice_item_1',
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unit: 'PCS',
      quantity: new Prisma.Decimal('10'),
      unitCost: new Prisma.Decimal('9'),
      taxRate: new Prisma.Decimal('20'),
      lineSubtotal: new Prisma.Decimal('90'),
      lineTax: new Prisma.Decimal('18'),
      lineTotal: new Prisma.Decimal('108'),
    },
  ],
};

describe('SupplierInvoicesService', () => {
  it('creates an invoice snapshot from a fully received purchase order', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: receivedOrder.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue(receivedOrder),
      },
      supplierInvoice: {
        create: jest.fn().mockResolvedValue(supplierInvoice),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new SupplierInvoicesService(prisma);

    const result = await service.createFromPurchaseOrder(
      'org_1',
      'purchase_order_1',
      dto,
    );
    const createCall = tx.supplierInvoice.create.mock.calls[0][0];

    expect(createCall.data.purchaseOrderId).toBe('purchase_order_1');
    expect(createCall.data.supplierInvoiceNumber).toBe('ABC-2026-001');
    expect(createCall.data.items.create[0]).toMatchObject({
      productId: 'product_1',
      quantity: new Prisma.Decimal('10'),
      unitCost: new Prisma.Decimal('9'),
    });
    expect(result.status).toBe('ISSUED');
    expect(result.grandTotal).toBe('108');
  });

  it('rejects invoice creation before full receiving', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: receivedOrder.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          ...receivedOrder,
          status: 'PARTIALLY_RECEIVED',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new SupplierInvoicesService(prisma);

    await expect(
      service.createFromPurchaseOrder('org_1', 'purchase_order_1', dto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a second invoice for the same purchase order', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: receivedOrder.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          ...receivedOrder,
          supplierInvoice,
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new SupplierInvoicesService(prisma);

    await expect(
      service.createFromPurchaseOrder('org_1', 'purchase_order_1', dto),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

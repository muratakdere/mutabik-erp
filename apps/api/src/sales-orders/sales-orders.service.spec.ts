import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { SalesOrdersService } from './sales-orders.service';

const dto: CreateSalesOrderDto = {
  customerId: 'customer_1',
  warehouseId: 'warehouse_1',
  items: [{ productId: 'product_1', quantity: 2 }],
};

const product = {
  id: 'product_1',
  organizationId: 'org_1',
  sku: 'SKU-001',
  name: 'Demo Product',
  unit: 'PCS',
  salePrice: new Prisma.Decimal('10.00'),
  taxRate: new Prisma.Decimal('20.00'),
  isActive: true,
};

const order = {
  id: 'order_1',
  organizationId: 'org_1',
  customerId: 'customer_1',
  warehouseId: 'warehouse_1',
  orderNumber: 'SO-TEST',
  status: 'DRAFT',
  subtotal: new Prisma.Decimal('20.00'),
  taxTotal: new Prisma.Decimal('4.00'),
  grandTotal: new Prisma.Decimal('24.00'),
  notes: null,
  items: [{
    id: 'item_1',
    productId: 'product_1',
    productSku: 'SKU-001',
    productName: 'Demo Product',
    unit: 'PCS',
    quantity: new Prisma.Decimal('2'),
    unitPrice: new Prisma.Decimal('10.00'),
    taxRate: new Prisma.Decimal('20.00'),
    lineSubtotal: new Prisma.Decimal('20.00'),
    lineTax: new Prisma.Decimal('4.00'),
    lineTotal: new Prisma.Decimal('24.00'),
  }],
};

describe('SalesOrdersService', () => {
  it('rejects duplicate products in the same draft order', async () => {
    const prisma = {} as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.createDraftOrder('org_1', {
      ...dto,
      items: [
        { productId: 'product_1', quantity: 1 },
        { productId: 'product_1', quantity: 2 },
      ],
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects customers outside the organization or inactive customers', async () => {
    const tx = {
      customer: { findFirst: jest.fn().mockResolvedValue(null) },
      warehouse: { findFirst: jest.fn() },
      product: { findMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.createDraftOrder('org_1', dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'customer_1', organizationId: 'org_1', status: 'ACTIVE' },
    });
  });

  it('snapshots the current product price and calculates totals', async () => {
    const tx = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'customer_1' }) },
      warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }) },
      product: { findMany: jest.fn().mockResolvedValue([product]) },
      salesOrder: { create: jest.fn().mockResolvedValue(order) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.createDraftOrder('org_1', dto);
    const createCall = tx.salesOrder.create.mock.calls[0][0];

    expect(createCall.data.items.create[0]).toMatchObject({
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unitPrice: new Prisma.Decimal('10.00'),
      quantity: new Prisma.Decimal('2'),
    });
    expect(createCall.data.subtotal).toEqual(new Prisma.Decimal('20.00'));
    expect(createCall.data.taxTotal).toEqual(new Prisma.Decimal('4.00'));
    expect(createCall.data.grandTotal).toEqual(new Prisma.Decimal('24.00'));
    expect(result.status).toBe('DRAFT');
  });
});

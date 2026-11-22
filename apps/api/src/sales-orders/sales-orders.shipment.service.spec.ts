import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from '../inventory/inventory.service';
import { SalesOrdersService } from './sales-orders.service';

const confirmedOrder = {
  id: 'order_1',
  organizationId: 'org_1',
  customerId: 'customer_1',
  warehouseId: 'warehouse_1',
  orderNumber: 'SO-TEST',
  status: 'CONFIRMED',
  subtotal: new Prisma.Decimal('20'),
  taxTotal: new Prisma.Decimal('4'),
  grandTotal: new Prisma.Decimal('24'),
  notes: null,
  items: [
    {
      id: 'item_1',
      salesOrderId: 'order_1',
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

describe('SalesOrdersService shipment', () => {
  it('ships every item before changing the order to shipped', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: confirmedOrder.id }]),
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(confirmedOrder),
        update: jest.fn().mockResolvedValue({
          ...confirmedOrder,
          status: 'SHIPPED',
        }),
      },
    };
    const inventory = {
      shipStockWithinTransaction: jest.fn().mockResolvedValue({
        onHand: '8',
        reserved: '0',
        available: '8',
      }),
    } as unknown as InventoryService;
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new SalesOrdersService(
      prisma,
      inventory,
      auditLogsService,
    );

    const result = await service.shipOrder('org_1', 'order_1', 'user_1');

    expect(inventory.shipStockWithinTransaction).toHaveBeenCalledWith(
      tx,
      'org_1',
      expect.objectContaining({
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: new Prisma.Decimal('2'),
        referenceType: 'SALES_ORDER',
        referenceId: 'order_1',
      }),
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'user_1',
        action: 'SALES_ORDER_SHIPPED',
        entity: 'SalesOrder',
        entityId: 'order_1',
        before: { status: 'CONFIRMED' },
        after: { status: 'SHIPPED' },
        metadata: {
          orderNumber: 'SO-TEST',
          warehouseId: 'warehouse_1',
          items: [{ productId: 'product_1', quantity: '2' }],
        },
      },
      tx,
    );
    expect(result.status).toBe('SHIPPED');
  });

  it('does not ship the order when a stock shipment fails', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: confirmedOrder.id }]),
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(confirmedOrder),
        update: jest.fn(),
      },
    };
    const inventory = {
      shipStockWithinTransaction: jest
        .fn()
        .mockRejectedValue(
          new ConflictException('Cannot ship more stock than reserved.'),
        ),
    } as unknown as InventoryService;
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      inventory,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.shipOrder('org_1', 'order_1', 'user_1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.salesOrder.update).not.toHaveBeenCalled();
  });
});

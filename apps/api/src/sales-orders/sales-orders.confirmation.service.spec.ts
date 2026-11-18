import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { SalesOrdersService } from './sales-orders.service';

const draftOrder = {
  id: 'order_1',
  organizationId: 'org_1',
  customerId: 'customer_1',
  warehouseId: 'warehouse_1',
  orderNumber: 'SO-TEST',
  status: 'DRAFT',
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

describe('SalesOrdersService confirmation', () => {
  it('reserves every item before confirming the order', async () => {
    const tx = {
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(draftOrder),
        update: jest.fn().mockResolvedValue({
          ...draftOrder,
          status: 'CONFIRMED',
        }),
      },
    };
    const inventory = {
      reserveStockWithinTransaction: jest.fn().mockResolvedValue({
        onHand: '10',
        reserved: '2',
        available: '8',
      }),
    } as unknown as InventoryService;
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(prisma, inventory);

    const result = await service.confirmOrder('org_1', 'order_1');

    expect(inventory.reserveStockWithinTransaction).toHaveBeenCalledWith(
      tx,
      'org_1',
      expect.objectContaining({
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: new Prisma.Decimal('2'),
        operation: 'RESERVE',
        referenceType: 'SALES_ORDER',
        referenceId: 'order_1',
      }),
    );
    expect(tx.salesOrder.update).toHaveBeenCalledWith({
      where: { id: 'order_1' },
      data: { status: 'CONFIRMED' },
      include: { items: true },
    });
    expect(result.status).toBe('CONFIRMED');
  });

  it('does not confirm when any reservation fails', async () => {
    const tx = {
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(draftOrder),
        update: jest.fn(),
      },
    };
    const inventory = {
      reserveStockWithinTransaction: jest
        .fn()
        .mockRejectedValue(
          new ConflictException('Insufficient available stock to reserve.'),
        ),
    } as unknown as InventoryService;
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(prisma, inventory);

    await expect(service.confirmOrder('org_1', 'order_1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.salesOrder.update).not.toHaveBeenCalled();
  });
});
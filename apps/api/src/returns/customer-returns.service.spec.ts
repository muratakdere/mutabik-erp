import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../common/database/prisma.service';
import { CustomerReturnsService } from './customer-returns.service';

const order = {
  id: 'order_1',
  organizationId: 'org_1',
  warehouseId: 'warehouse_1',
  status: 'INVOICED',
  items: [
    {
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unit: 'PCS',
      quantity: new Prisma.Decimal('5'),
    },
  ],
};

const returnRecord = {
  id: 'return_1',
  organizationId: 'org_1',
  salesOrderId: 'order_1',
  returnNumber: 'RET-TEST',
  status: 'COMPLETED',
  reason: 'Damaged',
  items: [
    {
      id: 'return_item_1',
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unit: 'PCS',
      quantity: new Prisma.Decimal('2'),
    },
  ],
};

describe('CustomerReturnsService', () => {
  it('creates a return and sends stock back through Inventory', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'order_1' }]),
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
      },
      customerReturnItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      customerReturn: {
        create: jest.fn().mockResolvedValue(returnRecord),
      },
    };
    const inventory = {
      returnStockWithinTransaction: jest.fn().mockResolvedValue({
        onHand: '12',
        reserved: '0',
        available: '12',
      }),
    } as unknown as InventoryService;
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new CustomerReturnsService(prisma, inventory);

    const result = await service.createReturn('org_1', 'order_1', {
      items: [{ productId: 'product_1', quantity: 2 }],
      reason: 'Damaged',
    });

    expect(inventory.returnStockWithinTransaction).toHaveBeenCalledWith(
      tx,
      'org_1',
      expect.objectContaining({
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: new Prisma.Decimal('2'),
        referenceType: 'CUSTOMER_RETURN',
        referenceId: 'return_1',
      }),
    );
    expect(result.returnNumber).toBe('RET-TEST');
  });

  it('rejects returning more than the shipped quantity', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'order_1' }]),
      salesOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
      },
      customerReturnItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            productId: 'product_1',
            quantity: new Prisma.Decimal('5'),
          },
        ]),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new CustomerReturnsService(
      prisma,
      {} as InventoryService,
    );

    await expect(
      service.createReturn('org_1', 'order_1', {
        items: [{ productId: 'product_1', quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
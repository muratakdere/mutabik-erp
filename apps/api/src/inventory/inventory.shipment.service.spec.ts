import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from './inventory.service';

describe('InventoryService shipment', () => {
  function createTransaction(onHand: string, reserved: string) {
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product_1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }),
      },
      inventoryBalance: {
        update: jest.fn().mockImplementation(({ data }) => ({
          id: 'balance_1',
          onHand: data.onHand,
          reserved: data.reserved,
        })),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement_1' }),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'balance_1',
          onHand: new Prisma.Decimal(onHand),
          reserved: new Prisma.Decimal(reserved),
        },
      ]),
    };

    return tx as unknown as Prisma.TransactionClient;
  }

  it('decreases on-hand and reserved stock in one shipment movement', async () => {
    const tx = createTransaction('100', '20');
    const service = new InventoryService(
      {} as PrismaService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.shipStockWithinTransaction(tx, 'org_1', {
      productId: 'product_1',
      warehouseId: 'warehouse_1',
      quantity: new Prisma.Decimal('10'),
      referenceType: 'SALES_ORDER',
      referenceId: 'order_1',
    });

    expect(result).toMatchObject({
      onHand: '90',
      reserved: '10',
      available: '80',
    });
  });

  it('rejects shipping more than the reserved quantity', async () => {
    const tx = createTransaction('100', '5');
    const service = new InventoryService(
      {} as PrismaService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.shipStockWithinTransaction(tx, 'org_1', {
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: 6,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

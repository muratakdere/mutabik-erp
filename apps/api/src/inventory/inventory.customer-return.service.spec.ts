import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from './inventory.service';

describe('InventoryService customer return', () => {
  it('increases on-hand stock and records a customer return movement', async () => {
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product_1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }),
      },
      inventoryBalance: {
        upsert: jest.fn(),
        update: jest.fn().mockResolvedValue({
          onHand: new Prisma.Decimal('12'),
          reserved: new Prisma.Decimal('2'),
        }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement_1' }),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'balance_1',
          onHand: new Prisma.Decimal('10'),
          reserved: new Prisma.Decimal('2'),
        },
      ]),
    } as unknown as Prisma.TransactionClient;
    const service = new InventoryService(
      {} as PrismaService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.returnStockWithinTransaction(tx, 'org_1', {
      productId: 'product_1',
      warehouseId: 'warehouse_1',
      quantity: new Prisma.Decimal('2'),
      referenceType: 'CUSTOMER_RETURN',
      referenceId: 'return_1',
    });

    expect(tx.inventoryBalance.update).toHaveBeenCalledWith({
      where: { id: 'balance_1' },
      data: { onHand: new Prisma.Decimal('12') },
    });
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        type: 'CUSTOMER_RETURN',
        quantity: new Prisma.Decimal('2'),
        onHandDelta: new Prisma.Decimal('2'),
        reservedDelta: 0,
        reason: undefined,
        referenceType: 'CUSTOMER_RETURN',
        referenceId: 'return_1',
      },
    });
    expect(result).toMatchObject({
      onHand: '12',
      reserved: '2',
      available: '10',
    });
  });
});

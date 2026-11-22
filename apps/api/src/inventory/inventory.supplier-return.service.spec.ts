import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from './inventory.service';

describe('InventoryService supplier return', () => {
  it('decreases on-hand stock and records a supplier return movement', async () => {
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product_1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }),
      },
      inventoryBalance: {
        update: jest.fn().mockResolvedValue({
          onHand: new Prisma.Decimal('80'),
          reserved: new Prisma.Decimal('10'),
        }),
      },
      inventoryMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement_1' }),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'balance_1',
          onHand: new Prisma.Decimal('100'),
          reserved: new Prisma.Decimal('10'),
        },
      ]),
    } as unknown as Prisma.TransactionClient;
    const service = new InventoryService(
      {} as PrismaService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.returnSupplierStockWithinTransaction(
      tx,
      'org_1',
      {
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: new Prisma.Decimal('20'),
        referenceType: 'SUPPLIER_RETURN',
        referenceId: 'return_1',
      },
    );

    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        type: 'SUPPLIER_RETURN',
        quantity: new Prisma.Decimal('20'),
        onHandDelta: new Prisma.Decimal('-20'),
        reservedDelta: 0,
        reason: undefined,
        referenceType: 'SUPPLIER_RETURN',
        referenceId: 'return_1',
      },
    });
    expect(result).toMatchObject({
      onHand: '80',
      reserved: '10',
      available: '70',
    });
  });

  it('rejects returning more than available stock', async () => {
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product_1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }),
      },
      inventoryBalance: {
        update: jest.fn(),
      },
      inventoryMovement: {
        create: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'balance_1',
          onHand: new Prisma.Decimal('100'),
          reserved: new Prisma.Decimal('90'),
        },
      ]),
    } as unknown as Prisma.TransactionClient;
    const service = new InventoryService(
      {} as PrismaService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.returnSupplierStockWithinTransaction(tx, 'org_1', {
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: 11,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

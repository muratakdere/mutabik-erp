import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { InventoryService } from './inventory.service';

const adjustment: AdjustStockDto = {
  productId: 'product_1',
  warehouseId: 'warehouse_1',
  quantity: 10,
  direction: 'INCREASE',
  reason: 'Initial stock count',
};

describe('InventoryService', () => {
  function createTransactionMock(
    onHand: string,
    reserved: string,
  ): {
    prisma: PrismaService;
    tx: {
      product: { findFirst: jest.Mock };
      warehouse: { findFirst: jest.Mock };
      inventoryBalance: {
        upsert: jest.Mock;
        update: jest.Mock;
      };
      inventoryMovement: { create: jest.Mock };
      $queryRaw: jest.Mock;
    };
  } {
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'product_1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }),
      },
      inventoryBalance: {
        upsert: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockImplementation(({ data }) => ({
          id: 'balance_1',
          onHand: data.onHand,
          reserved: new Prisma.Decimal(reserved),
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
    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
    } as unknown as PrismaService;

    return { prisma, tx };
  }

  it('updates the balance and records an adjustment movement in one transaction', async () => {
    const { prisma, tx } = createTransactionMock('100', '20');
    const service = new InventoryService(prisma);

    const result = await service.adjustStock('org_1', adjustment);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.inventoryBalance.update).toHaveBeenCalledWith({
      where: { id: 'balance_1' },
      data: { onHand: new Prisma.Decimal('110') },
    });
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        type: 'ADJUSTMENT',
        quantity: new Prisma.Decimal('10'),
        onHandDelta: new Prisma.Decimal('10'),
        reason: 'Initial stock count',
      },
    });
    expect(result).toMatchObject({
      onHand: '110',
      reserved: '20',
      available: '90',
    });
  });

  it('rejects a decrease below available stock before writing changes', async () => {
    const { prisma, tx } = createTransactionMock('100', '95');
    const service = new InventoryService(prisma);

    await expect(
      service.adjustStock('org_1', {
        ...adjustment,
        quantity: 6,
        direction: 'DECREASE',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(tx.inventoryBalance.update).not.toHaveBeenCalled();
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
  });
});
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/database/prisma.service';
import { TransferStockDto } from './dto/transfer-stock.dto';
import { InventoryTransfersService } from './inventory-transfers.service';

const transfer: TransferStockDto = {
  productId: 'product_1',
  sourceWarehouseId: 'warehouse_a',
  destinationWarehouseId: 'warehouse_b',
  quantity: 5,
  reason: 'Warehouse replenishment',
};

describe('InventoryTransfersService', () => {
  function setup(sourceOnHand = '10', sourceReserved = '3') {
    const tx = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ id: 'product_1' }])
        .mockResolvedValueOnce([{
          id: 'balance_a',
          onHand: new Prisma.Decimal(sourceOnHand),
          reserved: new Prisma.Decimal(sourceReserved),
        }])
        .mockResolvedValueOnce([{
          id: 'balance_b',
          onHand: new Prisma.Decimal('2'),
          reserved: new Prisma.Decimal('0'),
        }]),
      warehouse: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'warehouse_a' },
          { id: 'warehouse_b' },
        ]),
      },
      inventoryBalance: {
        upsert: jest.fn().mockResolvedValue({ id: 'balance_b' }),
        update: jest.fn().mockResolvedValue(undefined),
      },
      inventoryMovement: {
        create: jest.fn()
          .mockResolvedValueOnce({ id: 'movement_out' })
          .mockResolvedValueOnce({ id: 'movement_in' }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback) => callback(tx)),
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsService;
    const service = new InventoryTransfersService(prisma, auditLogsService);
    return { service, prisma, tx, auditLogsService };
  }

  it('moves available stock and records both movements and audit atomically', async () => {
    const { service, prisma, tx, auditLogsService } = setup();

    const result = await service.transfer('org_1', 'user_1', transfer);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
    expect(tx.inventoryBalance.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'balance_a' },
      data: { onHand: new Prisma.Decimal('5') },
    });
    expect(tx.inventoryBalance.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'balance_b' },
      data: { onHand: new Prisma.Decimal('7') },
    });
    const [out, incoming] = tx.inventoryMovement.create.mock.calls.map(
      ([input]) => input.data,
    );
    expect(out.type).toBe('TRANSFER_OUT');
    expect(out.onHandDelta.toString()).toBe('-5');
    expect(incoming.type).toBe('TRANSFER_IN');
    expect(incoming.onHandDelta.toString()).toBe('5');
    expect(out.referenceId).toBe(result.transferId);
    expect(incoming.referenceId).toBe(result.transferId);
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'INVENTORY_TRANSFERRED',
        entityId: result.transferId,
      }),
      tx,
    );
    expect(result.source).toEqual({ onHand: '5', reserved: '3', available: '2' });
    expect(result.destination).toEqual({ onHand: '7', reserved: '0', available: '7' });
  });

  it('rejects transfer above available stock before any write', async () => {
    const { service, tx, auditLogsService } = setup('10', '6');

    await expect(service.transfer('org_1', 'user_1', transfer)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.inventoryBalance.upsert).not.toHaveBeenCalled();
    expect(tx.inventoryBalance.update).not.toHaveBeenCalled();
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
    expect(auditLogsService.create).not.toHaveBeenCalled();
  });

  it('rejects a warehouse outside the organization', async () => {
    const { service, tx } = setup();
    tx.warehouse.findMany.mockResolvedValueOnce([{ id: 'warehouse_a' }]);

    await expect(service.transfer('org_1', 'user_1', transfer)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.inventoryBalance.update).not.toHaveBeenCalled();
  });

  it('rejects transferring to the same warehouse', async () => {
    const { service, prisma } = setup();

    await expect(
      service.transfer('org_1', 'user_1', {
        ...transfer,
        destinationWarehouseId: transfer.sourceWarehouseId,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

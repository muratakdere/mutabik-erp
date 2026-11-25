import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { ChangeReservationDto } from './dto/change-reservation.dto';
import { ListInventoryBalancesQueryDto } from './dto/list-inventory-balances-query.dto';
import { ListInventoryMovementsQueryDto } from './dto/list-inventory-movements-query.dto';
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
          onHand: data.onHand ?? new Prisma.Decimal(onHand),
          reserved: data.reserved ?? new Prisma.Decimal(reserved),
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
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new InventoryService(prisma, auditLogsService);

    const result = await service.adjustStock('org_1', 'user_1', adjustment);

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
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'user_1',
        action: 'INVENTORY_ADJUSTED',
        entity: 'InventoryBalance',
        entityId: 'balance_1',
        before: {
          onHand: '100',
          reserved: '20',
          available: '80',
        },
        after: {
          onHand: '110',
          reserved: '20',
          available: '90',
        },
        metadata: {
          movementId: 'movement_1',
          direction: 'INCREASE',
          quantity: '10',
          reason: 'Initial stock count',
        },
      },
      tx,
    );
    expect(result).toMatchObject({
      onHand: '110',
      reserved: '20',
      available: '90',
    });
  });

  it('rejects a decrease below available stock before writing changes', async () => {
    const { prisma, tx } = createTransactionMock('100', '95');
    const service = new InventoryService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.adjustStock('org_1', 'user_1', {
        ...adjustment,
        quantity: 6,
        direction: 'DECREASE',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(tx.inventoryBalance.update).not.toHaveBeenCalled();
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it('lists tenant-scoped balances with available quantity', async () => {
    const prisma = {
      inventoryBalance: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'balance_1',
            organizationId: 'org_1',
            onHand: new Prisma.Decimal('100'),
            reserved: new Prisma.Decimal('20'),
            product: { id: 'product_1', sku: 'SKU-001', name: 'Kalem' },
            warehouse: { id: 'warehouse_1', code: 'IST-01', name: 'Istanbul' },
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
    } as unknown as PrismaService;
    const service = new InventoryService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.listBalances(
      'org_1',
      new ListInventoryBalancesQueryDto(),
    );

    expect(prisma.inventoryBalance.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org_1' },
      include: {
        product: { select: { id: true, sku: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      skip: 0,
      take: 20,
    });
    expect(result.data[0].available).toBe('80');
    expect(result.meta.total).toBe(1);
  });

  it('lists tenant-scoped movement history with filters and pagination', async () => {
    const prisma = {
      inventoryMovement: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'movement_1',
            organizationId: 'org_1',
            productId: 'product_1',
            product: { id: 'product_1', sku: 'SKU-1', name: 'Demo product' },
            warehouseId: 'warehouse_1',
            warehouse: {
              id: 'warehouse_1',
              code: 'WH-1',
              name: 'Main warehouse',
            },
            type: 'ADJUSTMENT',
            quantity: new Prisma.Decimal('10'),
            onHandDelta: new Prisma.Decimal('10'),
            reservedDelta: new Prisma.Decimal('0'),
            reason: 'Opening count',
            referenceType: null,
            referenceId: null,
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
          },
        ]),
        count: jest.fn().mockResolvedValue(21),
      },
    } as unknown as PrismaService;
    const service = new InventoryService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );
    const query = Object.assign(new ListInventoryMovementsQueryDto(), {
      page: 2,
      limit: 10,
      productId: 'product_1',
      type: 'ADJUSTMENT' as const,
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
    });

    const result = await service.listMovements('org_1', query);

    expect(prisma.inventoryMovement.findMany).toHaveBeenCalledWith({
      where: {
        organizationId: 'org_1',
        productId: 'product_1',
        type: 'ADJUSTMENT',
        createdAt: {
          gte: new Date('2026-01-01T00:00:00.000Z'),
          lte: new Date('2026-01-31T23:59:59.999Z'),
        },
      },
      include: {
        product: { select: { id: true, sku: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: 10,
      take: 10,
    });
    expect(result.data[0].onHandDelta).toBe('10');
    expect(result.data[0].product.name).toBe('Demo product');
    expect(result.data[0].warehouse.name).toBe('Main warehouse');
    expect(result.meta.totalPages).toBe(3);
  });
  it('reserves available stock without changing on-hand quantity', async () => {
    const { prisma, tx } = createTransactionMock('100', '20');
    const service = new InventoryService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );
    const dto: ChangeReservationDto = {
      productId: 'product_1',
      warehouseId: 'warehouse_1',
      quantity: 10,
      operation: 'RESERVE',
      referenceType: 'SALES_ORDER',
      referenceId: 'order_1',
    };

    const result = await service.changeReservation('org_1', dto);

    expect(tx.inventoryBalance.update).toHaveBeenCalledWith({
      where: { id: 'balance_1' },
      data: { reserved: new Prisma.Decimal('30') },
    });
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        type: 'RESERVATION',
        quantity: new Prisma.Decimal('10'),
        onHandDelta: 0,
        reservedDelta: new Prisma.Decimal('10'),
        reason: undefined,
        referenceType: 'SALES_ORDER',
        referenceId: 'order_1',
      },
    });
    expect(result).toMatchObject({
      onHand: '100',
      reserved: '30',
      available: '70',
    });
  });

  it('rejects a reservation larger than available stock', async () => {
    const { prisma, tx } = createTransactionMock('100', '20');
    const service = new InventoryService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.changeReservation('org_1', {
        productId: 'product_1',
        warehouseId: 'warehouse_1',
        quantity: 81,
        operation: 'RESERVE',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(tx.inventoryBalance.update).not.toHaveBeenCalled();
    expect(tx.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it('releases reserved stock without changing on-hand quantity', async () => {
    const { prisma, tx } = createTransactionMock('100', '20');
    const service = new InventoryService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.changeReservation('org_1', {
      productId: 'product_1',
      warehouseId: 'warehouse_1',
      quantity: 5,
      operation: 'RELEASE',
    });

    expect(tx.inventoryBalance.update).toHaveBeenCalledWith({
      where: { id: 'balance_1' },
      data: { reserved: new Prisma.Decimal('15') },
    });
    expect(result).toMatchObject({
      onHand: '100',
      reserved: '15',
      available: '85',
    });
  });});

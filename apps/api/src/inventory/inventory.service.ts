import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { ChangeReservationDto } from './dto/change-reservation.dto';
import { ListInventoryBalancesQueryDto } from './dto/list-inventory-balances-query.dto';
import { ListInventoryMovementsQueryDto } from './dto/list-inventory-movements-query.dto';
import {
  InventoryBalanceListResponse,
  InventoryMovementListResponse,
} from './types/inventory-list-response.type';
import { InventoryBalanceResponse } from './types/inventory-balance-response.type';
import { InventoryMovementResponse } from './types/inventory-movement-response.type';
import { StockAdjustmentResponse } from './types/stock-adjustment-response.type';
import { StockReservationResponse } from './types/stock-reservation-response.type';
import { StockShipmentResponse } from './types/stock-shipment-response.type';
import { CustomerReturnStockResponse } from './types/customer-return-stock-response.type';

type ReservationInput = Omit<ChangeReservationDto, 'quantity'> & {
  quantity: number | Prisma.Decimal;
};

type ShipmentInput = {
  productId: string;
  warehouseId: string;
  quantity: number | Prisma.Decimal;
  reason?: string;
  referenceType?: string;
  referenceId?: string;
};

type CustomerReturnInput = {
  productId: string;
  warehouseId: string;
  quantity: number | Prisma.Decimal;
  reason?: string;
  referenceType?: string;
  referenceId?: string;
};

type LockedBalanceRow = {
  id: string;
  onHand: Prisma.Decimal;
  reserved: Prisma.Decimal;
};

type InventoryBalanceWithRelations = Prisma.InventoryBalanceGetPayload<{
  include: {
    product: { select: { id: true; sku: true; name: true } };
    warehouse: { select: { id: true; code: true; name: true } };
  };
}>;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async adjustStock(
    organizationId: string,
    actorUserId: string,
    dto: AdjustStockDto,
  ): Promise<StockAdjustmentResponse> {
    return this.prisma.$transaction(async (tx) => {
      const [product, warehouse] = await Promise.all([
        tx.product.findFirst({
          where: { id: dto.productId, organizationId, isActive: true },
          select: { id: true },
        }),
        tx.warehouse.findFirst({
          where: { id: dto.warehouseId, organizationId, isActive: true },
          select: { id: true },
        }),
      ]);

      if (!product || !warehouse) {
        throw new NotFoundException('Product or warehouse not found.');
      }

      await tx.inventoryBalance.upsert({
        where: {
          organizationId_productId_warehouseId: {
            organizationId,
            productId: dto.productId,
            warehouseId: dto.warehouseId,
          },
        },
        create: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
        },
        update: {},
      });

      const balances = await tx.$queryRaw<LockedBalanceRow[]>`
        SELECT "id", "onHand", "reserved"
        FROM "inventory_balances"
        WHERE "organizationId" = ${organizationId}
          AND "productId" = ${dto.productId}
          AND "warehouseId" = ${dto.warehouseId}
        FOR UPDATE
      `;
      const balance = balances[0];

      if (!balance) {
        throw new ConflictException('Inventory balance could not be created.');
      }

      const quantity = new Prisma.Decimal(dto.quantity);
      const onHandDelta =
        dto.direction === 'INCREASE' ? quantity : quantity.negated();
      const nextOnHand = balance.onHand.plus(onHandDelta);

      if (nextOnHand.lessThan(balance.reserved)) {
        throw new ConflictException(
          'Insufficient available stock for this adjustment.',
        );
      }

      const updatedBalance = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { onHand: nextOnHand },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          type: InventoryMovementType.ADJUSTMENT,
          quantity,
          onHandDelta,
          reason: dto.reason,
        },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'INVENTORY_ADJUSTED',
          entity: 'InventoryBalance',
          entityId: updatedBalance.id,
          before: {
            onHand: balance.onHand.toString(),
            reserved: balance.reserved.toString(),
            available: balance.onHand.minus(balance.reserved).toString(),
          },
          after: {
            onHand: updatedBalance.onHand.toString(),
            reserved: updatedBalance.reserved.toString(),
            available: updatedBalance.onHand
              .minus(updatedBalance.reserved)
              .toString(),
          },
          metadata: {
            movementId: movement.id,
            direction: dto.direction,
            quantity: quantity.toString(),
            reason: dto.reason,
          },
        },
        tx,
      );

      return {
        movementId: movement.id,
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        onHand: updatedBalance.onHand.toString(),
        reserved: updatedBalance.reserved.toString(),
        available: updatedBalance.onHand
          .minus(updatedBalance.reserved)
          .toString(),
      };
    });
  }

  async changeReservation(
    organizationId: string,
    dto: ChangeReservationDto,
  ): Promise<StockReservationResponse> {
    return this.prisma.$transaction((tx) =>
      this.reserveStockWithinTransaction(tx, organizationId, dto),
    );
  }

  async reserveStockWithinTransaction(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: ReservationInput,
  ): Promise<StockReservationResponse> {
    const [product, warehouse] = await Promise.all([
      tx.product.findFirst({
        where: { id: dto.productId, organizationId, isActive: true },
        select: { id: true },
      }),
      tx.warehouse.findFirst({
        where: { id: dto.warehouseId, organizationId, isActive: true },
        select: { id: true },
      }),
    ]);

    if (!product || !warehouse) {
      throw new NotFoundException('Product or warehouse not found.');
    }

    await tx.inventoryBalance.upsert({
      where: {
        organizationId_productId_warehouseId: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
        },
      },
      create: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
      },
      update: {},
    });

    const balances = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT "id", "onHand", "reserved"
      FROM "inventory_balances"
      WHERE "organizationId" = ${organizationId}
        AND "productId" = ${dto.productId}
        AND "warehouseId" = ${dto.warehouseId}
      FOR UPDATE
    `;
    const balance = balances[0];

    if (!balance) {
      throw new ConflictException('Inventory balance could not be created.');
    }

    const quantity = new Prisma.Decimal(dto.quantity);
    const reservedDelta =
      dto.operation === 'RESERVE' ? quantity : quantity.negated();
    const nextReserved = balance.reserved.plus(reservedDelta);
    const available = balance.onHand.minus(balance.reserved);

    if (dto.operation === 'RESERVE' && quantity.greaterThan(available)) {
      throw new ConflictException('Insufficient available stock to reserve.');
    }

    if (dto.operation === 'RELEASE' && quantity.greaterThan(balance.reserved)) {
      throw new ConflictException('Cannot release more stock than reserved.');
    }

    const updatedBalance = await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: { reserved: nextReserved },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        type:
          dto.operation === 'RESERVE'
            ? InventoryMovementType.RESERVATION
            : InventoryMovementType.RESERVATION_RELEASE,
        quantity,
        onHandDelta: 0,
        reservedDelta,
        reason: dto.reason,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
      },
    });

    return {
      movementId: movement.id,
      organizationId,
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      onHand: updatedBalance.onHand.toString(),
      reserved: updatedBalance.reserved.toString(),
      available: updatedBalance.onHand
        .minus(updatedBalance.reserved)
        .toString(),
    };
  }
  async shipStockWithinTransaction(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: ShipmentInput,
  ): Promise<StockShipmentResponse> {
    const [product, warehouse] = await Promise.all([
      tx.product.findFirst({
        where: { id: dto.productId, organizationId, isActive: true },
        select: { id: true },
      }),
      tx.warehouse.findFirst({
        where: { id: dto.warehouseId, organizationId, isActive: true },
        select: { id: true },
      }),
    ]);

    if (!product || !warehouse) {
      throw new NotFoundException('Product or warehouse not found.');
    }

    const balances = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT "id", "onHand", "reserved"
      FROM "inventory_balances"
      WHERE "organizationId" = ${organizationId}
        AND "productId" = ${dto.productId}
        AND "warehouseId" = ${dto.warehouseId}
      FOR UPDATE
    `;
    const balance = balances[0];

    if (!balance) {
      throw new NotFoundException('Inventory balance not found.');
    }

    const quantity = new Prisma.Decimal(dto.quantity);
    if (quantity.greaterThan(balance.reserved)) {
      throw new ConflictException(
        'Cannot ship more stock than the reserved quantity.',
      );
    }
    if (quantity.greaterThan(balance.onHand)) {
      throw new ConflictException('Insufficient on-hand stock to ship.');
    }

    const nextOnHand = balance.onHand.minus(quantity);
    const nextReserved = balance.reserved.minus(quantity);
    const updatedBalance = await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: {
        onHand: nextOnHand,
        reserved: nextReserved,
      },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        type: InventoryMovementType.SALE_SHIPMENT,
        quantity,
        onHandDelta: quantity.negated(),
        reservedDelta: quantity.negated(),
        reason: dto.reason,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
      },
    });

    return {
      movementId: movement.id,
      organizationId,
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      onHand: updatedBalance.onHand.toString(),
      reserved: updatedBalance.reserved.toString(),
      available: updatedBalance.onHand
        .minus(updatedBalance.reserved)
        .toString(),
    };
  }
  async returnStockWithinTransaction(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: CustomerReturnInput,
  ): Promise<CustomerReturnStockResponse> {
    const [product, warehouse] = await Promise.all([
      tx.product.findFirst({
        where: { id: dto.productId, organizationId },
        select: { id: true },
      }),
      tx.warehouse.findFirst({
        where: { id: dto.warehouseId, organizationId },
        select: { id: true },
      }),
    ]);

    if (!product || !warehouse) {
      throw new NotFoundException('Product or warehouse not found.');
    }

    await tx.inventoryBalance.upsert({
      where: {
        organizationId_productId_warehouseId: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
        },
      },
      create: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
      },
      update: {},
    });

    const balances = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT "id", "onHand", "reserved"
      FROM "inventory_balances"
      WHERE "organizationId" = ${organizationId}
        AND "productId" = ${dto.productId}
        AND "warehouseId" = ${dto.warehouseId}
      FOR UPDATE
    `;
    const balance = balances[0];

    if (!balance) {
      throw new ConflictException('Inventory balance could not be created.');
    }

    const quantity = new Prisma.Decimal(dto.quantity);
    const updatedBalance = await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: { onHand: balance.onHand.plus(quantity) },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        type: InventoryMovementType.CUSTOMER_RETURN,
        quantity,
        onHandDelta: quantity,
        reservedDelta: 0,
        reason: dto.reason,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
      },
    });

    return {
      movementId: movement.id,
      organizationId,
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      onHand: updatedBalance.onHand.toString(),
      reserved: updatedBalance.reserved.toString(),
      available: updatedBalance.onHand
        .minus(updatedBalance.reserved)
        .toString(),
    };
  }

  async receiveStockWithinTransaction(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: {
      productId: string;
      warehouseId: string;
      quantity: number | Prisma.Decimal;
      reason?: string;
      referenceType?: string;
      referenceId?: string;
    },
  ): Promise<StockAdjustmentResponse> {
    const [product, warehouse] = await Promise.all([
      tx.product.findFirst({
        where: { id: dto.productId, organizationId },
        select: { id: true },
      }),
      tx.warehouse.findFirst({
        where: { id: dto.warehouseId, organizationId },
        select: { id: true },
      }),
    ]);

    if (!product || !warehouse) {
      throw new NotFoundException('Product or warehouse not found.');
    }

    await tx.inventoryBalance.upsert({
      where: {
        organizationId_productId_warehouseId: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
        },
      },
      create: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
      },
      update: {},
    });

    const balances = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT "id", "onHand", "reserved"
      FROM "inventory_balances"
      WHERE "organizationId" = ${organizationId}
        AND "productId" = ${dto.productId}
        AND "warehouseId" = ${dto.warehouseId}
      FOR UPDATE
    `;
    const balance = balances[0];

    if (!balance) {
      throw new ConflictException('Inventory balance could not be created.');
    }

    const quantity = new Prisma.Decimal(dto.quantity);
    const updatedBalance = await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: { onHand: balance.onHand.plus(quantity) },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        type: InventoryMovementType.PURCHASE_RECEIPT,
        quantity,
        onHandDelta: quantity,
        reservedDelta: 0,
        reason: dto.reason,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
      },
    });

    return {
      movementId: movement.id,
      organizationId,
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      onHand: updatedBalance.onHand.toString(),
      reserved: updatedBalance.reserved.toString(),
      available: updatedBalance.onHand
        .minus(updatedBalance.reserved)
        .toString(),
    };
  }

  async returnSupplierStockWithinTransaction(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: {
      productId: string;
      warehouseId: string;
      quantity: number | Prisma.Decimal;
      reason?: string;
      referenceType?: string;
      referenceId?: string;
    },
  ): Promise<StockAdjustmentResponse> {
    const [product, warehouse] = await Promise.all([
      tx.product.findFirst({
        where: { id: dto.productId, organizationId },
        select: { id: true },
      }),
      tx.warehouse.findFirst({
        where: { id: dto.warehouseId, organizationId },
        select: { id: true },
      }),
    ]);

    if (!product || !warehouse) {
      throw new NotFoundException('Product or warehouse not found.');
    }

    const balances = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT "id", "onHand", "reserved"
      FROM "inventory_balances"
      WHERE "organizationId" = ${organizationId}
        AND "productId" = ${dto.productId}
        AND "warehouseId" = ${dto.warehouseId}
      FOR UPDATE
    `;
    const balance = balances[0];

    if (!balance) {
      throw new NotFoundException('Inventory balance not found.');
    }

    const quantity = new Prisma.Decimal(dto.quantity);
    const available = balance.onHand.minus(balance.reserved);
    if (quantity.greaterThan(available)) {
      throw new ConflictException(
        'Insufficient available stock for supplier return.',
      );
    }

    const updatedBalance = await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: { onHand: balance.onHand.minus(quantity) },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        type: InventoryMovementType.SUPPLIER_RETURN,
        quantity,
        onHandDelta: quantity.negated(),
        reservedDelta: 0,
        reason: dto.reason,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
      },
    });

    return {
      movementId: movement.id,
      organizationId,
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      onHand: updatedBalance.onHand.toString(),
      reserved: updatedBalance.reserved.toString(),
      available: updatedBalance.onHand
        .minus(updatedBalance.reserved)
        .toString(),
    };
  }

  async listBalances(
    organizationId: string,
    query: ListInventoryBalancesQueryDto,
  ): Promise<InventoryBalanceListResponse> {
    const where: Prisma.InventoryBalanceWhereInput = {
      organizationId,
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [balances, total] = await Promise.all([
      this.prisma.inventoryBalance.findMany({
        where,
        include: {
          product: { select: { id: true, sku: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.inventoryBalance.count({ where }),
    ]);

    return {
      data: balances.map((balance) => this.toBalanceResponse(balance)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async listMovements(
    organizationId: string,
    query: ListInventoryMovementsQueryDto,
  ): Promise<InventoryMovementListResponse> {
    const where: Prisma.InventoryMovementWhereInput = {
      organizationId,
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [movements, total] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where,
        include: {
          product: { select: { id: true, sku: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);

    return {
      data: movements.map((movement) => this.toMovementResponse(movement)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  private toBalanceResponse(
    balance: InventoryBalanceWithRelations,
  ): InventoryBalanceResponse {
    return {
      id: balance.id,
      organizationId: balance.organizationId,
      product: balance.product,
      warehouse: balance.warehouse,
      onHand: balance.onHand.toString(),
      reserved: balance.reserved.toString(),
      available: balance.onHand.minus(balance.reserved).toString(),
    };
  }

  private toMovementResponse(
    movement: Prisma.InventoryMovementGetPayload<{
      include: {
        product: { select: { id: true; sku: true; name: true } };
        warehouse: { select: { id: true; code: true; name: true } };
      };
    }>,
  ): InventoryMovementResponse {
    return {
      id: movement.id,
      organizationId: movement.organizationId,
      productId: movement.productId,
      product: movement.product,
      warehouseId: movement.warehouseId,
      warehouse: movement.warehouse,
      type: movement.type,
      quantity: movement.quantity.toString(),
      onHandDelta: movement.onHandDelta.toString(),
      reservedDelta: movement.reservedDelta.toString(),
      reason: movement.reason,
      referenceType: movement.referenceType,
      referenceId: movement.referenceId,
      createdAt: movement.createdAt.toISOString(),
    };
  }
}

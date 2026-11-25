import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/database/prisma.service';
import { TransferStockDto } from './dto/transfer-stock.dto';
import { StockTransferResponse } from './types/stock-transfer-response.type';

type LockedBalance = {
  id: string;
  onHand: Prisma.Decimal;
  reserved: Prisma.Decimal;
};

@Injectable()
export class InventoryTransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async transfer(
    organizationId: string,
    actorUserId: string,
    dto: TransferStockDto,
  ): Promise<StockTransferResponse> {
    if (dto.sourceWarehouseId === dto.destinationWarehouseId) {
      throw new ConflictException('Source and destination warehouses must differ.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Serializes transfers for this product. KEY SHARE used by foreign keys
      // remains compatible with NO KEY UPDATE, avoiding a lock cycle with receipts.
      const products = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "products"
        WHERE "id" = ${dto.productId}
          AND "organizationId" = ${organizationId}
          AND "isActive" = true
        FOR NO KEY UPDATE
      `;
      if (products.length === 0) {
        throw new NotFoundException('Product not found.');
      }

      const warehouses = await tx.warehouse.findMany({
        where: {
          id: { in: [dto.sourceWarehouseId, dto.destinationWarehouseId] },
          organizationId,
          isActive: true,
        },
        select: { id: true },
      });
      if (warehouses.length !== 2) {
        throw new NotFoundException('Warehouse not found.');
      }

      const [source] = await tx.$queryRaw<LockedBalance[]>`
        SELECT "id", "onHand", "reserved"
        FROM "inventory_balances"
        WHERE "organizationId" = ${organizationId}
          AND "productId" = ${dto.productId}
          AND "warehouseId" = ${dto.sourceWarehouseId}
        FOR UPDATE
      `;
      if (!source) {
        throw new ConflictException('Source warehouse has no stock for this product.');
      }

      const quantity = new Prisma.Decimal(dto.quantity);
      if (source.onHand.minus(source.reserved).lessThan(quantity)) {
        throw new ConflictException('Insufficient available stock to transfer.');
      }

      await tx.inventoryBalance.upsert({
        where: {
          organizationId_productId_warehouseId: {
            organizationId,
            productId: dto.productId,
            warehouseId: dto.destinationWarehouseId,
          },
        },
        create: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.destinationWarehouseId,
        },
        update: {},
      });

      const [destination] = await tx.$queryRaw<LockedBalance[]>`
        SELECT "id", "onHand", "reserved"
        FROM "inventory_balances"
        WHERE "organizationId" = ${organizationId}
          AND "productId" = ${dto.productId}
          AND "warehouseId" = ${dto.destinationWarehouseId}
        FOR UPDATE
      `;
      if (!destination) {
        throw new ConflictException('Destination balance could not be created.');
      }

      const nextSourceOnHand = source.onHand.minus(quantity);
      const nextDestinationOnHand = destination.onHand.plus(quantity);
      await tx.inventoryBalance.update({
        where: { id: source.id },
        data: { onHand: nextSourceOnHand },
      });
      await tx.inventoryBalance.update({
        where: { id: destination.id },
        data: { onHand: nextDestinationOnHand },
      });

      const transferId = randomUUID();
      const sourceMovement = await tx.inventoryMovement.create({
        data: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.sourceWarehouseId,
          type: InventoryMovementType.TRANSFER_OUT,
          quantity,
          onHandDelta: quantity.negated(),
          reason: dto.reason,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferId,
        },
      });
      const destinationMovement = await tx.inventoryMovement.create({
        data: {
          organizationId,
          productId: dto.productId,
          warehouseId: dto.destinationWarehouseId,
          type: InventoryMovementType.TRANSFER_IN,
          quantity,
          onHandDelta: quantity,
          reason: dto.reason,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferId,
        },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'INVENTORY_TRANSFERRED',
          entity: 'InventoryTransfer',
          entityId: transferId,
          before: {
            sourceOnHand: source.onHand.toString(),
            destinationOnHand: destination.onHand.toString(),
          },
          after: {
            sourceOnHand: nextSourceOnHand.toString(),
            destinationOnHand: nextDestinationOnHand.toString(),
          },
          metadata: {
            productId: dto.productId,
            sourceWarehouseId: dto.sourceWarehouseId,
            destinationWarehouseId: dto.destinationWarehouseId,
            quantity: quantity.toString(),
            reason: dto.reason,
            sourceMovementId: sourceMovement.id,
            destinationMovementId: destinationMovement.id,
          },
        },
        tx,
      );

      return {
        transferId,
        organizationId,
        productId: dto.productId,
        sourceWarehouseId: dto.sourceWarehouseId,
        destinationWarehouseId: dto.destinationWarehouseId,
        quantity: quantity.toString(),
        sourceMovementId: sourceMovement.id,
        destinationMovementId: destinationMovement.id,
        source: {
          onHand: nextSourceOnHand.toString(),
          reserved: source.reserved.toString(),
          available: nextSourceOnHand.minus(source.reserved).toString(),
        },
        destination: {
          onHand: nextDestinationOnHand.toString(),
          reserved: destination.reserved.toString(),
          available: nextDestinationOnHand.minus(destination.reserved).toString(),
        },
      };
    });
  }
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryMovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { StockAdjustmentResponse } from './types/stock-adjustment-response.type';

type LockedBalanceRow = {
  id: string;
  onHand: Prisma.Decimal;
  reserved: Prisma.Decimal;
};

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async adjustStock(
    organizationId: string,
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
}
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { SupplierReturnResponse } from './types/supplier-return-response.type';

@Injectable()
export class SupplierReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createReturn(
    organizationId: string,
    purchaseOrderId: string,
    actorUserId: string,
    dto: CreateSupplierReturnDto,
  ): Promise<SupplierReturnResponse> {
    const itemIds = dto.items.map((item) => item.purchaseOrderItemId);
    if (new Set(itemIds).size !== itemIds.length) {
      throw new BadRequestException(
        'A purchase order item can appear only once in a supplier return.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "purchase_orders"
        WHERE "id" = ${purchaseOrderId}
          AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;

      if (lockedOrders.length === 0) {
        throw new NotFoundException('Purchase order not found.');
      }

      const order = await tx.purchaseOrder.findFirst({
        where: { id: purchaseOrderId, organizationId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Purchase order not found.');
      }
      if (
        order.status !== 'PARTIALLY_RECEIVED' &&
        order.status !== 'RECEIVED'
      ) {
        throw new BadRequestException(
          'Only partially received or received purchase orders can be returned.',
        );
      }

      const previousItems = await tx.supplierReturnItem.findMany({
        where: {
          supplierReturn: {
            purchaseOrderId: order.id,
            status: 'COMPLETED',
          },
        },
        select: { purchaseOrderItemId: true, quantity: true },
      });
      const returnedByItem = new Map<string, Prisma.Decimal>();
      for (const item of previousItems) {
        returnedByItem.set(
          item.purchaseOrderItemId,
          (returnedByItem.get(item.purchaseOrderItemId) ?? new Prisma.Decimal(0)).add(
            item.quantity,
          ),
        );
      }

      const orderItemsById = new Map(
        order.items.map((item) => [item.id, item]),
      );
      const quantitiesByItemId = new Map<string, Prisma.Decimal>();

      for (const item of dto.items) {
        const orderItem = orderItemsById.get(item.purchaseOrderItemId);
        if (!orderItem) {
          throw new BadRequestException(
            'One or more return items do not belong to this purchase order.',
          );
        }

        const quantity = new Prisma.Decimal(item.quantity);
        const previouslyReturned =
          returnedByItem.get(orderItem.id) ?? new Prisma.Decimal(0);
        const remainingReturnable = orderItem.receivedQuantity.minus(
          previouslyReturned,
        );

        if (quantity.greaterThan(remainingReturnable)) {
          throw new ConflictException(
            `Return quantity exceeds the received quantity for ${orderItem.productSku}.`,
          );
        }

        quantitiesByItemId.set(item.purchaseOrderItemId, quantity);
      }

      const supplierReturn = await tx.supplierReturn.create({
        data: {
          organizationId,
          purchaseOrderId: order.id,
          supplierId: order.supplierId,
          warehouseId: order.warehouseId,
          returnNumber: `SRET-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
          status: 'COMPLETED',
          reason: dto.reason,
          items: {
            create: dto.items.map((item) => ({
              purchaseOrderItemId: item.purchaseOrderItemId,
              productId: orderItemsById.get(item.purchaseOrderItemId)!.productId,
              quantity: quantitiesByItemId.get(item.purchaseOrderItemId)!,
            })),
          },
        },
        include: { items: true },
      });

      for (const [purchaseOrderItemId, quantity] of quantitiesByItemId) {
        const orderItem = orderItemsById.get(purchaseOrderItemId)!;
        await this.inventoryService.returnSupplierStockWithinTransaction(
          tx,
          organizationId,
          {
            productId: orderItem.productId,
            warehouseId: order.warehouseId,
            quantity,
            reason: dto.reason,
            referenceType: 'SUPPLIER_RETURN',
            referenceId: supplierReturn.id,
          },
        );
      }

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'SUPPLIER_RETURN_COMPLETED',
          entity: 'SupplierReturn',
          entityId: supplierReturn.id,
          before: { purchaseOrderStatus: order.status },
          after: { returnStatus: supplierReturn.status },
          metadata: {
            returnNumber: supplierReturn.returnNumber,
            purchaseOrderId: order.id,
            warehouseId: order.warehouseId,
            items: supplierReturn.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity.toString(),
            })),
            reason: dto.reason,
          },
        },
        tx,
      );

      return this.toResponse(supplierReturn);
    });
  }

  private toResponse(
    supplierReturn: Prisma.SupplierReturnGetPayload<{
      include: { items: true };
    }>,
  ): SupplierReturnResponse {
    return {
      id: supplierReturn.id,
      organizationId: supplierReturn.organizationId,
      purchaseOrderId: supplierReturn.purchaseOrderId,
      supplierId: supplierReturn.supplierId,
      warehouseId: supplierReturn.warehouseId,
      returnNumber: supplierReturn.returnNumber,
      status: supplierReturn.status,
      reason: supplierReturn.reason,
      createdAt: supplierReturn.createdAt.toISOString(),
      items: supplierReturn.items.map((item) => ({
        id: item.id,
        purchaseOrderItemId: item.purchaseOrderItemId,
        productId: item.productId,
        quantity: item.quantity.toString(),
      })),
    };
  }
}

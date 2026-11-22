import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateGoodsReceiptDto } from './dto/create-goods-receipt.dto';
import { GoodsReceiptResponse } from './types/goods-receipt-response.type';

@Injectable()
export class GoodsReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createReceipt(
    organizationId: string,
    purchaseOrderId: string,
    actorUserId: string,
    dto: CreateGoodsReceiptDto,
  ): Promise<GoodsReceiptResponse> {
    const itemIds = dto.items.map((item) => item.purchaseOrderItemId);
    if (new Set(itemIds).size !== itemIds.length) {
      throw new BadRequestException(
        'A purchase order item can appear only once in a receipt.',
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
        order.status !== 'APPROVED' &&
        order.status !== 'PARTIALLY_RECEIVED'
      ) {
        throw new BadRequestException(
          'Only approved or partially received purchase orders can receive goods.',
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
            'One or more receipt items do not belong to this purchase order.',
          );
        }

        const quantity = new Prisma.Decimal(item.quantity);
        const remaining = orderItem.quantity.minus(orderItem.receivedQuantity);
        if (quantity.greaterThan(remaining)) {
          throw new ConflictException(
            `Receipt quantity exceeds the remaining quantity for ${orderItem.productSku}.`,
          );
        }

        quantitiesByItemId.set(item.purchaseOrderItemId, quantity);
      }

      const receipt = await tx.goodsReceipt.create({
        data: {
          organizationId,
          purchaseOrderId: order.id,
          warehouseId: order.warehouseId,
          receiptNumber: `GR-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
          status: 'COMPLETED',
          notes: dto.notes,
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

        await tx.purchaseOrderItem.update({
          where: { id: purchaseOrderItemId },
          data: { receivedQuantity: orderItem.receivedQuantity.add(quantity) },
        });

        await this.inventoryService.receiveStockWithinTransaction(
          tx,
          organizationId,
          {
            productId: orderItem.productId,
            warehouseId: order.warehouseId,
            quantity,
            reason: `Goods receipt for purchase order ${order.orderNumber}`,
            referenceType: 'GOODS_RECEIPT',
            referenceId: receipt.id,
          },
        );
      }

      const isFullyReceived = order.items.every((item) => {
        const receivedNow = quantitiesByItemId.get(item.id) ?? new Prisma.Decimal(0);
        return item.receivedQuantity.add(receivedNow).greaterThanOrEqualTo(item.quantity);
      });

      const nextOrderStatus = isFullyReceived
        ? 'RECEIVED'
        : 'PARTIALLY_RECEIVED';

      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: nextOrderStatus },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'GOODS_RECEIPT_COMPLETED',
          entity: 'GoodsReceipt',
          entityId: receipt.id,
          before: { purchaseOrderStatus: order.status },
          after: {
            receiptStatus: receipt.status,
            purchaseOrderStatus: nextOrderStatus,
          },
          metadata: {
            receiptNumber: receipt.receiptNumber,
            purchaseOrderId: order.id,
            warehouseId: order.warehouseId,
            items: receipt.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity.toString(),
            })),
          },
        },
        tx,
      );

      return this.toResponse(receipt);
    });
  }

  private toResponse(
    receipt: Prisma.GoodsReceiptGetPayload<{ include: { items: true } }>,
  ): GoodsReceiptResponse {
    return {
      id: receipt.id,
      organizationId: receipt.organizationId,
      purchaseOrderId: receipt.purchaseOrderId,
      warehouseId: receipt.warehouseId,
      receiptNumber: receipt.receiptNumber,
      status: receipt.status,
      notes: receipt.notes,
      createdAt: receipt.createdAt.toISOString(),
      items: receipt.items.map((item) => ({
        id: item.id,
        purchaseOrderItemId: item.purchaseOrderItemId,
        productId: item.productId,
        quantity: item.quantity.toString(),
      })),
    };
  }
}

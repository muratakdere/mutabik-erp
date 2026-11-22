import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { InventoryService } from '../inventory/inventory.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/database/prisma.service';
import { CreateCustomerReturnDto } from './dto/create-customer-return.dto';
import { CustomerReturnResponse } from './types/customer-return-response.type';

@Injectable()
export class CustomerReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createReturn(
    organizationId: string,
    salesOrderId: string,
    actorUserId: string,
    dto: CreateCustomerReturnDto,
  ): Promise<CustomerReturnResponse> {
    const productIds = dto.items.map((item) => item.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        'A product can appear only once in a return.',
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const lockedOrders = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "sales_orders"
          WHERE "id" = ${salesOrderId}
            AND "organizationId" = ${organizationId}
          FOR UPDATE
        `;

        if (lockedOrders.length === 0) {
          throw new NotFoundException('Sales order not found.');
        }

        const order = await tx.salesOrder.findFirst({
          where: { id: salesOrderId, organizationId },
          include: { items: true },
        });

        if (!order) {
          throw new NotFoundException('Sales order not found.');
        }
        if (order.status !== 'SHIPPED' && order.status !== 'INVOICED') {
          throw new BadRequestException(
            'Only shipped or invoiced sales orders can be returned.',
          );
        }

        const previousItems = await tx.customerReturnItem.findMany({
          where: {
            customerReturn: {
              salesOrderId: order.id,
              status: 'COMPLETED',
            },
          },
          select: { productId: true, quantity: true },
        });

        const returnedByProduct = new Map<string, Prisma.Decimal>();
        for (const item of previousItems) {
          returnedByProduct.set(
            item.productId,
            (returnedByProduct.get(item.productId) ?? new Prisma.Decimal(0)).add(
              item.quantity,
            ),
          );
        }

        const orderItemsByProduct = new Map(
          order.items.map((item) => [item.productId, item]),
        );
        const returnItems = dto.items.map((item) => {
          const orderItem = orderItemsByProduct.get(item.productId);
          if (!orderItem) {
            throw new NotFoundException(
              'Returned product is not part of the sales order.',
            );
          }

          const quantity = new Prisma.Decimal(item.quantity);
          const alreadyReturned =
            returnedByProduct.get(item.productId) ?? new Prisma.Decimal(0);
          if (alreadyReturned.add(quantity).greaterThan(orderItem.quantity)) {
            throw new ConflictException(
              'Return quantity cannot exceed the shipped quantity.',
            );
          }

          return {
            productId: orderItem.productId,
            productSku: orderItem.productSku,
            productName: orderItem.productName,
            unit: orderItem.unit,
            quantity,
          };
        });

        const customerReturn = await tx.customerReturn.create({
          data: {
            organizationId,
            salesOrderId: order.id,
            returnNumber: [
              'RET-',
              randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(),
            ].join(''),
            status: 'COMPLETED',
            reason: dto.reason,
            items: { create: returnItems },
          },
          include: { items: true },
        });

        for (const item of returnItems) {
          await this.inventoryService.returnStockWithinTransaction(
            tx,
            organizationId,
            {
              productId: item.productId,
              warehouseId: order.warehouseId,
              quantity: item.quantity,
              reason: dto.reason ?? 'Customer return',
              referenceType: 'CUSTOMER_RETURN',
              referenceId: customerReturn.id,
            },
          );
        }

        await this.auditLogsService.create(
          {
            organizationId,
            userId: actorUserId,
            action: 'CUSTOMER_RETURN_COMPLETED',
            entity: 'CustomerReturn',
            entityId: customerReturn.id,
            before: { salesOrderStatus: order.status },
            after: { returnStatus: customerReturn.status },
            metadata: {
              returnNumber: customerReturn.returnNumber,
              salesOrderId: order.id,
              warehouseId: order.warehouseId,
              items: customerReturn.items.map((item) => ({
                productId: item.productId,
                quantity: item.quantity.toString(),
              })),
              reason: dto.reason,
            },
          },
          tx,
        );

        return this.toResponse(customerReturn);
      });
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
        throw error;
      }
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Customer return number already exists.');
      }
      throw error;
    }
  }

  private toResponse(
    customerReturn: Prisma.CustomerReturnGetPayload<{
      include: { items: true };
    }>,
  ): CustomerReturnResponse {
    return {
      id: customerReturn.id,
      organizationId: customerReturn.organizationId,
      salesOrderId: customerReturn.salesOrderId,
      returnNumber: customerReturn.returnNumber,
      status: customerReturn.status,
      reason: customerReturn.reason,
      items: customerReturn.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productSku: item.productSku,
        productName: item.productName,
        unit: item.unit,
        quantity: item.quantity.toString(),
      })),
    };
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    );
  }
}

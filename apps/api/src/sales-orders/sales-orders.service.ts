import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { ListSalesOrdersQueryDto } from './dto/list-sales-orders-query.dto';
import { SalesOrderListResponse } from './types/sales-order-list-response.type';
import { ReturnHistoryQueryDto } from '../common/dto/return-history-query.dto';
import {
  CustomerReturnHistoryResponse,
  CustomerReturnSummary,
  SalesOrderDetailResponse,
  SalesOrderResponse,
} from './types/sales-order-response.type';

@Injectable()
export class SalesOrdersService {
  private readonly returnHistoryLimit = 5;
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async listOrders(
    organizationId: string,
    query: ListSalesOrdersQueryDto,
  ): Promise<SalesOrderListResponse> {
    const where: Prisma.SalesOrderWhereInput = {
      organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { orderNumber: { contains: query.search, mode: 'insensitive' } },
              {
                customer: {
                  is: { name: { contains: query.search, mode: 'insensitive' } },
                },
              },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [orders, total] = await Promise.all([
      this.prisma.salesOrder.findMany({
        where,
        include: {
          customer: { select: { id: true, code: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.salesOrder.count({ where }),
    ]);

    return {
      data: orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        customer: order.customer,
        warehouse: order.warehouse,
        subtotal: order.subtotal.toString(),
        taxTotal: order.taxTotal.toString(),
        grandTotal: order.grandTotal.toString(),
        createdAt: order.createdAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getOrder(
    organizationId: string,
    orderId: string,
  ): Promise<SalesOrderDetailResponse> {
    const order = await this.prisma.salesOrder.findFirst({
      where: { id: orderId, organizationId },
      include: {
        items: true,
        customer: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            grandTotal: true,
            issuedAt: true,
          },
        },
        customerReturns: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: this.returnHistoryLimit,
          include: { items: { select: { productId: true, quantity: true } } },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Sales order not found.');
    }

    const returnWhere = { organizationId, salesOrderId: orderId };
    const [customerReturnCount, returnedQuantities] = await Promise.all([
      this.prisma.customerReturn.count({ where: returnWhere }),
      this.prisma.customerReturnItem.groupBy({
        by: ['productId'],
        where: { customerReturn: { is: { ...returnWhere, status: 'COMPLETED' } } },
        _sum: { quantity: true },
      }),
    ]);

    return {
      ...this.toResponse(order),
      customer: order.customer,
      warehouse: order.warehouse,
      invoice: order.invoice
        ? {
            ...order.invoice,
            grandTotal: order.invoice.grandTotal.toString(),
            issuedAt: order.invoice.issuedAt.toISOString(),
          }
        : null,
      customerReturnCount,
      returnedQuantities: returnedQuantities.map((item) => ({
        productId: item.productId,
        quantity: (item._sum.quantity ?? new Prisma.Decimal(0)).toString(),
      })),
      customerReturns: order.customerReturns.map((customerReturn) => this.toReturnSummary(customerReturn)),
    };
  }

  async listReturns(
    organizationId: string,
    orderId: string,
    query: ReturnHistoryQueryDto,
  ): Promise<CustomerReturnHistoryResponse> {
    const order = await this.prisma.salesOrder.findFirst({
      where: { id: orderId, organizationId },
      select: { id: true },
    });
    if (!order) throw new NotFoundException('Sales order not found.');

    const where = { organizationId, salesOrderId: orderId };
    const [returns, total] = await Promise.all([
      this.prisma.customerReturn.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * this.returnHistoryLimit,
        take: this.returnHistoryLimit,
        include: { items: { select: { productId: true, quantity: true } } },
      }),
      this.prisma.customerReturn.count({ where }),
    ]);
    return {
      data: returns.map((item) => this.toReturnSummary(item)),
      meta: {
        page: query.page,
        limit: this.returnHistoryLimit,
        total,
        totalPages: Math.ceil(total / this.returnHistoryLimit),
      },
    };
  }

  private toReturnSummary(customerReturn: {
    id: string;
    returnNumber: string;
    status: string;
    reason: string | null;
    createdAt: Date;
    items: Array<{ productId: string; quantity: Prisma.Decimal }>;
  }): CustomerReturnSummary {
    return {
      id: customerReturn.id,
      returnNumber: customerReturn.returnNumber,
      status: customerReturn.status,
      reason: customerReturn.reason,
      createdAt: customerReturn.createdAt.toISOString(),
      items: customerReturn.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity.toString(),
      })),
    };
  }

  async createDraftOrder(
    organizationId: string,
    dto: CreateSalesOrderDto,
  ): Promise<SalesOrderResponse> {
    const productIds = dto.items.map((item) => item.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('A product can appear only once in an order.');
    }

    return this.prisma.$transaction(async (tx) => {
      const [customer, warehouse, products] = await Promise.all([
        tx.customer.findFirst({
          where: { id: dto.customerId, organizationId, status: 'ACTIVE' },
        }),
        tx.warehouse.findFirst({
          where: { id: dto.warehouseId, organizationId, isActive: true },
        }),
        tx.product.findMany({
          where: { organizationId, id: { in: productIds }, isActive: true },
        }),
      ]);

      if (!customer) {
        throw new NotFoundException('Customer not found or inactive.');
      }
      if (!warehouse) {
        throw new NotFoundException('Warehouse not found or inactive.');
      }
      if (products.length !== productIds.length) {
        throw new NotFoundException('One or more products were not found or inactive.');
      }

      const productsById = new Map(products.map((product) => [product.id, product]));
      let subtotal = new Prisma.Decimal(0);
      let taxTotal = new Prisma.Decimal(0);

      const items = dto.items.map((item) => {
        const product = productsById.get(item.productId)!;
        const quantity = new Prisma.Decimal(item.quantity);
        const unitPrice = product.salePrice;
        const lineSubtotal = unitPrice.mul(quantity).toDecimalPlaces(2);
        const taxRate = product.taxRate ?? new Prisma.Decimal(0);
        const lineTax = lineSubtotal.mul(taxRate).div(100).toDecimalPlaces(2);
        const lineTotal = lineSubtotal.add(lineTax).toDecimalPlaces(2);

        subtotal = subtotal.add(lineSubtotal);
        taxTotal = taxTotal.add(lineTax);

        return {
          productId: product.id,
          productSku: product.sku,
          productName: product.name,
          unit: product.unit,
          quantity,
          unitPrice,
          taxRate: product.taxRate,
          lineSubtotal,
          lineTax,
          lineTotal,
        };
      });

      const salesOrder = await tx.salesOrder.create({
        data: {
          organizationId,
          customerId: customer.id,
          warehouseId: warehouse.id,
          orderNumber: ['SO-', randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()].join(''),
          status: 'DRAFT',
          subtotal: subtotal.toDecimalPlaces(2),
          taxTotal: taxTotal.toDecimalPlaces(2),
          grandTotal: subtotal.add(taxTotal).toDecimalPlaces(2),
          notes: dto.notes,
          items: { create: items },
        },
        include: { items: true },
      });

      return this.toResponse(salesOrder);
    });
  }

  async confirmOrder(
    organizationId: string,
    orderId: string,
    actorUserId: string,
  ): Promise<SalesOrderResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "sales_orders"
        WHERE "id" = ${orderId}
          AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;

      if (lockedOrders.length === 0) {
        throw new NotFoundException('Sales order not found.');
      }

      const order = await tx.salesOrder.findFirst({
        where: { id: orderId, organizationId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Sales order not found.');
      }

      if (order.status !== 'DRAFT') {
        throw new BadRequestException(
          'Only draft sales orders can be confirmed.',
        );
      }

      for (const item of order.items) {
        await this.inventoryService.reserveStockWithinTransaction(
          tx,
          organizationId,
          {
            productId: item.productId,
            warehouseId: order.warehouseId,
            quantity: item.quantity,
            operation: 'RESERVE',
            reason: 'Reservation for sales order ' + order.orderNumber,
            referenceType: 'SALES_ORDER',
            referenceId: order.id,
          },
        );
      }

      const confirmedOrder = await tx.salesOrder.update({
        where: { id: order.id },
        data: { status: 'CONFIRMED' },
        include: { items: true },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'SALES_ORDER_CONFIRMED',
          entity: 'SalesOrder',
          entityId: confirmedOrder.id,
          before: { status: order.status },
          after: { status: confirmedOrder.status },
          metadata: {
            orderNumber: order.orderNumber,
            warehouseId: order.warehouseId,
            reservations: order.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity.toString(),
            })),
          },
        },
        tx,
      );

      return this.toResponse(confirmedOrder);
    });
  }
  async shipOrder(
    organizationId: string,
    orderId: string,
    actorUserId: string,
  ): Promise<SalesOrderResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "sales_orders"
        WHERE "id" = ${orderId}
          AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;

      if (lockedOrders.length === 0) {
        throw new NotFoundException('Sales order not found.');
      }

      const order = await tx.salesOrder.findFirst({
        where: { id: orderId, organizationId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Sales order not found.');
      }

      if (order.status !== 'CONFIRMED') {
        throw new BadRequestException(
          'Only confirmed sales orders can be shipped.',
        );
      }

      for (const item of order.items) {
        await this.inventoryService.shipStockWithinTransaction(
          tx,
          organizationId,
          {
            productId: item.productId,
            warehouseId: order.warehouseId,
            quantity: item.quantity,
            reason: 'Shipment for sales order ' + order.orderNumber,
            referenceType: 'SALES_ORDER',
            referenceId: order.id,
          },
        );
      }

      const shippedOrder = await tx.salesOrder.update({
        where: { id: order.id },
        data: { status: 'SHIPPED' },
        include: { items: true },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'SALES_ORDER_SHIPPED',
          entity: 'SalesOrder',
          entityId: shippedOrder.id,
          before: { status: order.status },
          after: { status: shippedOrder.status },
          metadata: {
            orderNumber: order.orderNumber,
            warehouseId: order.warehouseId,
            items: order.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity.toString(),
            })),
          },
        },
        tx,
      );

      return this.toResponse(shippedOrder);
    });
  }
  private toResponse(
    order: Prisma.SalesOrderGetPayload<{ include: { items: true } }>,
  ): SalesOrderResponse {
    return {
      id: order.id,
      organizationId: order.organizationId,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      warehouseId: order.warehouseId,
      status: order.status,
      subtotal: order.subtotal.toString(),
      taxTotal: order.taxTotal.toString(),
      grandTotal: order.grandTotal.toString(),
      notes: order.notes,
      items: order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productSku: item.productSku,
        productName: item.productName,
        unit: item.unit,
        quantity: item.quantity.toString(),
        unitPrice: item.unitPrice.toString(),
        taxRate: item.taxRate?.toString() ?? null,
        lineSubtotal: item.lineSubtotal.toString(),
        lineTax: item.lineTax.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
    };
  }
}

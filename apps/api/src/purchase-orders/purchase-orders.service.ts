import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { ListPurchaseOrdersQueryDto } from './dto/list-purchase-orders-query.dto';
import {
  PurchaseOrderDetailResponse,
  PurchaseOrderItemResponse,
  PurchaseOrderResponse,
} from './types/purchase-order-response.type';
import { PurchaseOrderListResponse } from './types/purchase-order-list-response.type';
import { ReturnHistoryQueryDto } from '../common/dto/return-history-query.dto';
import { SupplierReturnHistoryResponse, SupplierReturnSummary } from './types/purchase-order-response.type';

@Injectable()
export class PurchaseOrdersService {
  private readonly returnHistoryLimit = 5;
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async listOrders(
    organizationId: string,
    query: ListPurchaseOrdersQueryDto,
  ): Promise<PurchaseOrderListResponse> {
    const where: Prisma.PurchaseOrderWhereInput = {
      organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { orderNumber: { contains: query.search, mode: 'insensitive' } },
              {
                supplier: {
                  is: {
                    OR: [
                      { name: { contains: query.search, mode: 'insensitive' } },
                      { code: { contains: query.search, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [orders, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, code: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return {
      data: orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        supplier: order.supplier,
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

  async createDraftOrder(
    organizationId: string,
    dto: CreatePurchaseOrderDto,
  ): Promise<PurchaseOrderResponse> {
    const productIds = dto.items.map((item) => item.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('A product can appear only once in an order.');
    }

    return this.prisma.$transaction(async (tx) => {
      const [supplier, warehouse, products] = await Promise.all([
        tx.supplier.findFirst({
          where: { id: dto.supplierId, organizationId, status: 'ACTIVE' },
        }),
        tx.warehouse.findFirst({
          where: { id: dto.warehouseId, organizationId, isActive: true },
        }),
        tx.product.findMany({
          where: { organizationId, id: { in: productIds }, isActive: true },
        }),
      ]);

      if (!supplier) {
        throw new NotFoundException('Supplier not found or inactive.');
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
        const unitCost = new Prisma.Decimal(item.unitCost);
        const lineSubtotal = unitCost.mul(quantity).toDecimalPlaces(2);
        const taxRate = new Prisma.Decimal(item.taxRate ?? product.taxRate ?? 0);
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
          receivedQuantity: new Prisma.Decimal(0),
          unitCost,
          taxRate: item.taxRate === undefined ? product.taxRate : taxRate,
          lineSubtotal,
          lineTax,
          lineTotal,
        };
      });

      const purchaseOrder = await tx.purchaseOrder.create({
        data: {
          organizationId,
          supplierId: supplier.id,
          warehouseId: warehouse.id,
          orderNumber: `PO-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
          status: 'DRAFT',
          subtotal: subtotal.toDecimalPlaces(2),
          taxTotal: taxTotal.toDecimalPlaces(2),
          grandTotal: subtotal.add(taxTotal).toDecimalPlaces(2),
          notes: dto.notes,
          items: { create: items },
        },
        include: { items: true },
      });

      return this.toResponse(purchaseOrder);
    });
  }

  async getOrder(
    organizationId: string,
    orderId: string,
  ): Promise<PurchaseOrderDetailResponse> {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id: orderId, organizationId },
      include: {
        items: true,
        supplier: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        supplierInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            supplierInvoiceNumber: true,
            status: true,
            grandTotal: true,
            issuedAt: true,
          },
        },
        supplierReturns: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: this.returnHistoryLimit,
          include: { items: { select: { purchaseOrderItemId: true, quantity: true } } },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Purchase order not found.');
    }

    const returnWhere = { organizationId, purchaseOrderId: orderId };
    const [supplierReturnCount, returnedQuantities] = await Promise.all([
      this.prisma.supplierReturn.count({ where: returnWhere }),
      this.prisma.supplierReturnItem.groupBy({
        by: ['purchaseOrderItemId'],
        where: { supplierReturn: { is: { ...returnWhere, status: 'COMPLETED' } } },
        _sum: { quantity: true },
      }),
    ]);

    return {
      ...this.toResponse(order),
      supplier: order.supplier,
      warehouse: order.warehouse,
      supplierInvoice: order.supplierInvoice
        ? {
            ...order.supplierInvoice,
            grandTotal: order.supplierInvoice.grandTotal.toString(),
            issuedAt: order.supplierInvoice.issuedAt.toISOString(),
          }
        : null,
      supplierReturnCount,
      returnedQuantities: returnedQuantities.map((item) => ({
        purchaseOrderItemId: item.purchaseOrderItemId,
        quantity: (item._sum.quantity ?? new Prisma.Decimal(0)).toString(),
      })),
      supplierReturns: order.supplierReturns.map((supplierReturn) => this.toReturnSummary(supplierReturn)),
    };
  }

  async listReturns(
    organizationId: string,
    orderId: string,
    query: ReturnHistoryQueryDto,
  ): Promise<SupplierReturnHistoryResponse> {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id: orderId, organizationId },
      select: { id: true },
    });
    if (!order) throw new NotFoundException('Purchase order not found.');

    const where = { organizationId, purchaseOrderId: orderId };
    const [returns, total] = await Promise.all([
      this.prisma.supplierReturn.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * this.returnHistoryLimit,
        take: this.returnHistoryLimit,
        include: { items: { select: { purchaseOrderItemId: true, quantity: true } } },
      }),
      this.prisma.supplierReturn.count({ where }),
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

  private toReturnSummary(supplierReturn: {
    id: string;
    returnNumber: string;
    status: string;
    reason: string | null;
    createdAt: Date;
    items: Array<{ purchaseOrderItemId: string; quantity: Prisma.Decimal }>;
  }): SupplierReturnSummary {
    return {
      id: supplierReturn.id,
      returnNumber: supplierReturn.returnNumber,
      status: supplierReturn.status,
      reason: supplierReturn.reason,
      createdAt: supplierReturn.createdAt.toISOString(),
      items: supplierReturn.items.map((item) => ({
        purchaseOrderItemId: item.purchaseOrderItemId,
        quantity: item.quantity.toString(),
      })),
    };
  }

  async approveOrder(
    organizationId: string,
    orderId: string,
    actorUserId: string,
  ): Promise<PurchaseOrderResponse> {
    return this.prisma.$transaction(async (tx) => {
      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "purchase_orders"
        WHERE "id" = ${orderId}
          AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;

      if (lockedOrders.length === 0) {
        throw new NotFoundException('Purchase order not found.');
      }

      const order = await tx.purchaseOrder.findFirst({
        where: { id: orderId, organizationId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Purchase order not found.');
      }
      if (order.status !== 'DRAFT') {
        throw new BadRequestException(
          'Only draft purchase orders can be approved.',
        );
      }

      const approvedOrder = await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { status: 'APPROVED' },
        include: { items: true },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'PURCHASE_ORDER_APPROVED',
          entity: 'PurchaseOrder',
          entityId: approvedOrder.id,
          before: { status: order.status },
          after: { status: approvedOrder.status },
        },
        tx,
      );

      return this.toResponse(approvedOrder);
    });
  }

  private toResponse(
    order: Prisma.PurchaseOrderGetPayload<{ include: { items: true } }>,
  ): PurchaseOrderResponse {
    return {
      id: order.id,
      organizationId: order.organizationId,
      orderNumber: order.orderNumber,
      supplierId: order.supplierId,
      warehouseId: order.warehouseId,
      status: order.status,
      subtotal: order.subtotal.toString(),
      taxTotal: order.taxTotal.toString(),
      grandTotal: order.grandTotal.toString(),
      notes: order.notes,
      items: order.items.map(
        (item): PurchaseOrderItemResponse => ({
          id: item.id,
          productId: item.productId,
          productSku: item.productSku,
          productName: item.productName,
          unit: item.unit,
          quantity: item.quantity.toString(),
          receivedQuantity: item.receivedQuantity.toString(),
          unitCost: item.unitCost.toString(),
          taxRate: item.taxRate?.toString() ?? null,
          lineSubtotal: item.lineSubtotal.toString(),
          lineTax: item.lineTax.toString(),
          lineTotal: item.lineTotal.toString(),
        }),
      ),
    };
  }
}

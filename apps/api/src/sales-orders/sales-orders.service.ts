import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { SalesOrderResponse } from './types/sales-order-response.type';

@Injectable()
export class SalesOrdersService {
  constructor(private readonly prisma: PrismaService) {}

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
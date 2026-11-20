import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { CreateSupplierInvoiceDto } from './dto/create-supplier-invoice.dto';
import { SupplierInvoiceResponse } from './types/supplier-invoice-response.type';

@Injectable()
export class SupplierInvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async createFromPurchaseOrder(
    organizationId: string,
    purchaseOrderId: string,
    dto: CreateSupplierInvoiceDto,
  ): Promise<SupplierInvoiceResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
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
          include: { items: true, supplierInvoice: true },
        });

        if (!order) {
          throw new NotFoundException('Purchase order not found.');
        }
        if (order.status !== 'RECEIVED') {
          throw new BadRequestException(
            'Only fully received purchase orders can be invoiced.',
          );
        }
        if (order.supplierInvoice) {
          throw new ConflictException(
            'An invoice already exists for this purchase order.',
          );
        }

        const invoice = await tx.supplierInvoice.create({
          data: {
            organizationId,
            purchaseOrderId: order.id,
            supplierId: order.supplierId,
            invoiceNumber: `SINV-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
            supplierInvoiceNumber: dto.supplierInvoiceNumber,
            status: 'ISSUED',
            subtotal: order.subtotal,
            taxTotal: order.taxTotal,
            grandTotal: order.grandTotal,
            items: {
              create: order.items.map((item) => ({
                productId: item.productId,
                productSku: item.productSku,
                productName: item.productName,
                unit: item.unit,
                quantity: item.quantity,
                unitCost: item.unitCost,
                taxRate: item.taxRate,
                lineSubtotal: item.lineSubtotal,
                lineTax: item.lineTax,
                lineTotal: item.lineTotal,
              })),
            },
          },
          include: { items: true },
        });

        return this.toResponse(invoice);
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
        throw new ConflictException(
          'An invoice already exists for this purchase order.',
        );
      }
      throw error;
    }
  }

  private toResponse(
    invoice: Prisma.SupplierInvoiceGetPayload<{ include: { items: true } }>,
  ): SupplierInvoiceResponse {
    return {
      id: invoice.id,
      organizationId: invoice.organizationId,
      purchaseOrderId: invoice.purchaseOrderId,
      supplierId: invoice.supplierId,
      invoiceNumber: invoice.invoiceNumber,
      supplierInvoiceNumber: invoice.supplierInvoiceNumber,
      status: invoice.status,
      subtotal: invoice.subtotal.toString(),
      taxTotal: invoice.taxTotal.toString(),
      grandTotal: invoice.grandTotal.toString(),
      issuedAt: invoice.issuedAt.toISOString(),
      items: invoice.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productSku: item.productSku,
        productName: item.productName,
        unit: item.unit,
        quantity: item.quantity.toString(),
        unitCost: item.unitCost.toString(),
        taxRate: item.taxRate?.toString() ?? null,
        lineSubtotal: item.lineSubtotal.toString(),
        lineTax: item.lineTax.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
    };
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }
}

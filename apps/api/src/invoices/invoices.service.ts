import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { InvoiceResponse } from './types/invoice-response.type';

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async createFromSalesOrder(
    organizationId: string,
    salesOrderId: string,
  ): Promise<InvoiceResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await tx.salesOrder.findFirst({
          where: { id: salesOrderId, organizationId },
          include: { items: true, invoice: true },
        });

        if (!order) {
          throw new NotFoundException('Sales order not found.');
        }
        if (order.status !== 'SHIPPED') {
          throw new BadRequestException(
            'Only shipped sales orders can be invoiced.',
          );
        }
        if (order.invoice) {
          throw new ConflictException(
            'An invoice already exists for this sales order.',
          );
        }

        const invoice = await tx.invoice.create({
          data: {
            organizationId,
            salesOrderId: order.id,
            invoiceNumber: [
              'INV-',
              randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(),
            ].join(''),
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
                unitPrice: item.unitPrice,
                taxRate: item.taxRate,
                lineSubtotal: item.lineSubtotal,
                lineTax: item.lineTax,
                lineTotal: item.lineTotal,
              })),
            },
          },
          include: { items: true },
        });

        await tx.salesOrder.update({
          where: { id: order.id },
          data: { status: 'INVOICED' },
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
          'An invoice already exists for this sales order.',
        );
      }
      throw error;
    }
  }

  private toResponse(
    invoice: Prisma.InvoiceGetPayload<{ include: { items: true } }>,
  ): InvoiceResponse {
    return {
      id: invoice.id,
      organizationId: invoice.organizationId,
      salesOrderId: invoice.salesOrderId,
      invoiceNumber: invoice.invoiceNumber,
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
        unitPrice: item.unitPrice.toString(),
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
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    );
  }
}
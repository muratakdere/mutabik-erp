import { Injectable } from '@nestjs/common';
import { Prisma, PurchaseOrderStatus, SalesOrderStatus } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { DashboardSummaryQueryDto } from './dto/dashboard-summary-query.dto';
import { DashboardSummaryResponse } from './types/dashboard-summary-response.type';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(
    organizationId: string,
    query: DashboardSummaryQueryDto,
  ): Promise<DashboardSummaryResponse> {
    const invoiceWhere: Prisma.InvoiceWhereInput = {
      organizationId,
      status: 'ISSUED',
      ...(query.from || query.to
        ? {
            issuedAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const salesOrderWhere: Prisma.SalesOrderWhereInput = {
      organizationId,
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const purchaseOrderWhere: Prisma.PurchaseOrderWhereInput = {
      organizationId,
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [revenue, salesOrders, purchaseOrders] = await Promise.all([
      this.prisma.invoice.aggregate({
        where: invoiceWhere,
        _sum: { grandTotal: true },
      }),
      this.prisma.salesOrder.groupBy({
        by: ['status'],
        where: salesOrderWhere,
        _count: { _all: true },
      }),
      this.prisma.purchaseOrder.groupBy({
        by: ['status'],
        where: purchaseOrderWhere,
        _count: { _all: true },
      }),
    ]);

    const salesCounts = this.countByStatus(salesOrders);
    const purchaseCounts = this.countByStatus(purchaseOrders);

    return {
      revenue: {
        amount: (revenue._sum.grandTotal ?? new Prisma.Decimal(0)).toString(),
        currency: 'TRY',
      },
      salesOrders: {
        total: this.totalCount(salesCounts),
        draft: salesCounts.DRAFT ?? 0,
        confirmed: salesCounts.CONFIRMED ?? 0,
        shipped: salesCounts.SHIPPED ?? 0,
        invoiced: salesCounts.INVOICED ?? 0,
        cancelled: salesCounts.CANCELLED ?? 0,
      },
      purchaseOrders: {
        total: this.totalCount(purchaseCounts),
        draft: purchaseCounts.DRAFT ?? 0,
        approved: purchaseCounts.APPROVED ?? 0,
        partiallyReceived: purchaseCounts.PARTIALLY_RECEIVED ?? 0,
        received: purchaseCounts.RECEIVED ?? 0,
        cancelled: purchaseCounts.CANCELLED ?? 0,
      },
    };
  }

  private countByStatus(
    rows: Array<{ status: string; _count: { _all: number } }>,
  ): Record<string, number> {
    return Object.fromEntries(
      rows.map((row) => [row.status, row._count._all]),
    );
  }

  private totalCount(counts: Record<string, number>): number {
    return Object.values(counts).reduce((total, count) => total + count, 0);
  }
}

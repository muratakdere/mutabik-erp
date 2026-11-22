import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

    const [revenue, salesOrders, purchaseOrders, inventory] = await Promise.all([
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
      this.prisma.$queryRaw<
        Array<{
          estimatedValue: Prisma.Decimal;
          productCount: bigint;
          lowStockCount: bigint;
        }>
      >`
        SELECT
          COALESCE(SUM(ib."onHand" * p."purchasePrice"), 0) AS "estimatedValue",
          COUNT(DISTINCT ib."productId") AS "productCount",
          COUNT(
            DISTINCT CASE
              WHEN p."reorderPoint" > 0
               AND ib."onHand" - ib."reserved" < p."reorderPoint"
              THEN ib."productId"
            END
          ) AS "lowStockCount"
        FROM "inventory_balances" ib
        INNER JOIN "products" p
          ON p."id" = ib."productId"
         AND p."organizationId" = ib."organizationId"
        WHERE ib."organizationId" = ${organizationId}
      `,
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
      inventory: {
        estimatedValue: (inventory[0]?.estimatedValue ?? new Prisma.Decimal(0)).toString(),
        productCount: Number(inventory[0]?.productCount ?? 0),
        lowStockCount: Number(inventory[0]?.lowStockCount ?? 0),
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

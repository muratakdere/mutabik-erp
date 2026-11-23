import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { TopProductsQueryDto } from './dto/top-products-query.dto';
import { RevenueByPeriodQueryDto } from './dto/revenue-by-period-query.dto';
import { RevenueByPeriodResponse } from './types/revenue-by-period-response.type';
import { TopProductsResponse } from './types/top-products-response.type';
import { SalesByCustomerQueryDto } from './dto/sales-by-customer-query.dto';
import { SalesByCustomerResponse } from './types/sales-by-customer-response.type';

type TopProductRow = {
  productId: string;
  sku: string;
  name: string;
  soldQuantity: Prisma.Decimal;
  revenue: Prisma.Decimal;
};

type SalesByCustomerRow = {
  customerId: string;
  code: string;
  name: string;
  salesCount: bigint;
  soldQuantity: Prisma.Decimal;
  revenue: Prisma.Decimal;
};

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async listTopProducts(
    organizationId: string,
    query: TopProductsQueryDto,
  ): Promise<TopProductsResponse> {
    const dateFilter = Prisma.sql`
      ${query.from ? Prisma.sql`AND i."issuedAt" >= ${new Date(query.from)}` : Prisma.empty}
      ${query.to ? Prisma.sql`AND i."issuedAt" <= ${new Date(query.to)}` : Prisma.empty}
    `;
    const orderBy =
      query.sortBy === 'revenue'
        ? Prisma.sql`"revenue" DESC`
        : Prisma.sql`"soldQuantity" DESC`;

    const rows = await this.prisma.$queryRaw<TopProductRow[]>(Prisma.sql`
      SELECT
        ii."productId" AS "productId",
        ii."productSku" AS "sku",
        ii."productName" AS "name",
        SUM(ii."quantity") AS "soldQuantity",
        SUM(ii."lineTotal") AS "revenue"
      FROM "invoice_items" ii
      INNER JOIN "invoices" i ON i."id" = ii."invoiceId"
      WHERE i."organizationId" = ${organizationId}
        AND i."status" = 'ISSUED'
        ${dateFilter}
      GROUP BY ii."productId", ii."productSku", ii."productName"
      ORDER BY ${orderBy}
      LIMIT ${query.limit}
    `);

    return {
      data: rows.map((row) => ({
        productId: row.productId,
        sku: row.sku,
        name: row.name,
        soldQuantity: row.soldQuantity.toString(),
        revenue: row.revenue.toString(),
      })),
      meta: {
        limit: query.limit,
        sortBy: query.sortBy,
        from: query.from ?? null,
        to: query.to ?? null,
      },
    };
  }

  async revenueByPeriod(
    organizationId: string,
    query: RevenueByPeriodQueryDto,
  ): Promise<RevenueByPeriodResponse> {
    const groupBy =
      query.groupBy === 'month'
        ? Prisma.sql`'month'`
        : Prisma.sql`'day'`;

    const rows = await this.prisma.$queryRaw<
      Array<{ period: Date; revenue: Prisma.Decimal }>
    >(Prisma.sql`
      SELECT
        DATE_TRUNC(${groupBy}, i."issuedAt") AS "period",
        SUM(i."grandTotal") AS "revenue"
      FROM "invoices" i
      WHERE i."organizationId" = ${organizationId}
        AND i."status" = 'ISSUED'
        AND i."issuedAt" >= ${new Date(query.from)}
        AND i."issuedAt" <= ${new Date(query.to)}
      GROUP BY DATE_TRUNC(${groupBy}, i."issuedAt")
      ORDER BY "period" ASC
    `);

    return {
      data: rows.map((row) => ({
        period: row.period.toISOString(),
        revenue: row.revenue.toString(),
      })),
      meta: {
        from: query.from,
        to: query.to,
        groupBy: query.groupBy,
      },
    };
  }

  async salesByCustomer(
    organizationId: string,
    query: SalesByCustomerQueryDto,
  ): Promise<SalesByCustomerResponse> {
    const dateFilter = Prisma.sql`
      ${query.from ? Prisma.sql`AND i."issuedAt" >= ${new Date(query.from)}` : Prisma.empty}
      ${query.to ? Prisma.sql`AND i."issuedAt" <= ${new Date(query.to)}` : Prisma.empty}
    `;
    const orderBy =
      query.sortBy === 'quantity'
        ? Prisma.sql`"soldQuantity" DESC`
        : Prisma.sql`"revenue" DESC`;

    const rows = await this.prisma.$queryRaw<SalesByCustomerRow[]>(Prisma.sql`
      WITH issued_invoices AS (
        SELECT
          i."id",
          so."customerId",
          i."grandTotal"
        FROM "invoices" i
        INNER JOIN "sales_orders" so ON so."id" = i."salesOrderId"
        WHERE i."organizationId" = ${organizationId}
          AND i."status" = 'ISSUED'
          ${dateFilter}
      ),
      revenue_by_customer AS (
        SELECT
          "customerId",
          COUNT(*)::int AS "salesCount",
          SUM("grandTotal") AS "revenue"
        FROM issued_invoices
        GROUP BY "customerId"
      ),
      quantity_by_customer AS (
        SELECT
          ii."customerId",
          SUM(item."quantity") AS "soldQuantity"
        FROM issued_invoices ii
        INNER JOIN "invoice_items" item ON item."invoiceId" = ii."id"
        GROUP BY ii."customerId"
      )
      SELECT
        c."id" AS "customerId",
        c."code",
        c."name",
        r."salesCount",
        COALESCE(q."soldQuantity", 0) AS "soldQuantity",
        r."revenue"
      FROM revenue_by_customer r
      INNER JOIN "customers" c ON c."id" = r."customerId"
      LEFT JOIN quantity_by_customer q ON q."customerId" = r."customerId"
      WHERE c."organizationId" = ${organizationId}
      ORDER BY ${orderBy}
      LIMIT ${query.limit}
    `);

    return {
      data: rows.map((row) => ({
        customerId: row.customerId,
        code: row.code,
        name: row.name,
        salesCount: Number(row.salesCount),
        soldQuantity: row.soldQuantity.toString(),
        revenue: row.revenue.toString(),
      })),
      meta: {
        limit: query.limit,
        sortBy: query.sortBy,
        from: query.from ?? null,
        to: query.to ?? null,
      },
    };
  }
}

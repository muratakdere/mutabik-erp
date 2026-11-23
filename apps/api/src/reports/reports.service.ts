import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { TopProductsQueryDto } from './dto/top-products-query.dto';
import { TopProductsResponse } from './types/top-products-response.type';

type TopProductRow = {
  productId: string;
  sku: string;
  name: string;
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
}

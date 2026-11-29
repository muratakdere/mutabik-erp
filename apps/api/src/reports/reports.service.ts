import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { TopProductsQueryDto } from './dto/top-products-query.dto';
import { RevenueByPeriodQueryDto } from './dto/revenue-by-period-query.dto';
import { RevenueByPeriodResponse } from './types/revenue-by-period-response.type';
import { TopProductsResponse } from './types/top-products-response.type';
import { SalesByCustomerQueryDto } from './dto/sales-by-customer-query.dto';
import { SalesByCustomerResponse } from './types/sales-by-customer-response.type';
import { PurchasesBySupplierQueryDto } from './dto/purchases-by-supplier-query.dto';
import { PurchasesBySupplierResponse } from './types/purchases-by-supplier-response.type';
import { InventoryValuationQueryDto } from './dto/inventory-valuation-query.dto';
import { InventoryValuationResponse } from './types/inventory-valuation-response.type';
import { LowStockQueryDto } from './dto/low-stock-query.dto';
import { LowStockResponse } from './types/low-stock-response.type';
import { RevenuePeriodInvoicesQueryDto } from './dto/revenue-period-invoices-query.dto';
import { RevenuePeriodInvoicesResponse } from './types/revenue-period-invoices-response.type';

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

type PurchasesBySupplierRow = {
  supplierId: string;
  code: string;
  name: string;
  invoiceCount: bigint;
  purchasedQuantity: Prisma.Decimal;
  cost: Prisma.Decimal;
};

type InventoryValuationRow = {
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  onHand: Prisma.Decimal;
  reserved: Prisma.Decimal;
  available: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  onHandValue: Prisma.Decimal;
  availableValue: Prisma.Decimal;
  total: bigint;
  totalOnHandValue: Prisma.Decimal;
  totalAvailableValue: Prisma.Decimal;
};

type LowStockRow = {
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  onHand: Prisma.Decimal;
  reserved: Prisma.Decimal;
  available: Prisma.Decimal;
  reorderPoint: Prisma.Decimal;
  shortage: Prisma.Decimal;
  total: bigint;
};

type RevenuePeriodInvoiceRow = {
  invoiceId: string;
  invoiceNumber: string;
  issuedAt: Date;
  customerName: string;
  salesOrderId: string;
  salesOrderNumber: string;
  grandTotal: Prisma.Decimal;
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
    const from = new Date(query.from);
    const to = new Date(query.to);
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('The report start date must be before or equal to the end date.');
    }

    const groupBy =
      query.groupBy === 'month'
        ? Prisma.sql`'month'`
        : Prisma.sql`'day'`;

    const rows = await this.prisma.$queryRaw<
      Array<{
        period: Date | null;
        revenue: Prisma.Decimal | null;
        invoiceCount: number | null;
        totalRevenue: Prisma.Decimal;
        totalInvoiceCount: number;
      }>
    >(Prisma.sql`
      WITH filtered_invoices AS (
        SELECT
          DATE_TRUNC(${groupBy}, i."issuedAt" AT TIME ZONE 'Europe/Istanbul')
            AT TIME ZONE 'UTC' AS "period",
          i."grandTotal"
        FROM "invoices" i
        WHERE i."organizationId" = ${organizationId}
          AND i."status" = 'ISSUED'
          AND i."issuedAt" >= ${new Date(query.from)}
          AND i."issuedAt" <= ${new Date(query.to)}
      ),
      period_totals AS (
        SELECT
          "period",
          SUM("grandTotal") AS "revenue",
          COUNT(*)::int AS "invoiceCount"
        FROM filtered_invoices
        GROUP BY "period"
      ),
      report_summary AS (
        SELECT
          COALESCE(SUM("grandTotal"), 0::numeric) AS "totalRevenue",
          COUNT(*)::int AS "totalInvoiceCount"
        FROM filtered_invoices
      )
      SELECT
        period_totals."period",
        period_totals."revenue",
        period_totals."invoiceCount",
        report_summary."totalRevenue",
        report_summary."totalInvoiceCount"
      FROM report_summary
      LEFT JOIN period_totals ON TRUE
      ORDER BY period_totals."period" ASC
    `);

    return {
      data: rows.flatMap((row) => row.period && row.revenue !== null
        ? [{
            period: row.period.toISOString(),
            revenue: row.revenue.toString(),
            invoiceCount: row.invoiceCount ?? 0,
          }]
        : []),
      summary: {
        totalRevenue: rows[0]?.totalRevenue.toString() ?? '0',
        invoiceCount: rows[0]?.totalInvoiceCount ?? 0,
      },
      meta: {
        from: query.from,
        to: query.to,
        groupBy: query.groupBy,
      },
    };
  }

  async revenuePeriodInvoices(
    organizationId: string,
    query: RevenuePeriodInvoicesQueryDto,
  ): Promise<RevenuePeriodInvoicesResponse> {
    const from = new Date(query.from);
    const to = new Date(query.to);
    const period = new Date(query.period);
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('The report start date must be before or equal to the end date.');
    }
    if (Number.isNaN(period.getTime())) {
      throw new BadRequestException('The report period must be a valid date.');
    }

    const groupBy = query.groupBy === 'month'
      ? Prisma.sql`'month'`
      : Prisma.sql`'day'`;
    const bucket = Prisma.sql`
      DATE_TRUNC(${groupBy}, i."issuedAt" AT TIME ZONE 'Europe/Istanbul')
        AT TIME ZONE 'UTC'
    `;
    const filters = Prisma.sql`
      i."organizationId" = ${organizationId}
      AND i."status" = 'ISSUED'
      AND i."issuedAt" >= ${from}
      AND i."issuedAt" <= ${to}
      AND ${bucket} = ${period}
    `;
    const offset = (query.page - 1) * query.limit;

    const [countRows, rows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS "total"
        FROM "invoices" i
        INNER JOIN "sales_orders" so
          ON so."id" = i."salesOrderId"
         AND so."organizationId" = ${organizationId}
        INNER JOIN "customers" c
          ON c."id" = so."customerId"
         AND c."organizationId" = ${organizationId}
        WHERE ${filters}
      `),
      this.prisma.$queryRaw<RevenuePeriodInvoiceRow[]>(Prisma.sql`
        SELECT
          i."id" AS "invoiceId",
          i."invoiceNumber",
          i."issuedAt",
          c."name" AS "customerName",
          so."id" AS "salesOrderId",
          so."orderNumber" AS "salesOrderNumber",
          i."grandTotal"
        FROM "invoices" i
        INNER JOIN "sales_orders" so
          ON so."id" = i."salesOrderId"
         AND so."organizationId" = ${organizationId}
        INNER JOIN "customers" c
          ON c."id" = so."customerId"
         AND c."organizationId" = ${organizationId}
        WHERE ${filters}
        ORDER BY i."issuedAt" DESC, i."id" DESC
        OFFSET ${offset}
        LIMIT ${query.limit}
      `),
    ]);

    const total = countRows[0]?.total ?? 0;
    return {
      data: rows.map((row) => ({
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        issuedAt: row.issuedAt.toISOString(),
        customerName: row.customerName,
        salesOrderId: row.salesOrderId,
        salesOrderNumber: row.salesOrderNumber,
        grandTotal: row.grandTotal.toString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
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

  async purchasesBySupplier(
    organizationId: string,
    query: PurchasesBySupplierQueryDto,
  ): Promise<PurchasesBySupplierResponse> {
    const dateFilter = Prisma.sql`
      ${query.from ? Prisma.sql`AND si."issuedAt" >= ${new Date(query.from)}` : Prisma.empty}
      ${query.to ? Prisma.sql`AND si."issuedAt" <= ${new Date(query.to)}` : Prisma.empty}
    `;
    const orderBy =
      query.sortBy === 'quantity'
        ? Prisma.sql`"purchasedQuantity" DESC`
        : Prisma.sql`"cost" DESC`;

    const rows = await this.prisma.$queryRaw<PurchasesBySupplierRow[]>(Prisma.sql`
      WITH issued_invoices AS (
        SELECT
          si."id",
          si."supplierId",
          si."grandTotal"
        FROM "supplier_invoices" si
        WHERE si."organizationId" = ${organizationId}
          AND si."status" = 'ISSUED'
          ${dateFilter}
      ),
      cost_by_supplier AS (
        SELECT
          "supplierId",
          COUNT(*)::int AS "invoiceCount",
          SUM("grandTotal") AS "cost"
        FROM issued_invoices
        GROUP BY "supplierId"
      ),
      quantity_by_supplier AS (
        SELECT
          ii."supplierId",
          SUM(item."quantity") AS "purchasedQuantity"
        FROM issued_invoices ii
        INNER JOIN "supplier_invoice_items" item
          ON item."supplierInvoiceId" = ii."id"
        GROUP BY ii."supplierId"
      )
      SELECT
        s."id" AS "supplierId",
        s."code",
        s."name",
        c."invoiceCount",
        COALESCE(q."purchasedQuantity", 0) AS "purchasedQuantity",
        c."cost"
      FROM cost_by_supplier c
      INNER JOIN "suppliers" s ON s."id" = c."supplierId"
      LEFT JOIN quantity_by_supplier q ON q."supplierId" = c."supplierId"
      WHERE s."organizationId" = ${organizationId}
      ORDER BY ${orderBy}
      LIMIT ${query.limit}
    `);

    return {
      data: rows.map((row) => ({
        supplierId: row.supplierId,
        code: row.code,
        name: row.name,
        invoiceCount: Number(row.invoiceCount),
        purchasedQuantity: row.purchasedQuantity.toString(),
        cost: row.cost.toString(),
      })),
      meta: {
        limit: query.limit,
        sortBy: query.sortBy,
        from: query.from ?? null,
        to: query.to ?? null,
      },
    };
  }

  async inventoryValuation(
    organizationId: string,
    query: InventoryValuationQueryDto,
  ): Promise<InventoryValuationResponse> {
    const offset = (query.page - 1) * query.limit;
    const warehouseFilter = query.warehouseId
      ? Prisma.sql`AND ib."warehouseId" = ${query.warehouseId}`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<InventoryValuationRow[]>(Prisma.sql`
      WITH valuation AS (
        SELECT
          p."id" AS "productId",
          p."sku",
          p."name" AS "productName",
          w."id" AS "warehouseId",
          w."code" AS "warehouseCode",
          w."name" AS "warehouseName",
          ib."onHand",
          ib."reserved",
          ib."onHand" - ib."reserved" AS "available",
          p."purchasePrice" AS "unitCost",
          ib."onHand" * p."purchasePrice" AS "onHandValue",
          (ib."onHand" - ib."reserved") * p."purchasePrice" AS "availableValue"
        FROM "inventory_balances" ib
        INNER JOIN "products" p
          ON p."id" = ib."productId"
         AND p."organizationId" = ib."organizationId"
        INNER JOIN "warehouses" w
          ON w."id" = ib."warehouseId"
         AND w."organizationId" = ib."organizationId"
        WHERE ib."organizationId" = ${organizationId}
          ${warehouseFilter}
      )
      SELECT
        valuation.*,
        COUNT(*) OVER() AS "total",
        COALESCE(SUM("onHandValue") OVER(), 0) AS "totalOnHandValue",
        COALESCE(SUM("availableValue") OVER(), 0) AS "totalAvailableValue"
      FROM valuation
      ORDER BY "productName" ASC, "warehouseName" ASC
      OFFSET ${offset}
      LIMIT ${query.limit}
    `);

    const total = Number(rows[0]?.total ?? 0);
    return {
      data: rows.map((row) => ({
        productId: row.productId,
        sku: row.sku,
        productName: row.productName,
        warehouseId: row.warehouseId,
        warehouseCode: row.warehouseCode,
        warehouseName: row.warehouseName,
        onHand: row.onHand.toString(),
        reserved: row.reserved.toString(),
        available: row.available.toString(),
        unitCost: row.unitCost.toString(),
        onHandValue: row.onHandValue.toString(),
        availableValue: row.availableValue.toString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
        totalOnHandValue: rows[0]?.totalOnHandValue.toString() ?? '0',
        totalAvailableValue: rows[0]?.totalAvailableValue.toString() ?? '0',
      },
    };
  }

  async lowStock(
    organizationId: string,
    query: LowStockQueryDto,
  ): Promise<LowStockResponse> {
    const offset = (query.page - 1) * query.limit;
    const warehouseFilter = query.warehouseId
      ? Prisma.sql`AND ib."warehouseId" = ${query.warehouseId}`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<LowStockRow[]>(Prisma.sql`
      WITH low_stock AS (
        SELECT
          p."id" AS "productId",
          p."sku",
          p."name" AS "productName",
          w."id" AS "warehouseId",
          w."code" AS "warehouseCode",
          w."name" AS "warehouseName",
          ib."onHand",
          ib."reserved",
          ib."onHand" - ib."reserved" AS "available",
          p."reorderPoint",
          p."reorderPoint" - (ib."onHand" - ib."reserved") AS "shortage"
        FROM "inventory_balances" ib
        INNER JOIN "products" p
          ON p."id" = ib."productId"
         AND p."organizationId" = ib."organizationId"
        INNER JOIN "warehouses" w
          ON w."id" = ib."warehouseId"
         AND w."organizationId" = ib."organizationId"
        WHERE ib."organizationId" = ${organizationId}
          AND p."reorderPoint" > 0
          AND ib."onHand" - ib."reserved" < p."reorderPoint"
          ${warehouseFilter}
      )
      SELECT
        low_stock.*,
        COUNT(*) OVER() AS "total"
      FROM low_stock
      ORDER BY "shortage" DESC, "productName" ASC
      OFFSET ${offset}
      LIMIT ${query.limit}
    `);

    const total = Number(rows[0]?.total ?? 0);
    return {
      data: rows.map((row) => ({
        productId: row.productId,
        sku: row.sku,
        productName: row.productName,
        warehouseId: row.warehouseId,
        warehouseCode: row.warehouseCode,
        warehouseName: row.warehouseName,
        onHand: row.onHand.toString(),
        reserved: row.reserved.toString(),
        available: row.available.toString(),
        reorderPoint: row.reorderPoint.toString(),
        shortage: row.shortage.toString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }
}

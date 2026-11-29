import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { TopProductsQueryDto } from './dto/top-products-query.dto';
import { RevenueByPeriodQueryDto } from './dto/revenue-by-period-query.dto';
import { RevenuePeriodInvoicesQueryDto } from './dto/revenue-period-invoices-query.dto';
import { ReportsService } from './reports.service';
import { SalesByCustomerQueryDto } from './dto/sales-by-customer-query.dto';
import { PurchasesBySupplierQueryDto } from './dto/purchases-by-supplier-query.dto';
import { InventoryValuationQueryDto } from './dto/inventory-valuation-query.dto';
import { LowStockQueryDto } from './dto/low-stock-query.dto';

describe('ReportsService', () => {
  it('aggregates issued invoice items by product within the tenant', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          productId: 'product_1',
          sku: 'SKU-001',
          name: 'Kalem',
          soldQuantity: new Prisma.Decimal('45'),
          revenue: new Prisma.Decimal('450.00'),
        },
      ]),
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);
    const query = Object.assign(new TopProductsQueryDto(), {
      limit: 5,
      sortBy: 'revenue' as const,
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
    });

    await expect(service.listTopProducts('org_1', query)).resolves.toEqual({
      data: [
        {
          productId: 'product_1',
          sku: 'SKU-001',
          name: 'Kalem',
          soldQuantity: '45',
          revenue: '450',
        },
      ],
      meta: {
        limit: 5,
        sortBy: 'revenue',
        from: '2026-01-01T00:00:00.000Z',
        to: '2026-01-31T23:59:59.999Z',
      },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('groups issued invoice revenue by period within the tenant', async () => {
    const queryRaw = jest.fn().mockResolvedValue([
        {
          period: new Date('2026-01-01T00:00:00.000Z'),
          revenue: new Prisma.Decimal('1500.00'),
          invoiceCount: 2,
          totalRevenue: new Prisma.Decimal('1500.00'),
          totalInvoiceCount: 2,
        },
      ]);
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    const service = new ReportsService(prisma);
    const query = Object.assign(new RevenueByPeriodQueryDto(), {
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
      groupBy: 'day' as const,
    });

    await expect(service.revenueByPeriod('org_1', query)).resolves.toEqual({
      data: [
        {
          period: '2026-01-01T00:00:00.000Z',
          revenue: '1500',
          invoiceCount: 2,
        },
      ],
      summary: { totalRevenue: '1500', invoiceCount: 2 },
      meta: {
        from: '2026-01-01T00:00:00.000Z',
        to: '2026-01-31T23:59:59.999Z',
        groupBy: 'day',
      },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const sql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(sql.sql).toContain("AT TIME ZONE 'Europe/Istanbul'");
    expect(sql.sql).toContain("AT TIME ZONE 'UTC'");
  });

  it('returns zero totals and no periods when there are no issued invoices', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{
      period: null,
      revenue: null,
      invoiceCount: null,
      totalRevenue: new Prisma.Decimal('0'),
      totalInvoiceCount: 0,
    }]);
    const service = new ReportsService({ $queryRaw: queryRaw } as unknown as PrismaService);
    const query = Object.assign(new RevenueByPeriodQueryDto(), {
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
      groupBy: 'month' as const,
    });

    await expect(service.revenueByPeriod('org_1', query)).resolves.toMatchObject({
      data: [],
      summary: { totalRevenue: '0', invoiceCount: 0 },
    });
  });

  it('rejects a reversed report period before querying the database', async () => {
    const queryRaw = jest.fn();
    const service = new ReportsService({ $queryRaw: queryRaw } as unknown as PrismaService);
    const query = Object.assign(new RevenueByPeriodQueryDto(), {
      from: '2026-02-01T00:00:00.000Z',
      to: '2026-01-01T00:00:00.000Z',
      groupBy: 'day' as const,
    });

    await expect(service.revenueByPeriod('org_1', query)).rejects.toBeInstanceOf(BadRequestException);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('lists invoices from the selected tenant and Istanbul period with pagination', async () => {
    const queryRaw = jest.fn()
      .mockResolvedValueOnce([{ total: 21 }])
      .mockResolvedValueOnce([{
        invoiceId: 'invoice_1',
        invoiceNumber: 'INV-001',
        issuedAt: new Date('2026-01-15T10:00:00.000Z'),
        customerName: 'ABC Ltd.',
        salesOrderId: 'order_1',
        salesOrderNumber: 'SO-001',
        grandTotal: new Prisma.Decimal('1500.00'),
      }]);
    const service = new ReportsService({ $queryRaw: queryRaw } as unknown as PrismaService);
    const query = Object.assign(new RevenuePeriodInvoicesQueryDto(), {
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
      period: '2026-01-15T00:00:00.000Z',
      groupBy: 'day' as const,
      page: 2,
      limit: 20,
    });

    await expect(service.revenuePeriodInvoices('org_1', query)).resolves.toEqual({
      data: [{
        invoiceId: 'invoice_1',
        invoiceNumber: 'INV-001',
        issuedAt: '2026-01-15T10:00:00.000Z',
        customerName: 'ABC Ltd.',
        salesOrderId: 'order_1',
        salesOrderNumber: 'SO-001',
        grandTotal: '1500',
      }],
      meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
    });
    expect(queryRaw).toHaveBeenCalledTimes(2);
    for (const [sql] of queryRaw.mock.calls) {
      expect((sql as Prisma.Sql).sql).toContain('Europe/Istanbul');
      expect((sql as Prisma.Sql).values).toContain('org_1');
    }
    expect((queryRaw.mock.calls[1][0] as Prisma.Sql).sql).toContain('so."id" AS "salesOrderId"');
  });

  it('rejects reversed invoice detail date ranges before querying the database', async () => {
    const queryRaw = jest.fn();
    const service = new ReportsService({ $queryRaw: queryRaw } as unknown as PrismaService);
    const query = Object.assign(new RevenuePeriodInvoicesQueryDto(), {
      from: '2026-02-01T00:00:00.000Z',
      to: '2026-01-01T00:00:00.000Z',
      period: '2026-01-01T00:00:00.000Z',
    });

    await expect(service.revenuePeriodInvoices('org_1', query)).rejects.toBeInstanceOf(BadRequestException);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('aggregates issued sales by customer without duplicating invoice revenue', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          customerId: 'customer_1',
          code: 'CUST-001',
          name: 'ABC Ltd.',
          salesCount: BigInt(2),
          soldQuantity: new Prisma.Decimal('12'),
          revenue: new Prisma.Decimal('1200.00'),
        },
      ]),
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);
    const query = Object.assign(new SalesByCustomerQueryDto(), {
      limit: 10,
      sortBy: 'revenue' as const,
    });

    await expect(service.salesByCustomer('org_1', query)).resolves.toEqual({
      data: [
        {
          customerId: 'customer_1',
          code: 'CUST-001',
          name: 'ABC Ltd.',
          salesCount: 2,
          soldQuantity: '12',
          revenue: '1200',
        },
      ],
      meta: {
        limit: 10,
        sortBy: 'revenue',
        from: null,
        to: null,
      },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('aggregates issued purchases by supplier without duplicating invoice cost', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          supplierId: 'supplier_1',
          code: 'SUP-001',
          name: 'Tedarikçi Ltd.',
          invoiceCount: BigInt(2),
          purchasedQuantity: new Prisma.Decimal('80'),
          cost: new Prisma.Decimal('8000.00'),
        },
      ]),
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);
    const query = Object.assign(new PurchasesBySupplierQueryDto(), {
      limit: 10,
      sortBy: 'cost' as const,
    });

    await expect(service.purchasesBySupplier('org_1', query)).resolves.toEqual({
      data: [
        {
          supplierId: 'supplier_1',
          code: 'SUP-001',
          name: 'Tedarikçi Ltd.',
          invoiceCount: 2,
          purchasedQuantity: '80',
          cost: '8000',
        },
      ],
      meta: {
        limit: 10,
        sortBy: 'cost',
        from: null,
        to: null,
      },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('calculates inventory valuation with paginated product and warehouse rows', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          productId: 'product_1',
          sku: 'SKU-001',
          productName: 'Kalem',
          warehouseId: 'warehouse_1',
          warehouseCode: 'IST-01',
          warehouseName: 'Istanbul',
          onHand: new Prisma.Decimal('100'),
          reserved: new Prisma.Decimal('20'),
          available: new Prisma.Decimal('80'),
          unitCost: new Prisma.Decimal('10'),
          onHandValue: new Prisma.Decimal('1000'),
          availableValue: new Prisma.Decimal('800'),
          total: BigInt(1),
          totalOnHandValue: new Prisma.Decimal('1000'),
          totalAvailableValue: new Prisma.Decimal('800'),
        },
      ]),
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);
    const query = Object.assign(new InventoryValuationQueryDto(), {
      page: 1,
      limit: 20,
    });

    await expect(service.inventoryValuation('org_1', query)).resolves.toEqual({
      data: [
        {
          productId: 'product_1',
          sku: 'SKU-001',
          productName: 'Kalem',
          warehouseId: 'warehouse_1',
          warehouseCode: 'IST-01',
          warehouseName: 'Istanbul',
          onHand: '100',
          reserved: '20',
          available: '80',
          unitCost: '10',
          onHandValue: '1000',
          availableValue: '800',
        },
      ],
      meta: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
        totalOnHandValue: '1000',
        totalAvailableValue: '800',
      },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('lists low-stock inventory based on available quantity and reorder point', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([
        {
          productId: 'product_1',
          sku: 'SKU-001',
          productName: 'Kalem',
          warehouseId: 'warehouse_1',
          warehouseCode: 'IST-01',
          warehouseName: 'Istanbul',
          onHand: new Prisma.Decimal('100'),
          reserved: new Prisma.Decimal('95'),
          available: new Prisma.Decimal('5'),
          reorderPoint: new Prisma.Decimal('10'),
          shortage: new Prisma.Decimal('5'),
          total: BigInt(1),
        },
      ]),
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);
    const query = Object.assign(new LowStockQueryDto(), {
      page: 1,
      limit: 20,
    });

    await expect(service.lowStock('org_1', query)).resolves.toEqual({
      data: [
        {
          productId: 'product_1',
          sku: 'SKU-001',
          productName: 'Kalem',
          warehouseId: 'warehouse_1',
          warehouseCode: 'IST-01',
          warehouseName: 'Istanbul',
          onHand: '100',
          reserved: '95',
          available: '5',
          reorderPoint: '10',
          shortage: '5',
        },
      ],
      meta: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

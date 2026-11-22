import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { DashboardSummaryQueryDto } from './dto/dashboard-summary-query.dto';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  it('returns tenant-scoped revenue and order status summaries', async () => {
    const prisma = {
      invoice: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { grandTotal: new Prisma.Decimal('1250.50') },
        }),
      },
      salesOrder: {
        groupBy: jest.fn().mockResolvedValue([
          { status: 'DRAFT', _count: { _all: 2 } },
          { status: 'CONFIRMED', _count: { _all: 3 } },
          { status: 'INVOICED', _count: { _all: 1 } },
        ]),
      },
      purchaseOrder: {
        groupBy: jest.fn().mockResolvedValue([
          { status: 'APPROVED', _count: { _all: 4 } },
          { status: 'RECEIVED', _count: { _all: 2 } },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          estimatedValue: new Prisma.Decimal('3000.75'),
          productCount: BigInt(4),
          lowStockCount: BigInt(2),
        },
      ]),
    } as unknown as PrismaService;
    const service = new DashboardService(prisma);
    const query = Object.assign(new DashboardSummaryQueryDto(), {
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
    });

    await expect(service.getSummary('org_1', query)).resolves.toEqual({
      revenue: { amount: '1250.5', currency: 'TRY' },
      salesOrders: {
        total: 6,
        draft: 2,
        confirmed: 3,
        shipped: 0,
        invoiced: 1,
        cancelled: 0,
      },
      purchaseOrders: {
        total: 6,
        draft: 0,
        approved: 4,
        partiallyReceived: 0,
        received: 2,
        cancelled: 0,
      },
      inventory: {
        estimatedValue: '3000.75',
        productCount: 4,
        lowStockCount: 2,
      },
    });

    expect(prisma.invoice.aggregate).toHaveBeenCalledWith({
      where: {
        organizationId: 'org_1',
        status: 'ISSUED',
        issuedAt: {
          gte: new Date('2026-01-01T00:00:00.000Z'),
          lte: new Date('2026-01-31T23:59:59.999Z'),
        },
      },
      _sum: { grandTotal: true },
    });
    expect(prisma.salesOrder.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: {
        organizationId: 'org_1',
        createdAt: {
          gte: new Date('2026-01-01T00:00:00.000Z'),
          lte: new Date('2026-01-31T23:59:59.999Z'),
        },
      },
      _count: { _all: true },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

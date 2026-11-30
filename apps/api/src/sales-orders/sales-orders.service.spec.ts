import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { ListSalesOrdersQueryDto } from './dto/list-sales-orders-query.dto';
import { SalesOrdersService } from './sales-orders.service';

const dto: CreateSalesOrderDto = {
  customerId: 'customer_1',
  warehouseId: 'warehouse_1',
  items: [{ productId: 'product_1', quantity: 2 }],
};

const product = {
  id: 'product_1',
  organizationId: 'org_1',
  sku: 'SKU-001',
  name: 'Demo Product',
  unit: 'PCS',
  salePrice: new Prisma.Decimal('10.00'),
  taxRate: new Prisma.Decimal('20.00'),
  isActive: true,
};

const order = {
  id: 'order_1',
  organizationId: 'org_1',
  customerId: 'customer_1',
  warehouseId: 'warehouse_1',
  orderNumber: 'SO-TEST',
  status: 'DRAFT',
  subtotal: new Prisma.Decimal('20.00'),
  taxTotal: new Prisma.Decimal('4.00'),
  grandTotal: new Prisma.Decimal('24.00'),
  notes: null,
  items: [{
    id: 'item_1',
    productId: 'product_1',
    productSku: 'SKU-001',
    productName: 'Demo Product',
    unit: 'PCS',
    quantity: new Prisma.Decimal('2'),
    unitPrice: new Prisma.Decimal('10.00'),
    taxRate: new Prisma.Decimal('20.00'),
    lineSubtotal: new Prisma.Decimal('20.00'),
    lineTax: new Prisma.Decimal('4.00'),
    lineTotal: new Prisma.Decimal('24.00'),
  }],
};

describe('SalesOrdersService', () => {
  it('returns sales order details only from the requested organization', async () => {
    const issuedAt = new Date('2026-11-20T00:00:00.000Z');
    const detailOrder = {
      ...order,
      customer: { id: 'customer_1', code: 'C-001', name: 'Demo Customer' },
      warehouse: { id: 'warehouse_1', code: 'WH-01', name: 'Main warehouse' },
      invoice: {
        id: 'invoice_1',
        invoiceNumber: 'INV-001',
        status: 'ISSUED',
        grandTotal: new Prisma.Decimal('24.00'),
        issuedAt,
      },
      customerReturns: [{
        id: 'return_1',
        returnNumber: 'RET-001',
        status: 'COMPLETED',
        reason: 'Damaged',
        createdAt: new Date('2026-11-25T00:00:00.000Z'),
        items: [{ productId: 'product_1', quantity: new Prisma.Decimal('1') }],
      }],
    };
    const prisma = {
      salesOrder: { findFirst: jest.fn().mockResolvedValue(detailOrder) },
      customerReturn: { count: jest.fn().mockResolvedValue(9) },
      customerReturnItem: { groupBy: jest.fn().mockResolvedValue([{ productId: 'product_1', _sum: { quantity: new Prisma.Decimal('2') } }]) },
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.getOrder('org_1', 'order_1');

    expect(prisma.salesOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'order_1', organizationId: 'org_1' },
      include: {
        items: true,
        customer: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            grandTotal: true,
            issuedAt: true,
          },
        },
        customerReturns: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 5,
          include: { items: { select: { productId: true, quantity: true } } },
        },
      },
    });
    expect(result).toMatchObject({
      id: 'order_1',
      customer: { name: 'Demo Customer' },
      warehouse: { name: 'Main warehouse' },
      invoice: { invoiceNumber: 'INV-001', grandTotal: '24', issuedAt: issuedAt.toISOString() },
      customerReturns: [{
        returnNumber: 'RET-001',
        status: 'COMPLETED',
        items: [{ productId: 'product_1', quantity: '1' }],
      }],
      customerReturnCount: 9,
      returnedQuantities: [{ productId: 'product_1', quantity: '2' }],
      items: [{ productSku: 'SKU-001', quantity: '2', unitPrice: '10' }],
    });
    expect(prisma.customerReturnItem.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { customerReturn: { is: { organizationId: 'org_1', salesOrderId: 'order_1', status: 'COMPLETED' } } },
    }));
  });

  it('treats a sales order from another organization as not found', async () => {
    const prisma = {
      salesOrder: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.getOrder('org_1', 'foreign_order')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.salesOrder.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'foreign_order', organizationId: 'org_1' },
    }));
  });

  it('loads only five older returns from the requested organization and order', async () => {
    const prisma = {
      salesOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'order_1' }) },
      customerReturn: {
        findMany: jest.fn().mockResolvedValue([{ id: 'return_older', returnNumber: 'RET-OLDER', status: 'COMPLETED', reason: null, createdAt: new Date('2026-11-20T10:00:00Z'), items: [{ productId: 'product_1', quantity: new Prisma.Decimal('2') }] }]),
        count: jest.fn().mockResolvedValue(12),
      },
    } as unknown as PrismaService;
    const service = new SalesOrdersService(prisma, {} as InventoryService, {} as AuditLogsService);

    const result = await service.listReturns('org_1', 'order_1', { page: 2 });

    expect(prisma.customerReturn.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId: 'org_1', salesOrderId: 'order_1' },
      skip: 5,
      take: 5,
    }));
    expect(result).toMatchObject({ data: [{ returnNumber: 'RET-OLDER', items: [{ quantity: '2' }] }], meta: { page: 2, limit: 5, total: 12, totalPages: 3 } });
  });

  it('does not list returns for an order outside the organization', async () => {
    const prisma = {
      salesOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      customerReturn: { findMany: jest.fn(), count: jest.fn() },
    } as unknown as PrismaService;
    const service = new SalesOrdersService(prisma, {} as InventoryService, {} as AuditLogsService);

    await expect(service.listReturns('org_1', 'foreign_order', { page: 1 })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.customerReturn.findMany).not.toHaveBeenCalled();
  });

  it('lists tenant-scoped sales orders with status/search filters and pagination', async () => {
    const listedOrder = {
      id: 'order_1',
      orderNumber: 'SO-TEST',
      status: 'DRAFT',
      customer: { id: 'customer_1', code: 'C-001', name: 'Demo Customer' },
      warehouse: { id: 'warehouse_1', code: 'WH-01', name: 'Main warehouse' },
      subtotal: new Prisma.Decimal('20.00'),
      taxTotal: new Prisma.Decimal('4.00'),
      grandTotal: new Prisma.Decimal('24.00'),
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    const prisma = {
      salesOrder: {
        findMany: jest.fn().mockResolvedValue([listedOrder]),
        count: jest.fn().mockResolvedValue(21),
      },
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );
    const query: ListSalesOrdersQueryDto = { page: 2, limit: 10, status: 'DRAFT', search: 'demo' };

    const result = await service.listOrders('org_1', query);

    expect(prisma.salesOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        organizationId: 'org_1',
        status: 'DRAFT',
        OR: [
          { orderNumber: { contains: 'demo', mode: 'insensitive' } },
          { customer: { is: { name: { contains: 'demo', mode: 'insensitive' } } } },
        ],
      },
      skip: 10,
      take: 10,
    }));
    expect(prisma.salesOrder.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ organizationId: 'org_1', status: 'DRAFT' }),
    });
    expect(result.data[0]).toMatchObject({
      id: 'order_1',
      customer: { name: 'Demo Customer' },
      warehouse: { name: 'Main warehouse' },
      grandTotal: '24',
    });
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 21, totalPages: 3 });
  });

  it('rejects duplicate products in the same draft order', async () => {
    const prisma = {} as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.createDraftOrder('org_1', {
      ...dto,
      items: [
        { productId: 'product_1', quantity: 1 },
        { productId: 'product_1', quantity: 2 },
      ],
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects customers outside the organization or inactive customers', async () => {
    const tx = {
      customer: { findFirst: jest.fn().mockResolvedValue(null) },
      warehouse: { findFirst: jest.fn() },
      product: { findMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.createDraftOrder('org_1', dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'customer_1', organizationId: 'org_1', status: 'ACTIVE' },
    });
  });

  it('snapshots the current product price and calculates totals', async () => {
    const tx = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'customer_1' }) },
      warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }) },
      product: { findMany: jest.fn().mockResolvedValue([product]) },
      salesOrder: { create: jest.fn().mockResolvedValue(order) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaService;
    const service = new SalesOrdersService(
      prisma,
      {} as InventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.createDraftOrder('org_1', dto);
    const createCall = tx.salesOrder.create.mock.calls[0][0];

    expect(createCall.data.items.create[0]).toMatchObject({
      productId: 'product_1',
      productSku: 'SKU-001',
      productName: 'Demo Product',
      unitPrice: new Prisma.Decimal('10.00'),
      quantity: new Prisma.Decimal('2'),
    });
    expect(createCall.data.subtotal).toEqual(new Prisma.Decimal('20.00'));
    expect(createCall.data.taxTotal).toEqual(new Prisma.Decimal('4.00'));
    expect(createCall.data.grandTotal).toEqual(new Prisma.Decimal('24.00'));
    expect(result.status).toBe('DRAFT');
  });
});

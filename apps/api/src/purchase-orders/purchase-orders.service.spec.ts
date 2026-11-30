import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { ListPurchaseOrdersQueryDto } from './dto/list-purchase-orders-query.dto';
import { PurchaseOrdersService } from './purchase-orders.service';

const dto: CreatePurchaseOrderDto = {
  supplierId: 'supplier_1',
  warehouseId: 'warehouse_1',
  items: [
    {
      productId: 'product_1',
      quantity: 10,
      unitCost: 12.5,
      taxRate: 20,
    },
  ],
};

const product = {
  id: 'product_1',
  organizationId: 'org_1',
  sku: 'SKU-001',
  name: 'Demo Product',
  unit: 'piece',
  purchasePrice: new Prisma.Decimal('10'),
  salePrice: new Prisma.Decimal('20'),
  taxRate: new Prisma.Decimal('10'),
  isActive: true,
};

describe('PurchaseOrdersService', () => {
  it('returns purchase order details only from the requested organization', async () => {
    const detailOrder = {
      id: 'purchase_order_1',
      organizationId: 'org_1',
      supplierId: 'supplier_1',
      warehouseId: 'warehouse_1',
      orderNumber: 'PO-DETAIL',
      status: 'PARTIALLY_RECEIVED',
      subtotal: new Prisma.Decimal('100'),
      taxTotal: new Prisma.Decimal('20'),
      grandTotal: new Prisma.Decimal('120'),
      notes: 'Partial delivery',
      items: [{
        id: 'purchase_item_1',
        productId: 'product_1',
        productSku: 'SKU-001',
        productName: 'Demo Product',
        unit: 'piece',
        quantity: new Prisma.Decimal('10'),
        receivedQuantity: new Prisma.Decimal('6'),
        unitCost: new Prisma.Decimal('10'),
        taxRate: new Prisma.Decimal('20'),
        lineSubtotal: new Prisma.Decimal('100'),
        lineTax: new Prisma.Decimal('20'),
        lineTotal: new Prisma.Decimal('120'),
      }],
      supplier: { id: 'supplier_1', code: 'SUP-001', name: 'Demo Supplier' },
      warehouse: { id: 'warehouse_1', code: 'WH-01', name: 'Main warehouse' },
      supplierInvoice: null,
      supplierReturns: [{
        id: 'supplier_return_1',
        returnNumber: 'SRET-001',
        status: 'COMPLETED',
        reason: 'Damaged',
        createdAt: new Date('2026-11-25T00:00:00.000Z'),
        items: [{ purchaseOrderItemId: 'purchase_item_1', quantity: new Prisma.Decimal('2') }],
      }],
    };
    const prisma = {
      purchaseOrder: { findFirst: jest.fn().mockResolvedValue(detailOrder) },
      supplierReturn: { count: jest.fn().mockResolvedValue(9) },
      supplierReturnItem: { groupBy: jest.fn().mockResolvedValue([{ purchaseOrderItemId: 'purchase_item_1', _sum: { quantity: new Prisma.Decimal('4') } }]) },
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.getOrder('org_1', 'purchase_order_1');

    expect(prisma.purchaseOrder.findFirst).toHaveBeenCalledWith({
      where: { id: 'purchase_order_1', organizationId: 'org_1' },
      include: {
        items: true,
        supplier: { select: { id: true, code: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        supplierInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
            supplierInvoiceNumber: true,
            status: true,
            grandTotal: true,
            issuedAt: true,
          },
        },
        supplierReturns: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 5,
          include: { items: { select: { purchaseOrderItemId: true, quantity: true } } },
        },
      },
    });
    expect(result).toMatchObject({
      id: 'purchase_order_1',
      status: 'PARTIALLY_RECEIVED',
      supplier: { name: 'Demo Supplier' },
      warehouse: { name: 'Main warehouse' },
      supplierInvoice: null,
      supplierReturns: [{
        returnNumber: 'SRET-001',
        status: 'COMPLETED',
        items: [{ purchaseOrderItemId: 'purchase_item_1', quantity: '2' }],
      }],
      supplierReturnCount: 9,
      returnedQuantities: [{ purchaseOrderItemId: 'purchase_item_1', quantity: '4' }],
      items: [{ quantity: '10', receivedQuantity: '6', productSku: 'SKU-001' }],
    });
    expect(prisma.supplierReturnItem.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { supplierReturn: { is: { organizationId: 'org_1', purchaseOrderId: 'purchase_order_1', status: 'COMPLETED' } } },
    }));
  });

  it('treats a purchase order from another organization as not found', async () => {
    const prisma = {
      purchaseOrder: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.getOrder('org_1', 'foreign_order')).rejects.toThrow(
      'Purchase order not found.',
    );
    expect(prisma.purchaseOrder.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'foreign_order', organizationId: 'org_1' },
    }));
  });

  it('loads only five older supplier returns from the requested organization and order', async () => {
    const prisma = {
      purchaseOrder: { findFirst: jest.fn().mockResolvedValue({ id: 'purchase_order_1' }) },
      supplierReturn: {
        findMany: jest.fn().mockResolvedValue([{ id: 'return_older', returnNumber: 'SRET-OLDER', status: 'COMPLETED', reason: null, createdAt: new Date('2026-11-20T10:00:00Z'), items: [{ purchaseOrderItemId: 'purchase_item_1', quantity: new Prisma.Decimal('2') }] }]),
        count: jest.fn().mockResolvedValue(12),
      },
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(prisma, {} as AuditLogsService);

    const result = await service.listReturns('org_1', 'purchase_order_1', { page: 2 });

    expect(prisma.supplierReturn.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId: 'org_1', purchaseOrderId: 'purchase_order_1' },
      skip: 5,
      take: 5,
    }));
    expect(result).toMatchObject({ data: [{ returnNumber: 'SRET-OLDER', items: [{ quantity: '2' }] }], meta: { page: 2, limit: 5, total: 12, totalPages: 3 } });
  });

  it('does not list supplier returns for an order outside the organization', async () => {
    const prisma = {
      purchaseOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      supplierReturn: { findMany: jest.fn(), count: jest.fn() },
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(prisma, {} as AuditLogsService);

    await expect(service.listReturns('org_1', 'foreign_order', { page: 1 })).rejects.toThrow('Purchase order not found.');
    expect(prisma.supplierReturn.findMany).not.toHaveBeenCalled();
  });

  it('lists tenant-scoped purchase orders with status/search filters and pagination', async () => {
    const listedOrder = {
      id: 'purchase_order_1',
      orderNumber: 'PO-TEST',
      status: 'PARTIALLY_RECEIVED',
      supplier: { id: 'supplier_1', code: 'SUP-001', name: 'Demo Supplier' },
      warehouse: { id: 'warehouse_1', code: 'WH-01', name: 'Main warehouse' },
      subtotal: new Prisma.Decimal('120.00'),
      taxTotal: new Prisma.Decimal('24.00'),
      grandTotal: new Prisma.Decimal('144.00'),
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    const prisma = {
      purchaseOrder: {
        findMany: jest.fn().mockResolvedValue([listedOrder]),
        count: jest.fn().mockResolvedValue(21),
      },
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );
    const query: ListPurchaseOrdersQueryDto = {
      page: 2,
      limit: 10,
      status: 'PARTIALLY_RECEIVED',
      search: 'demo',
    };

    const result = await service.listOrders('org_1', query);

    expect(prisma.purchaseOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        organizationId: 'org_1',
        status: 'PARTIALLY_RECEIVED',
        OR: [
          { orderNumber: { contains: 'demo', mode: 'insensitive' } },
          {
            supplier: {
              is: {
                OR: [
                  { name: { contains: 'demo', mode: 'insensitive' } },
                  { code: { contains: 'demo', mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      },
      skip: 10,
      take: 10,
    }));
    expect(prisma.purchaseOrder.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ organizationId: 'org_1', status: 'PARTIALLY_RECEIVED' }),
    });
    expect(result.data[0]).toMatchObject({
      id: 'purchase_order_1',
      supplier: { name: 'Demo Supplier' },
      warehouse: { name: 'Main warehouse' },
      grandTotal: '144',
    });
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 21, totalPages: 3 });
  });

  it('creates a draft order with product snapshots and calculated totals', async () => {
    const createdOrder = {
      id: 'purchase_order_1',
      organizationId: 'org_1',
      supplierId: 'supplier_1',
      warehouseId: 'warehouse_1',
      orderNumber: 'PO-TEST',
      status: 'DRAFT',
      subtotal: new Prisma.Decimal('125'),
      taxTotal: new Prisma.Decimal('25'),
      grandTotal: new Prisma.Decimal('150'),
      notes: null,
      items: [
        {
          id: 'purchase_item_1',
          productId: 'product_1',
          productSku: 'SKU-001',
          productName: 'Demo Product',
          unit: 'piece',
          quantity: new Prisma.Decimal('10'),
          receivedQuantity: new Prisma.Decimal('0'),
          unitCost: new Prisma.Decimal('12.5'),
          taxRate: new Prisma.Decimal('20'),
          lineSubtotal: new Prisma.Decimal('125'),
          lineTax: new Prisma.Decimal('25'),
          lineTotal: new Prisma.Decimal('150'),
        },
      ],
    };
    const tx = {
      supplier: {
        findFirst: jest.fn().mockResolvedValue({ id: 'supplier_1' }),
      },
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'warehouse_1' }),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([product]),
      },
      purchaseOrder: {
        create: jest.fn().mockResolvedValue(createdOrder),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    const result = await service.createDraftOrder('org_1', dto);

    expect(tx.supplier.findFirst).toHaveBeenCalledWith({
      where: { id: 'supplier_1', organizationId: 'org_1', status: 'ACTIVE' },
    });
    expect(tx.purchaseOrder.create).toHaveBeenCalled();
    expect(result.status).toBe('DRAFT');
    expect(result.grandTotal).toBe('150');
    expect(result.items[0].receivedQuantity).toBe('0');
  });

  it('rejects duplicate product lines before opening a transaction', async () => {
    const prisma = {
      $transaction: jest.fn(),
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.createDraftOrder('org_1', {
        ...dto,
        items: [dto.items[0], dto.items[0]],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('approves only a draft order while holding the order row lock', async () => {
    const order = {
      id: 'purchase_order_1',
      organizationId: 'org_1',
      supplierId: 'supplier_1',
      warehouseId: 'warehouse_1',
      orderNumber: 'PO-TEST',
      status: 'DRAFT',
      subtotal: new Prisma.Decimal('125'),
      taxTotal: new Prisma.Decimal('25'),
      grandTotal: new Prisma.Decimal('150'),
      notes: null,
      items: [],
    };
    const approvedOrder = { ...order, status: 'APPROVED' };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: order.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
        update: jest.fn().mockResolvedValue(approvedOrder),
      },
      auditLog: {
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new PurchaseOrdersService(prisma, auditLogsService);

    const result = await service.approveOrder('org_1', order.id, 'user_1');

    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({
      where: { id: order.id },
      data: { status: 'APPROVED' },
      include: { items: true },
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'user_1',
        action: 'PURCHASE_ORDER_APPROVED',
        entity: 'PurchaseOrder',
        entityId: order.id,
        before: { status: 'DRAFT' },
        after: { status: 'APPROVED' },
      },
      tx,
    );
    expect(result.status).toBe('APPROVED');
  });

  it('rejects approval when the order is not in draft state', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'purchase_order_1' }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'purchase_order_1',
          organizationId: 'org_1',
          status: 'APPROVED',
          items: [],
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new PurchaseOrdersService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.approveOrder('org_1', 'purchase_order_1', 'user_1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.purchaseOrder.update).not.toHaveBeenCalled();
  });
});

import { ConflictException } from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { SupplierReturnsService } from './supplier-returns.service';

const dto: CreateSupplierReturnDto = {
  items: [{ purchaseOrderItemId: 'purchase_item_1', quantity: 20 }],
  reason: 'Damaged products',
};

const order = {
  id: 'purchase_order_1',
  organizationId: 'org_1',
  supplierId: 'supplier_1',
  warehouseId: 'warehouse_1',
  orderNumber: 'PO-TEST',
  status: 'RECEIVED',
  items: [
    {
      id: 'purchase_item_1',
      productId: 'product_1',
      productSku: 'SKU-001',
      receivedQuantity: new Prisma.Decimal('100'),
    },
  ],
};

describe('SupplierReturnsService', () => {
  it('creates a supplier return and decreases inventory through the service', async () => {
    const supplierReturn = {
      id: 'supplier_return_1',
      organizationId: 'org_1',
      purchaseOrderId: 'purchase_order_1',
      supplierId: 'supplier_1',
      warehouseId: 'warehouse_1',
      returnNumber: 'SRET-TEST',
      status: 'COMPLETED',
      reason: 'Damaged products',
      createdAt: new Date('2026-11-19T10:00:00.000Z'),
      items: [
        {
          id: 'supplier_return_item_1',
          purchaseOrderItemId: 'purchase_item_1',
          productId: 'product_1',
          quantity: new Prisma.Decimal('20'),
        },
      ],
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: order.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
      },
      supplierReturnItem: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      supplierReturn: {
        create: jest.fn().mockResolvedValue(supplierReturn),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const inventoryService = {
      returnSupplierStockWithinTransaction: jest.fn().mockResolvedValue({}),
    } as unknown as InventoryService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new SupplierReturnsService(
      prisma,
      inventoryService,
      auditLogsService,
    );

    const result = await service.createReturn(
      'org_1',
      'purchase_order_1',
      'user_1',
      dto,
    );

    expect(inventoryService.returnSupplierStockWithinTransaction).toHaveBeenCalled();
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'user_1',
        action: 'SUPPLIER_RETURN_COMPLETED',
        entity: 'SupplierReturn',
        entityId: 'supplier_return_1',
        before: { purchaseOrderStatus: 'RECEIVED' },
        after: { returnStatus: 'COMPLETED' },
        metadata: {
          returnNumber: 'SRET-TEST',
          purchaseOrderId: 'purchase_order_1',
          warehouseId: 'warehouse_1',
          items: [{ productId: 'product_1', quantity: '20' }],
          reason: 'Damaged products',
        },
      },
      tx,
    );
    expect(result.items[0].quantity).toBe('20');
  });

  it('rejects returning more than the received quantity', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: order.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
      },
      supplierReturnItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            purchaseOrderItemId: 'purchase_item_1',
            quantity: new Prisma.Decimal('90'),
          },
        ]),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const inventoryService = {
      returnSupplierStockWithinTransaction: jest.fn(),
    } as unknown as InventoryService;
    const service = new SupplierReturnsService(
      prisma,
      inventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.createReturn('org_1', 'purchase_order_1', 'user_1', dto),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(inventoryService.returnSupplierStockWithinTransaction).not.toHaveBeenCalled();
  });
});

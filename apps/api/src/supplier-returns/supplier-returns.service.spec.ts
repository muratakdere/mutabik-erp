import { ConflictException } from '@nestjs/common';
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
    const service = new SupplierReturnsService(prisma, inventoryService);

    const result = await service.createReturn(
      'org_1',
      'purchase_order_1',
      dto,
    );

    expect(inventoryService.returnSupplierStockWithinTransaction).toHaveBeenCalled();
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
    const service = new SupplierReturnsService(prisma, inventoryService);

    await expect(
      service.createReturn('org_1', 'purchase_order_1', dto),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(inventoryService.returnSupplierStockWithinTransaction).not.toHaveBeenCalled();
  });
});

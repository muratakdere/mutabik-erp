import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateGoodsReceiptDto } from './dto/create-goods-receipt.dto';
import { GoodsReceiptsService } from './goods-receipts.service';

const dto: CreateGoodsReceiptDto = {
  items: [{ purchaseOrderItemId: 'purchase_item_1', quantity: 60 }],
  notes: 'First delivery',
};

function createOrder(receivedQuantity = '0', status = 'APPROVED') {
  return {
    id: 'purchase_order_1',
    organizationId: 'org_1',
    warehouseId: 'warehouse_1',
    orderNumber: 'PO-TEST',
    status,
    items: [
      {
        id: 'purchase_item_1',
        productId: 'product_1',
        productSku: 'SKU-001',
        quantity: new Prisma.Decimal('100'),
        receivedQuantity: new Prisma.Decimal(receivedQuantity),
      },
    ],
  };
}

describe('GoodsReceiptsService', () => {
  it('creates a partial receipt, updates received quantity and inventory', async () => {
    const order = createOrder();
    const receipt = {
      id: 'receipt_1',
      organizationId: 'org_1',
      purchaseOrderId: 'purchase_order_1',
      warehouseId: 'warehouse_1',
      receiptNumber: 'GR-TEST',
      status: 'COMPLETED',
      notes: 'First delivery',
      createdAt: new Date('2026-11-19T10:00:00.000Z'),
      items: [
        {
          id: 'receipt_item_1',
          purchaseOrderItemId: 'purchase_item_1',
          productId: 'product_1',
          quantity: new Prisma.Decimal('60'),
        },
      ],
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: order.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
        update: jest.fn().mockResolvedValue(undefined),
      },
      goodsReceipt: {
        create: jest.fn().mockResolvedValue(receipt),
      },
      purchaseOrderItem: {
        update: jest.fn().mockResolvedValue(undefined),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const inventoryService = {
      receiveStockWithinTransaction: jest.fn().mockResolvedValue({}),
    } as unknown as InventoryService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new GoodsReceiptsService(
      prisma,
      inventoryService,
      auditLogsService,
    );

    const result = await service.createReceipt(
      'org_1',
      'purchase_order_1',
      'user_1',
      dto,
    );

    expect(tx.purchaseOrderItem.update).toHaveBeenCalledWith({
      where: { id: 'purchase_item_1' },
      data: { receivedQuantity: new Prisma.Decimal('60') },
    });
    expect(inventoryService.receiveStockWithinTransaction).toHaveBeenCalled();
    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({
      where: { id: 'purchase_order_1' },
      data: { status: 'PARTIALLY_RECEIVED' },
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'user_1',
        action: 'GOODS_RECEIPT_COMPLETED',
        entity: 'GoodsReceipt',
        entityId: 'receipt_1',
        before: { purchaseOrderStatus: 'APPROVED' },
        after: {
          receiptStatus: 'COMPLETED',
          purchaseOrderStatus: 'PARTIALLY_RECEIVED',
        },
        metadata: {
          receiptNumber: 'GR-TEST',
          purchaseOrderId: 'purchase_order_1',
          warehouseId: 'warehouse_1',
          items: [{ productId: 'product_1', quantity: '60' }],
        },
      },
      tx,
    );
    expect(result.items[0].quantity).toBe('60');
  });

  it('rejects a receipt quantity greater than the remaining quantity', async () => {
    const order = createOrder('60');
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: order.id }]),
      purchaseOrder: {
        findFirst: jest.fn().mockResolvedValue(order),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const inventoryService = {
      receiveStockWithinTransaction: jest.fn(),
    } as unknown as InventoryService;
    const service = new GoodsReceiptsService(
      prisma,
      inventoryService,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.createReceipt('org_1', 'purchase_order_1', 'user_1', dto),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(inventoryService.receiveStockWithinTransaction).not.toHaveBeenCalled();
  });
});

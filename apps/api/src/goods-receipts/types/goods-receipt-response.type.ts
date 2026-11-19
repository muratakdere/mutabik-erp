import { GoodsReceiptStatus } from '@prisma/client';

export interface GoodsReceiptItemResponse {
  id: string;
  purchaseOrderItemId: string;
  productId: string;
  quantity: string;
}

export interface GoodsReceiptResponse {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  warehouseId: string;
  receiptNumber: string;
  status: GoodsReceiptStatus;
  notes: string | null;
  createdAt: string;
  items: GoodsReceiptItemResponse[];
}

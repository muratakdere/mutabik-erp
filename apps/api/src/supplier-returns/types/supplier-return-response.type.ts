import { SupplierReturnStatus } from '@prisma/client';

export interface SupplierReturnItemResponse {
  id: string;
  purchaseOrderItemId: string;
  productId: string;
  quantity: string;
}

export interface SupplierReturnResponse {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  supplierId: string;
  warehouseId: string;
  returnNumber: string;
  status: SupplierReturnStatus;
  reason: string | null;
  createdAt: string;
  items: SupplierReturnItemResponse[];
}

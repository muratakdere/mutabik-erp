import { PurchaseOrderStatus } from '@prisma/client';

export interface PurchaseOrderListItemResponse {
  id: string;
  orderNumber: string;
  status: PurchaseOrderStatus;
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  createdAt: string;
}

export interface PurchaseOrderListResponse {
  data: PurchaseOrderListItemResponse[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

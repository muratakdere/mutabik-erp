import { SalesOrderStatus } from '@prisma/client';

export interface SalesOrderListItemResponse {
  id: string;
  orderNumber: string;
  status: SalesOrderStatus;
  customer: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  createdAt: string;
}

export interface SalesOrderListResponse {
  data: SalesOrderListItemResponse[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

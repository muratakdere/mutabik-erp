import { InvoiceStatus, SalesOrderStatus } from '@prisma/client';

export interface SalesOrderItemResponse {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  taxRate: string | null;
  lineSubtotal: string;
  lineTax: string;
  lineTotal: string;
}

export interface SalesOrderResponse {
  id: string;
  organizationId: string;
  orderNumber: string;
  customerId: string;
  warehouseId: string;
  status: SalesOrderStatus;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  notes: string | null;
  items: SalesOrderItemResponse[];
}

export interface SalesOrderDetailResponse extends SalesOrderResponse {
  customer: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  invoice: {
    id: string;
    invoiceNumber: string;
    status: InvoiceStatus;
    grandTotal: string;
    issuedAt: string;
  } | null;
  customerReturnCount: number;
  returnedQuantities: Array<{ productId: string; quantity: string }>;
  customerReturns: CustomerReturnSummary[];
}

export interface CustomerReturnSummary {
  id: string;
  returnNumber: string;
  status: string;
  reason: string | null;
  createdAt: string;
  items: Array<{ productId: string; quantity: string }>;
}

export interface CustomerReturnHistoryResponse {
  data: CustomerReturnSummary[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

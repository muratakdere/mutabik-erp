import { PurchaseOrderStatus } from '@prisma/client';

export interface PurchaseOrderItemResponse {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  unit: string;
  quantity: string;
  receivedQuantity: string;
  unitCost: string;
  taxRate: string | null;
  lineSubtotal: string;
  lineTax: string;
  lineTotal: string;
}

export interface PurchaseOrderResponse {
  id: string;
  organizationId: string;
  orderNumber: string;
  supplierId: string;
  warehouseId: string;
  status: PurchaseOrderStatus;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  notes: string | null;
  items: PurchaseOrderItemResponse[];
}

export interface PurchaseOrderDetailResponse extends PurchaseOrderResponse {
  supplier: { id: string; code: string; name: string };
  warehouse: { id: string; code: string; name: string };
  supplierInvoice: {
    id: string;
    invoiceNumber: string;
    supplierInvoiceNumber: string | null;
    status: string;
    grandTotal: string;
    issuedAt: string;
  } | null;
  supplierReturnCount: number;
  returnedQuantities: Array<{ purchaseOrderItemId: string; quantity: string }>;
  supplierReturns: SupplierReturnSummary[];
}

export interface SupplierReturnSummary {
  id: string;
  returnNumber: string;
  status: string;
  reason: string | null;
  createdAt: string;
  items: Array<{ purchaseOrderItemId: string; quantity: string }>;
}

export interface SupplierReturnHistoryResponse {
  data: SupplierReturnSummary[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

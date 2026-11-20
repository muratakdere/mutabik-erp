import { InvoiceStatus } from '@prisma/client';

export interface SupplierInvoiceItemResponse {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  unit: string;
  quantity: string;
  unitCost: string;
  taxRate: string | null;
  lineSubtotal: string;
  lineTax: string;
  lineTotal: string;
}

export interface SupplierInvoiceResponse {
  id: string;
  organizationId: string;
  purchaseOrderId: string;
  supplierId: string;
  invoiceNumber: string;
  supplierInvoiceNumber: string | null;
  status: InvoiceStatus;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  issuedAt: string;
  items: SupplierInvoiceItemResponse[];
}

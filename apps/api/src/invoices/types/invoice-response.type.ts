import { InvoiceStatus } from '@prisma/client';

export interface InvoiceItemResponse {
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

export interface InvoiceResponse {
  id: string;
  organizationId: string;
  salesOrderId: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  issuedAt: string;
  items: InvoiceItemResponse[];
}
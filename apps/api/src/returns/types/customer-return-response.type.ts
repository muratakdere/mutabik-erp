import { CustomerReturnStatus } from '@prisma/client';

export interface CustomerReturnItemResponse {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  unit: string;
  quantity: string;
}

export interface CustomerReturnResponse {
  id: string;
  organizationId: string;
  salesOrderId: string;
  returnNumber: string;
  status: CustomerReturnStatus;
  reason: string | null;
  items: CustomerReturnItemResponse[];
}
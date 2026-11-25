import { InventoryMovementType } from '@prisma/client';

export interface InventoryMovementResponse {
  id: string;
  organizationId: string;
  productId: string;
  product: { id: string; sku: string; name: string };
  warehouseId: string;
  warehouse: { id: string; code: string; name: string };
  type: InventoryMovementType;
  quantity: string;
  onHandDelta: string;
  reservedDelta: string;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
}

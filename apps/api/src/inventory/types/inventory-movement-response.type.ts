import { InventoryMovementType } from '@prisma/client';

export interface InventoryMovementResponse {
  id: string;
  organizationId: string;
  productId: string;
  warehouseId: string;
  type: InventoryMovementType;
  quantity: string;
  onHandDelta: string;
  reservedDelta: string;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
}
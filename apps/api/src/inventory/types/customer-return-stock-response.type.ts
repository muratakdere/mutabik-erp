export interface CustomerReturnStockResponse {
  movementId: string;
  organizationId: string;
  productId: string;
  warehouseId: string;
  onHand: string;
  reserved: string;
  available: string;
}
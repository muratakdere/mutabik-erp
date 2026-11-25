export interface StockTransferResponse {
  transferId: string;
  organizationId: string;
  productId: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  quantity: string;
  sourceMovementId: string;
  destinationMovementId: string;
  source: { onHand: string; reserved: string; available: string };
  destination: { onHand: string; reserved: string; available: string };
}

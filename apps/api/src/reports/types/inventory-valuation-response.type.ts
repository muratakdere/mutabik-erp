export interface InventoryValuationResponse {
  data: Array<{
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    warehouseCode: string;
    warehouseName: string;
    onHand: string;
    reserved: string;
    available: string;
    unitCost: string;
    onHandValue: string;
    availableValue: string;
  }>;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    totalOnHandValue: string;
    totalAvailableValue: string;
  };
}

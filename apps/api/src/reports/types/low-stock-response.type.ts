export interface LowStockResponse {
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
    reorderPoint: string;
    shortage: string;
  }>;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PurchasesBySupplierResponse {
  data: Array<{
    supplierId: string;
    code: string;
    name: string;
    invoiceCount: number;
    purchasedQuantity: string;
    cost: string;
  }>;
  meta: {
    limit: number;
    sortBy: 'quantity' | 'cost';
    from: string | null;
    to: string | null;
  };
}

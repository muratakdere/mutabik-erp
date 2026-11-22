export interface DashboardSummaryResponse {
  revenue: {
    amount: string;
    currency: 'TRY';
  };
  salesOrders: {
    total: number;
    draft: number;
    confirmed: number;
    shipped: number;
    invoiced: number;
    cancelled: number;
  };
  purchaseOrders: {
    total: number;
    draft: number;
    approved: number;
    partiallyReceived: number;
    received: number;
    cancelled: number;
  };
  inventory: {
    estimatedValue: string;
    productCount: number;
    lowStockCount: number;
  };
}

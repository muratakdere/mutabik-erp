export interface SalesByCustomerResponse {
  data: Array<{
    customerId: string;
    code: string;
    name: string;
    salesCount: number;
    soldQuantity: string;
    revenue: string;
  }>;
  meta: {
    limit: number;
    sortBy: 'quantity' | 'revenue';
    from: string | null;
    to: string | null;
  };
}

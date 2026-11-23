export interface TopProductResponse {
  productId: string;
  sku: string;
  name: string;
  soldQuantity: string;
  revenue: string;
}

export interface TopProductsResponse {
  data: TopProductResponse[];
  meta: {
    limit: number;
    sortBy: 'quantity' | 'revenue';
    from: string | null;
    to: string | null;
  };
}

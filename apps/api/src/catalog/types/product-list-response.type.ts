import { ProductResponse } from './product-response.type';

export interface ProductListResponse {
  data: ProductResponse[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
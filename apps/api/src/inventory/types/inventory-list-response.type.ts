import { InventoryBalanceResponse } from './inventory-balance-response.type';
import { InventoryMovementResponse } from './inventory-movement-response.type';

export interface InventoryBalanceListResponse {
  data: InventoryBalanceResponse[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface InventoryMovementListResponse {
  data: InventoryMovementResponse[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
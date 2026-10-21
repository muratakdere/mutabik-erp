export interface InventoryBalanceResponse {
  id: string;
  organizationId: string;
  product: {
    id: string;
    sku: string;
    name: string;
  };
  warehouse: {
    id: string;
    code: string;
    name: string;
  };
  onHand: string;
  reserved: string;
  available: string;
}
export interface ProductResponse {
  id: string;
  organizationId: string;
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  purchasePrice: string;
  salePrice: string;
  reorderPoint: string;
  taxRate: string | null;
  isActive: boolean;
}

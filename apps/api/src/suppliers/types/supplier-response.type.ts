import { SupplierStatus } from '@prisma/client';

export interface SupplierResponse {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: SupplierStatus;
}

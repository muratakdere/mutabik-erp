import { CustomerStatus } from '@prisma/client';

export interface CustomerResponse {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: CustomerStatus;
}
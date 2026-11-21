import { RoleKey } from '@prisma/client';

export interface OrganizationContext {
  id: string;
  name: string;
  slug: string;
  role: RoleKey;
}

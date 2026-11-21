import { MembershipStatus, RoleKey } from '@prisma/client';

export interface OrganizationMemberResponse {
  membershipId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: RoleKey;
  status: MembershipStatus;
  joinedAt: string;
}

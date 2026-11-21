import { MembershipStatus } from '@prisma/client';
import { IsIn } from 'class-validator';

export class UpdateMemberStatusDto {
  @IsIn([MembershipStatus.ACTIVE, MembershipStatus.SUSPENDED])
  status!: MembershipStatus;
}

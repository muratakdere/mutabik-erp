import { RoleKey } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateMemberRoleDto {
  @IsEnum(RoleKey)
  role!: RoleKey;
}

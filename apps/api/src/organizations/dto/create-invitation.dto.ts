import { RoleKey } from '@prisma/client';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsEmail, IsEnum, MaxLength } from 'class-validator';

export class CreateInvitationDto {
  @Transform(({ value }: TransformFnParams) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsEnum(RoleKey)
  role!: RoleKey;
}

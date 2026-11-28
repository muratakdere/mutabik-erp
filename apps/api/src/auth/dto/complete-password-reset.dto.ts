import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CompletePasswordResetDto {
  @IsString()
  @MinLength(43)
  @MaxLength(43)
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

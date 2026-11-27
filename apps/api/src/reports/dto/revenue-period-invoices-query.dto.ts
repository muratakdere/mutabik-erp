import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsIn, IsOptional, Max, Min } from 'class-validator';

export class RevenuePeriodInvoicesQueryDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;

  @IsDateString()
  period!: string;

  @IsOptional()
  @IsIn(['day', 'month'])
  groupBy: 'day' | 'month' = 'day';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

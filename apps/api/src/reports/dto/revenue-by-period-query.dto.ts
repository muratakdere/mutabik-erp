import { IsDateString, IsIn, IsOptional } from 'class-validator';

export class RevenueByPeriodQueryDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;

  @IsOptional()
  @IsIn(['day', 'month'])
  groupBy: 'day' | 'month' = 'day';
}

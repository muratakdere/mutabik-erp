export interface RevenuePeriodResponse {
  period: string;
  revenue: string;
}

export interface RevenueByPeriodResponse {
  data: RevenuePeriodResponse[];
  meta: {
    from: string;
    to: string;
    groupBy: 'day' | 'month';
  };
}

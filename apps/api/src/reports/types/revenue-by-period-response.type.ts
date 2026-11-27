export interface RevenuePeriodResponse {
  period: string;
  revenue: string;
  invoiceCount: number;
}

export interface RevenueByPeriodResponse {
  data: RevenuePeriodResponse[];
  summary: {
    totalRevenue: string;
    invoiceCount: number;
  };
  meta: {
    from: string;
    to: string;
    groupBy: 'day' | 'month';
  };
}

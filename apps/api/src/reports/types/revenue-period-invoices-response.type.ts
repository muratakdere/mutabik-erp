export interface RevenuePeriodInvoicesResponse {
  data: Array<{
    invoiceId: string;
    invoiceNumber: string;
    issuedAt: string;
    customerName: string;
    salesOrderId: string;
    salesOrderNumber: string;
    grandTotal: string;
  }>;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

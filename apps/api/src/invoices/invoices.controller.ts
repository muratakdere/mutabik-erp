import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { InvoicesService } from './invoices.service';
import { InvoiceResponse } from './types/invoice-response.type';

@Controller('sales-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Post(':id/invoice')
  @RequirePermissions(PERMISSIONS.SALES_INVOICE_CREATE)
  @UseGuards(PermissionsGuard)
  createFromSalesOrder(
    @Param('id') salesOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<InvoiceResponse> {
    return this.invoicesService.createFromSalesOrder(
      organization.id,
      salesOrderId,
    );
  }
}

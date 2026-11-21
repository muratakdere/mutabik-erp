import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateSupplierInvoiceDto } from './dto/create-supplier-invoice.dto';
import { SupplierInvoicesService } from './supplier-invoices.service';
import { SupplierInvoiceResponse } from './types/supplier-invoice-response.type';

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class SupplierInvoicesController {
  constructor(
    private readonly supplierInvoicesService: SupplierInvoicesService,
  ) {}

  @Post(':id/supplier-invoice')
  @RequirePermissions(PERMISSIONS.SUPPLIER_INVOICE_CREATE)
  @UseGuards(PermissionsGuard)
  create(
    @Param('id') purchaseOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSupplierInvoiceDto,
  ): Promise<SupplierInvoiceResponse> {
    return this.supplierInvoicesService.createFromPurchaseOrder(
      organization.id,
      purchaseOrderId,
      dto,
    );
  }
}

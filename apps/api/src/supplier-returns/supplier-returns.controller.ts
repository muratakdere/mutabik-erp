import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { SupplierReturnsService } from './supplier-returns.service';
import { SupplierReturnResponse } from './types/supplier-return-response.type';

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class SupplierReturnsController {
  constructor(private readonly supplierReturnsService: SupplierReturnsService) {}

  @Post(':id/supplier-returns')
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @UseGuards(PermissionsGuard)
  create(
    @Param('id') purchaseOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSupplierReturnDto,
  ): Promise<SupplierReturnResponse> {
    return this.supplierReturnsService.createReturn(
      organization.id,
      purchaseOrderId,
      user.id,
      dto,
    );
  }
}

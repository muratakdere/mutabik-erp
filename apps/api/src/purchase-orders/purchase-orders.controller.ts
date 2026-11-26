import { Body, Controller, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  PERMISSIONS,
} from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { PurchaseOrderResponse } from './types/purchase-order-response.type';
import { PurchaseOrdersService } from './purchase-orders.service';

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrdersService: PurchaseOrdersService) {}

  @Patch(':id/approve')
  @RequirePermissions(PERMISSIONS.PURCHASE_APPROVE)
  @UseGuards(PermissionsGuard)
  approve(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PurchaseOrderResponse> {
    return this.purchaseOrdersService.approveOrder(
      organization.id,
      orderId,
      user.id,
    );
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PURCHASE_CREATE)
  @UseGuards(PermissionsGuard)
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreatePurchaseOrderDto,
  ): Promise<PurchaseOrderResponse> {
    return this.purchaseOrdersService.createDraftOrder(organization.id, dto);
  }
}

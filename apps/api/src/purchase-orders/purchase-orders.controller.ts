import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentUser } from '../auth/current-user.decorator';
import { PERMISSIONS, roleHasPermission } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { ReturnHistoryQueryDto } from '../common/dto/return-history-query.dto';
import { ListPurchaseOrdersQueryDto } from './dto/list-purchase-orders-query.dto';
import {
  SupplierReturnHistoryResponse,
  PurchaseOrderDetailResponse,
  PurchaseOrderResponse,
} from './types/purchase-order-response.type';
import { PurchaseOrderListResponse } from './types/purchase-order-list-response.type';
import { PurchaseOrdersService } from './purchase-orders.service';

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrdersService: PurchaseOrdersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PURCHASE_READ)
  @UseGuards(PermissionsGuard)
  list(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ListPurchaseOrdersQueryDto,
  ): Promise<PurchaseOrderListResponse> {
    return this.purchaseOrdersService.listOrders(organization.id, query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PURCHASE_READ)
  @UseGuards(PermissionsGuard)
  getOne(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<PurchaseOrderDetailResponse & { canCreateReturn: boolean }> {
    return this.purchaseOrdersService.getOrder(organization.id, orderId).then((order) => ({
      ...order,
      canCreateReturn: roleHasPermission(organization.role, PERMISSIONS.INVENTORY_ADJUST),
    }));
  }

  @Get(':id/supplier-returns')
  @RequirePermissions(PERMISSIONS.PURCHASE_READ)
  @UseGuards(PermissionsGuard)
  listReturns(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ReturnHistoryQueryDto,
  ): Promise<SupplierReturnHistoryResponse> {
    return this.purchaseOrdersService.listReturns(organization.id, orderId, query);
  }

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

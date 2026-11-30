import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PERMISSIONS, roleHasPermission } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { ReturnHistoryQueryDto } from '../common/dto/return-history-query.dto';
import { ListSalesOrdersQueryDto } from './dto/list-sales-orders-query.dto';
import { SalesOrdersService } from './sales-orders.service';
import { SalesOrderListResponse } from './types/sales-order-list-response.type';
import {
  CustomerReturnHistoryResponse,
  SalesOrderDetailResponse,
  SalesOrderResponse,
} from './types/sales-order-response.type';

@Controller('sales-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class SalesOrdersController {
  constructor(private readonly salesOrdersService: SalesOrdersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @UseGuards(PermissionsGuard)
  list(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ListSalesOrdersQueryDto,
  ): Promise<SalesOrderListResponse> {
    return this.salesOrdersService.listOrders(organization.id, query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @UseGuards(PermissionsGuard)
  getOne(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<SalesOrderDetailResponse & { canCreateReturn: boolean }> {
    return this.salesOrdersService.getOrder(organization.id, orderId).then((order) => ({
      ...order,
      canCreateReturn: roleHasPermission(organization.role, PERMISSIONS.INVENTORY_ADJUST),
    }));
  }

  @Get(':id/returns')
  @RequirePermissions(PERMISSIONS.SALES_READ)
  @UseGuards(PermissionsGuard)
  listReturns(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ReturnHistoryQueryDto,
  ): Promise<CustomerReturnHistoryResponse> {
    return this.salesOrdersService.listReturns(organization.id, orderId, query);
  }

  @Patch(':id/ship')
  @RequirePermissions(PERMISSIONS.SALES_APPROVE)
  @UseGuards(PermissionsGuard)
  ship(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.shipOrder(organization.id, orderId, user.id);
  }
  @Patch(':id/confirm')
  @RequirePermissions(PERMISSIONS.SALES_APPROVE)
  @UseGuards(PermissionsGuard)
  confirm(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.confirmOrder(
      organization.id,
      orderId,
      user.id,
    );
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SALES_CREATE)
  @UseGuards(PermissionsGuard)
  createDraft(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSalesOrderDto,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.createDraftOrder(organization.id, dto);
  }
}

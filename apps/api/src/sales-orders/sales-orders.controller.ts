import { Body, Controller, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { SalesOrdersService } from './sales-orders.service';
import { SalesOrderResponse } from './types/sales-order-response.type';

@Controller('sales-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class SalesOrdersController {
  constructor(private readonly salesOrdersService: SalesOrdersService) {}

  @Patch(':id/ship')
  ship(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.shipOrder(organization.id, orderId);
  }
  @Patch(':id/confirm')
  confirm(
    @Param('id') orderId: string,
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.confirmOrder(organization.id, orderId);
  }

  @Post()
  createDraft(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSalesOrderDto,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.createDraftOrder(organization.id, dto);
  }
}
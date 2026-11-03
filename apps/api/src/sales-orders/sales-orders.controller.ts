import { Body, Controller, Post, UseGuards } from '@nestjs/common';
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

  @Post()
  createDraft(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSalesOrderDto,
  ): Promise<SalesOrderResponse> {
    return this.salesOrdersService.createDraftOrder(organization.id, dto);
  }
}
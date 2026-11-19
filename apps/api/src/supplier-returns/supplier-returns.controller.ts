import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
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
  create(
    @Param('id') purchaseOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSupplierReturnDto,
  ): Promise<SupplierReturnResponse> {
    return this.supplierReturnsService.createReturn(
      organization.id,
      purchaseOrderId,
      dto,
    );
  }
}

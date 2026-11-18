import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { SupplierResponse } from './types/supplier-response.type';
import { SuppliersService } from './suppliers.service';

@Controller('suppliers')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Post()
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSupplierDto,
  ): Promise<SupplierResponse> {
    return this.suppliersService.createSupplier(organization.id, dto);
  }

  @Get()
  list(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<SupplierResponse[]> {
    return this.suppliersService.listSuppliers(organization.id);
  }

  @Patch(':id')
  update(
    @Param('id') supplierId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateSupplierDto,
  ): Promise<SupplierResponse> {
    return this.suppliersService.updateSupplier(organization.id, supplierId, dto);
  }
}

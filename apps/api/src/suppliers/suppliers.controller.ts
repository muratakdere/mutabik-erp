import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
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
  @RequirePermissions(PERMISSIONS.SUPPLIER_CREATE)
  @UseGuards(PermissionsGuard)
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateSupplierDto,
  ): Promise<SupplierResponse> {
    return this.suppliersService.createSupplier(organization.id, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SUPPLIER_READ)
  @UseGuards(PermissionsGuard)
  list(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<SupplierResponse[]> {
    return this.suppliersService.listSuppliers(organization.id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.SUPPLIER_UPDATE)
  @UseGuards(PermissionsGuard)
  update(
    @Param('id') supplierId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateSupplierDto,
  ): Promise<SupplierResponse> {
    return this.suppliersService.updateSupplier(organization.id, supplierId, dto);
  }
}

import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto';
import { WarehouseResponse } from './types/warehouse-response.type';
import { WarehousesService } from './warehouses.service';

@Controller('warehouses')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Post()
  @RequirePermissions(PERMISSIONS.WAREHOUSE_CREATE)
  @UseGuards(PermissionsGuard)
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateWarehouseDto,
  ): Promise<WarehouseResponse> {
    return this.warehousesService.createWarehouse(organization.id, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.WAREHOUSE_UPDATE)
  @UseGuards(PermissionsGuard)
  update(
    @Param('id') warehouseId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateWarehouseDto,
  ): Promise<WarehouseResponse> {
    return this.warehousesService.updateWarehouse(
      organization.id,
      warehouseId,
      dto,
    );
  }
  @Get()
  @RequirePermissions(PERMISSIONS.WAREHOUSE_READ)
  @UseGuards(PermissionsGuard)
  list(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<WarehouseResponse[]> {
    return this.warehousesService.listWarehouses(organization.id);
  }
}

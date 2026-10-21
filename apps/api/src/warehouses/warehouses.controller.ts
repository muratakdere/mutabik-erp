import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { WarehouseResponse } from './types/warehouse-response.type';
import { WarehousesService } from './warehouses.service';

@Controller('warehouses')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Post()
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateWarehouseDto,
  ): Promise<WarehouseResponse> {
    return this.warehousesService.createWarehouse(organization.id, dto);
  }

  @Get()
  list(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<WarehouseResponse[]> {
    return this.warehousesService.listWarehouses(organization.id);
  }
}
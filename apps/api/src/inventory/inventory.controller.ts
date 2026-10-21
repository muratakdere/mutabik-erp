import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { InventoryService } from './inventory.service';
import { StockAdjustmentResponse } from './types/stock-adjustment-response.type';

@Controller('inventory')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post('adjustments')
  adjustStock(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: AdjustStockDto,
  ): Promise<StockAdjustmentResponse> {
    return this.inventoryService.adjustStock(organization.id, dto);
  }
}
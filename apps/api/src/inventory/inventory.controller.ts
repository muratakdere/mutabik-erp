import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { ChangeReservationDto } from './dto/change-reservation.dto';
import { ListInventoryBalancesQueryDto } from './dto/list-inventory-balances-query.dto';
import { ListInventoryMovementsQueryDto } from './dto/list-inventory-movements-query.dto';
import { TransferStockDto } from './dto/transfer-stock.dto';
import { InventoryService } from './inventory.service';
import { InventoryTransfersService } from './inventory-transfers.service';
import {
  InventoryBalanceListResponse,
  InventoryMovementListResponse,
} from './types/inventory-list-response.type';
import { StockAdjustmentResponse } from './types/stock-adjustment-response.type';
import { StockReservationResponse } from './types/stock-reservation-response.type';
import { StockTransferResponse } from './types/stock-transfer-response.type';

@Controller('inventory')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly inventoryTransfersService: InventoryTransfersService,
  ) {}

  @Get('balances')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  @UseGuards(PermissionsGuard)
  listBalances(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ListInventoryBalancesQueryDto,
  ): Promise<InventoryBalanceListResponse> {
    return this.inventoryService.listBalances(organization.id, query);
  }

  @Get('movements')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  @UseGuards(PermissionsGuard)
  listMovements(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ListInventoryMovementsQueryDto,
  ): Promise<InventoryMovementListResponse> {
    return this.inventoryService.listMovements(organization.id, query);
  }

  @Post('reservations')
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @UseGuards(PermissionsGuard)
  changeReservation(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: ChangeReservationDto,
  ): Promise<StockReservationResponse> {
    return this.inventoryService.changeReservation(organization.id, dto);
  }

  @Post('adjustments')
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @UseGuards(PermissionsGuard)
  adjustStock(
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdjustStockDto,
  ): Promise<StockAdjustmentResponse> {
    return this.inventoryService.adjustStock(organization.id, user.id, dto);
  }

  @Post('transfers')
  @RequirePermissions(PERMISSIONS.INVENTORY_TRANSFER)
  @UseGuards(PermissionsGuard)
  transferStock(
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: TransferStockDto,
  ): Promise<StockTransferResponse> {
    return this.inventoryTransfersService.transfer(organization.id, user.id, dto);
  }
}

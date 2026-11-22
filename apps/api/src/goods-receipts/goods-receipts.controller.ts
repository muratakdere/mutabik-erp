import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateGoodsReceiptDto } from './dto/create-goods-receipt.dto';
import { GoodsReceiptsService } from './goods-receipts.service';
import { GoodsReceiptResponse } from './types/goods-receipt-response.type';

@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class GoodsReceiptsController {
  constructor(private readonly goodsReceiptsService: GoodsReceiptsService) {}

  @Post(':id/receipts')
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @UseGuards(PermissionsGuard)
  create(
    @Param('id') purchaseOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGoodsReceiptDto,
  ): Promise<GoodsReceiptResponse> {
    return this.goodsReceiptsService.createReceipt(
      organization.id,
      purchaseOrderId,
      user.id,
      dto,
    );
  }
}

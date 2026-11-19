import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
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
  create(
    @Param('id') purchaseOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateGoodsReceiptDto,
  ): Promise<GoodsReceiptResponse> {
    return this.goodsReceiptsService.createReceipt(
      organization.id,
      purchaseOrderId,
      dto,
    );
  }
}

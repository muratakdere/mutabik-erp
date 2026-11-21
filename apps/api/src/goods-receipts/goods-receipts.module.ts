import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { GoodsReceiptsController } from './goods-receipts.controller';
import { GoodsReceiptsService } from './goods-receipts.service';

@Module({
  imports: [AuthModule, InventoryModule, OrganizationsModule],
  controllers: [GoodsReceiptsController],
  providers: [GoodsReceiptsService, PermissionsGuard],
})
export class GoodsReceiptsModule {}

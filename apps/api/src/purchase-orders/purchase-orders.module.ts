import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { AuthModule } from '../auth/auth.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';

@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [PurchaseOrdersController],
  providers: [PurchaseOrdersService, PermissionsGuard],
})
export class PurchaseOrdersModule {}

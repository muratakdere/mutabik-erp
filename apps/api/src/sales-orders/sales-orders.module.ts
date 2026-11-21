import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesOrdersController } from './sales-orders.controller';
import { SalesOrdersService } from './sales-orders.service';

@Module({
  imports: [AuthModule, OrganizationsModule, InventoryModule],
  controllers: [SalesOrdersController],
  providers: [SalesOrdersService, PermissionsGuard],
})
export class SalesOrdersModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SalesOrdersController } from './sales-orders.controller';
import { SalesOrdersService } from './sales-orders.service';

@Module({
  imports: [AuthModule, AuditLogsModule, OrganizationsModule, InventoryModule],
  controllers: [SalesOrdersController],
  providers: [SalesOrdersService, PermissionsGuard],
})
export class SalesOrdersModule {}

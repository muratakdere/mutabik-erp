import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';

@Module({
  imports: [AuthModule, OrganizationsModule, AuditLogsModule],
  controllers: [PurchaseOrdersController],
  providers: [PurchaseOrdersService, PermissionsGuard],
})
export class PurchaseOrdersModule {}

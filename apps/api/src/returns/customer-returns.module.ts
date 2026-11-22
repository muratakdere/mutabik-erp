import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { CustomerReturnsController } from './customer-returns.controller';
import { CustomerReturnsService } from './customer-returns.service';

@Module({
  imports: [AuthModule, AuditLogsModule, InventoryModule, OrganizationsModule],
  controllers: [CustomerReturnsController],
  providers: [CustomerReturnsService, PermissionsGuard],
})
export class CustomerReturnsModule {}

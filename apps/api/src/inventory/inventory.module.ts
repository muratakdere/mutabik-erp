import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryTransfersService } from './inventory-transfers.service';

@Module({
  imports: [AuthModule, OrganizationsModule, AuditLogsModule],
  controllers: [InventoryController],
  providers: [InventoryService, InventoryTransfersService, PermissionsGuard],
  exports: [InventoryService],
})
export class InventoryModule {}

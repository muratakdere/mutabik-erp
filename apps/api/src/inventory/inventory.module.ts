import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [InventoryController],
  providers: [InventoryService, PermissionsGuard],
  exports: [InventoryService],
})
export class InventoryModule {}

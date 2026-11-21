import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { InventoryModule } from '../inventory/inventory.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { SupplierReturnsController } from './supplier-returns.controller';
import { SupplierReturnsService } from './supplier-returns.service';

@Module({
  imports: [AuthModule, InventoryModule, OrganizationsModule],
  controllers: [SupplierReturnsController],
  providers: [SupplierReturnsService, PermissionsGuard],
})
export class SupplierReturnsModule {}

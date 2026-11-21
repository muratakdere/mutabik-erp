import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';

@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [WarehousesController],
  providers: [WarehousesService, PermissionsGuard],
})
export class WarehousesModule {}

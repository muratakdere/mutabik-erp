import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';

@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [WarehousesController],
  providers: [WarehousesService],
})
export class WarehousesModule {}
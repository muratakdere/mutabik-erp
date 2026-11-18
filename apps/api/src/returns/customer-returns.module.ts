import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { CustomerReturnsController } from './customer-returns.controller';
import { CustomerReturnsService } from './customer-returns.service';

@Module({
  imports: [AuthModule, InventoryModule, OrganizationsModule],
  controllers: [CustomerReturnsController],
  providers: [CustomerReturnsService],
})
export class CustomerReturnsModule {}
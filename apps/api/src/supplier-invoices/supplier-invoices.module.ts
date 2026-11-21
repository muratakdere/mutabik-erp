import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { PrismaModule } from '../common/database/prisma.module';
import { SupplierInvoicesController } from './supplier-invoices.controller';
import { SupplierInvoicesService } from './supplier-invoices.service';

@Module({
  imports: [AuthModule, OrganizationsModule, PrismaModule],
  controllers: [SupplierInvoicesController],
  providers: [SupplierInvoicesService, PermissionsGuard],
})
export class SupplierInvoicesModule {}

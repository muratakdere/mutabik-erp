import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  imports: [AuthModule, OrganizationsModule],
  controllers: [CatalogController],
  providers: [CatalogService, PermissionsGuard],
})
export class CatalogModule {}

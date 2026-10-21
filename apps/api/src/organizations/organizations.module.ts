import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationContextGuard } from './organization-context.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

@Module({
  imports: [AuthModule],
  controllers: [OrganizationsController],
  providers: [OrganizationContextGuard, OrganizationsService],
  exports: [OrganizationContextGuard],
})
export class OrganizationsModule {}
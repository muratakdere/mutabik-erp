import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CurrentOrganization } from './current-organization.decorator';
import { OrganizationContextGuard } from './organization-context.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

@Module({
  imports: [AuthModule],
  controllers: [OrganizationsController],
  providers: [OrganizationContextGuard, OrganizationsService],
})
export class OrganizationsModule {}
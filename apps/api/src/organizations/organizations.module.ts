import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationContextGuard } from './organization-context.guard';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { OrganizationInvitationsService } from './organization-invitations.service';

@Module({
  imports: [AuthModule, forwardRef(() => AuditLogsModule)],
  controllers: [OrganizationsController],
  providers: [OrganizationContextGuard, OrganizationsService, OrganizationInvitationsService, PermissionsGuard],
  exports: [OrganizationContextGuard],
})
export class OrganizationsModule {}

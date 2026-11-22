import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../common/database/prisma.module';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { OrganizationsModule } from '../organizations/organizations.module';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';

@Module({
  imports: [AuthModule, forwardRef(() => OrganizationsModule), PrismaModule],
  controllers: [AuditLogsController],
  providers: [AuditLogsService, PermissionsGuard],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}

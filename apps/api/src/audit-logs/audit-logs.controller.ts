import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogListResponse } from './types/audit-log-list-response.type';

@Controller('audit-logs')
@UseGuards(JwtAuthGuard, OrganizationContextGuard, PermissionsGuard)
@RequirePermissions(PERMISSIONS.AUDIT_READ)
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  list(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<AuditLogListResponse> {
    return this.auditLogsService.list(organization.id, query);
  }
}

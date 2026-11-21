import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from './current-organization.decorator';
import { OrganizationContextGuard } from './organization-context.guard';
import { OrganizationsService } from './organizations.service';
import { OrganizationContext } from './types/organization-context.type';
import { OrganizationSummary } from './types/organization-summary.type';
import { OrganizationMemberResponse } from './types/organization-member-response.type';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';
import { UpdateMemberStatusDto } from './dto/update-member-status.dto';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<OrganizationSummary[]> {
    return this.organizationsService.listForUser(user.id);
  }

  @UseGuards(JwtAuthGuard, OrganizationContextGuard)
  @Get('context')
  context(
    @CurrentOrganization() organization: OrganizationContext,
  ): OrganizationContext {
    return organization;
  }

  @UseGuards(JwtAuthGuard, OrganizationContextGuard, PermissionsGuard)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @Get('members')
  members(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<OrganizationMemberResponse[]> {
    return this.organizationsService.listMembers(organization.id);
  }

  @UseGuards(JwtAuthGuard, OrganizationContextGuard, PermissionsGuard)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @Patch('members/:membershipId/role')
  updateMemberRole(
    @Param('membershipId') membershipId: string,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateMemberRoleDto,
  ): Promise<OrganizationMemberResponse> {
    return this.organizationsService.updateMemberRole(
      organization.id,
      membershipId,
      user.id,
      organization.role,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, OrganizationContextGuard, PermissionsGuard)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @Patch('members/:membershipId/status')
  updateMemberStatus(
    @Param('membershipId') membershipId: string,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateMemberStatusDto,
  ): Promise<OrganizationMemberResponse> {
    return this.organizationsService.updateMemberStatus(
      organization.id,
      membershipId,
      user.id,
      organization.role,
      dto,
    );
  }
}

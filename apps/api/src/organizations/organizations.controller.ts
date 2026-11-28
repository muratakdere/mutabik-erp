import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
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
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { OrganizationInvitationsService } from './organization-invitations.service';
import { VerificationTokenDto } from '../auth/dto/verification-token.dto';
import { Throttle } from '@nestjs/throttler';
import { AcceptNewInvitationDto } from './dto/accept-new-invitation.dto';

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly invitationsService: OrganizationInvitationsService,
  ) {}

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
  @Post('invitations')
  createInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateInvitationDto,
  ): Promise<{ message: string }> {
    return this.invitationsService.createInvitation(
      organization.id, user.id, dto,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('invitations/accept')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerificationTokenDto,
  ): Promise<{ organizationId: string }> {
    return this.invitationsService.acceptExistingUserInvitation(user.id, dto.token);
  }

  @Post('invitations/accept-new')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  acceptNewInvitation(
    @Body() dto: AcceptNewInvitationDto,
  ): Promise<{ organizationId: string }> {
    return this.invitationsService.acceptNewUserInvitation(dto);
  }

  @Post('invitations/details')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  invitationDetails(
    @Body() dto: VerificationTokenDto,
  ): Promise<{ email: string; organizationName: string; role: string }> {
    return this.invitationsService.getInvitationDetails(dto.token);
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

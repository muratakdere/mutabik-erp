import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from './current-organization.decorator';
import { OrganizationContextGuard } from './organization-context.guard';
import { OrganizationsService } from './organizations.service';
import { OrganizationContext } from './types/organization-context.type';
import { OrganizationSummary } from './types/organization-summary.type';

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
}
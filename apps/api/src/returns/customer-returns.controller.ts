import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateCustomerReturnDto } from './dto/create-customer-return.dto';
import { CustomerReturnsService } from './customer-returns.service';
import { CustomerReturnResponse } from './types/customer-return-response.type';

@Controller('sales-orders')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class CustomerReturnsController {
  constructor(private readonly customerReturnsService: CustomerReturnsService) {}

  @Post(':id/returns')
  @RequirePermissions(PERMISSIONS.INVENTORY_ADJUST)
  @UseGuards(PermissionsGuard)
  create(
    @Param('id') salesOrderId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCustomerReturnDto,
  ): Promise<CustomerReturnResponse> {
    return this.customerReturnsService.createReturn(
      organization.id,
      salesOrderId,
      user.id,
      dto,
    );
  }
}

import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerResponse } from './types/customer-response.type';
import { CustomersService } from './customers.service';

@Controller('customers')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateCustomerDto,
  ): Promise<CustomerResponse> {
    return this.customersService.createCustomer(organization.id, dto);
  }

  @Get()
  list(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<CustomerResponse[]> {
    return this.customersService.listCustomers(organization.id);
  }

  @Patch(':id')
  update(
    @Param('id') customerId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateCustomerDto,
  ): Promise<CustomerResponse> {
    return this.customersService.updateCustomer(organization.id, customerId, dto);
  }
}
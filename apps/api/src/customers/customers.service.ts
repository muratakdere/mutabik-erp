import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerResponse } from './types/customer-response.type';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async createCustomer(
    organizationId: string,
    dto: CreateCustomerDto,
  ): Promise<CustomerResponse> {
    try {
      const customer = await this.prisma.customer.create({
        data: { organizationId, ...dto },
      });
      return this.toResponse(customer);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Customer code already exists in this organization.');
      }
      throw error;
    }
  }

  async listCustomers(organizationId: string): Promise<CustomerResponse[]> {
    const customers = await this.prisma.customer.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
    return customers.map((customer) => this.toResponse(customer));
  }

  async updateCustomer(
    organizationId: string,
    customerId: string,
    dto: UpdateCustomerDto,
  ): Promise<CustomerResponse> {
    try {
      const result = await this.prisma.customer.updateMany({
        where: { id: customerId, organizationId },
        data: dto,
      });
      if (result.count === 0) {
        throw new NotFoundException('Customer not found.');
      }
      const customer = await this.prisma.customer.findUniqueOrThrow({
        where: { id: customerId },
      });
      return this.toResponse(customer);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Customer code already exists in this organization.');
      }
      throw error;
    }
  }

  private toResponse(customer: Prisma.CustomerGetPayload<object>): CustomerResponse {
    return {
      id: customer.id,
      organizationId: customer.organizationId,
      code: customer.code,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      notes: customer.notes,
      status: customer.status,
    };
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}
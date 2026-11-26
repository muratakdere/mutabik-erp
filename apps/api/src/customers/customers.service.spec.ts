import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { CustomersService } from './customers.service';

const customerDto: CreateCustomerDto = {
  code: 'CUST-001',
  name: 'Demo Customer',
  email: 'customer@example.com',
};

const customer = {
  id: 'customer_1',
  organizationId: 'org_1',
  code: 'CUST-001',
  name: 'Demo Customer',
  email: 'customer@example.com',
  phone: null,
  notes: null,
  status: 'ACTIVE',
};

describe('CustomersService', () => {
  it('lists only customers belonging to the active organization', async () => {
    const prisma = {
      customer: {
        findMany: jest.fn().mockResolvedValue([customer]),
      },
    } as unknown as PrismaService;
    const service = new CustomersService(prisma);

    const result = await service.listCustomers('org_1');

    expect(prisma.customer.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org_1' },
      orderBy: { createdAt: 'desc' },
    });
    expect(result).toHaveLength(1);
    expect(result[0].organizationId).toBe('org_1');
  });

  it('creates a customer with the organization context supplied by the server', async () => {
    const prisma = {
      customer: {
        create: jest.fn().mockResolvedValue(customer),
      },
    } as unknown as PrismaService;
    const service = new CustomersService(prisma);

    const result = await service.createCustomer('org_1', customerDto);

    expect(prisma.customer.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        code: 'CUST-001',
        name: 'Demo Customer',
        email: 'customer@example.com',
      },
    });
    expect(result.organizationId).toBe('org_1');
  });

  it('maps duplicate customer codes to conflict responses', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        clientVersion: '6.12.0',
        code: 'P2002',
        meta: { target: ['organizationId', 'code'] },
      },
    );
    const prisma = {
      customer: {
        create: jest.fn().mockRejectedValue(uniqueError),
      },
    } as unknown as PrismaService;
    const service = new CustomersService(prisma);

    await expect(
      service.createCustomer('org_1', customerDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

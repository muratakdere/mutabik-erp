import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { SuppliersService } from './suppliers.service';

const supplierDto: CreateSupplierDto = {
  code: 'SUP-001',
  name: 'Demo Supplier',
  email: 'supplier@example.com',
};

const supplier = {
  id: 'supplier_1',
  organizationId: 'org_1',
  code: 'SUP-001',
  name: 'Demo Supplier',
  email: 'supplier@example.com',
  phone: null,
  notes: null,
  status: 'ACTIVE',
};

describe('SuppliersService', () => {
  it('lists only suppliers belonging to the active organization', async () => {
    const prisma = {
      supplier: {
        findMany: jest.fn().mockResolvedValue([supplier]),
      },
    } as unknown as PrismaService;
    const service = new SuppliersService(prisma);

    const result = await service.listSuppliers('org_1');

    expect(prisma.supplier.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org_1' },
      orderBy: { createdAt: 'desc' },
    });
    expect(result).toHaveLength(1);
    expect(result[0].organizationId).toBe('org_1');
  });

  it('creates a supplier with the organization context supplied by the server', async () => {
    const prisma = {
      supplier: {
        create: jest.fn().mockResolvedValue(supplier),
      },
    } as unknown as PrismaService;
    const service = new SuppliersService(prisma);

    const result = await service.createSupplier('org_1', supplierDto);

    expect(prisma.supplier.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        code: 'SUP-001',
        name: 'Demo Supplier',
        email: 'supplier@example.com',
      },
    });
    expect(result.organizationId).toBe('org_1');
  });

  it('maps duplicate supplier codes to conflict responses', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        clientVersion: '6.12.0',
        code: 'P2002',
        meta: { target: ['organizationId', 'code'] },
      },
    );
    const prisma = {
      supplier: {
        create: jest.fn().mockRejectedValue(uniqueError),
      },
    } as unknown as PrismaService;
    const service = new SuppliersService(prisma);

    await expect(
      service.createSupplier('org_1', supplierDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updates a supplier only within the active organization', async () => {
    const prisma = {
      supplier: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ ...supplier, name: 'Updated Supplier' }),
      },
    } as unknown as PrismaService;
    const service = new SuppliersService(prisma);

    const result = await service.updateSupplier('org_1', 'supplier_1', { name: 'Updated Supplier' });

    expect(prisma.supplier.updateMany).toHaveBeenCalledWith({
      where: { id: 'supplier_1', organizationId: 'org_1' },
      data: { name: 'Updated Supplier' },
    });
    expect(result.name).toBe('Updated Supplier');
  });

  it('returns not found for a supplier owned by a different organization', async () => {
    const prisma = {
      supplier: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUniqueOrThrow: jest.fn(),
      },
    } as unknown as PrismaService;
    const service = new SuppliersService(prisma);

    await expect(service.updateSupplier('org_2', 'supplier_1', { name: 'Cross-tenant' }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.supplier.updateMany).toHaveBeenCalledWith({
      where: { id: 'supplier_1', organizationId: 'org_2' },
      data: { name: 'Cross-tenant' },
    });
    expect(prisma.supplier.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});

import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto';
import { WarehousesService } from './warehouses.service';

const createWarehouseDto: CreateWarehouseDto = {
  code: 'IST-01',
  name: 'Istanbul Warehouse',
};

const warehouse = {
  id: 'warehouse_1',
  organizationId: 'org_1',
  code: 'IST-01',
  name: 'Istanbul Warehouse',
  description: null,
  isActive: true,
};

describe('WarehousesService', () => {
  it('creates a warehouse with the organization context supplied by the server', async () => {
    const prisma = {
      warehouse: {
        create: jest.fn().mockResolvedValue(warehouse),
      },
    } as unknown as PrismaService;
    const service = new WarehousesService(prisma);

    const result = await service.createWarehouse('org_1', createWarehouseDto);

    expect(prisma.warehouse.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        code: 'IST-01',
        name: 'Istanbul Warehouse',
        description: undefined,
      },
    });
    expect(result.organizationId).toBe('org_1');
  });

  it('updates only a warehouse belonging to the active organization', async () => {
    const prisma = {
      warehouse: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          ...warehouse,
          name: 'Updated Warehouse',
          isActive: false,
        }),
      },
    } as unknown as PrismaService;
    const service = new WarehousesService(prisma);
    const dto: UpdateWarehouseDto = {
      name: 'Updated Warehouse',
      isActive: false,
    };

    const result = await service.updateWarehouse('org_1', 'warehouse_1', dto);

    expect(prisma.warehouse.updateMany).toHaveBeenCalledWith({
      where: { id: 'warehouse_1', organizationId: 'org_1' },
      data: dto,
    });
    expect(result.name).toBe('Updated Warehouse');
    expect(result.isActive).toBe(false);
  });

  it('returns not found when the warehouse belongs to another organization', async () => {
    const prisma = {
      warehouse: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUniqueOrThrow: jest.fn(),
      },
    } as unknown as PrismaService;
    const service = new WarehousesService(prisma);

    await expect(
      service.updateWarehouse('org_2', 'warehouse_1', { isActive: false }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.warehouse.findUniqueOrThrow).not.toHaveBeenCalled();
  });
  it('maps duplicate warehouse codes to conflict responses', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        clientVersion: '6.12.0',
        code: 'P2002',
        meta: { target: ['organizationId', 'code'] },
      },
    );
    const prisma = {
      warehouse: {
        create: jest.fn().mockRejectedValue(uniqueError),
      },
    } as unknown as PrismaService;
    const service = new WarehousesService(prisma);

    await expect(
      service.createWarehouse('org_1', createWarehouseDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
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
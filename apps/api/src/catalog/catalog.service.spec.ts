import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CatalogService } from './catalog.service';

const createProductDto = {
  sku: 'SKU-001',
  name: 'Demo Product',
  unit: 'piece',
  purchasePrice: 10.5,
  salePrice: 15.75,
};

describe('CatalogService', () => {
  it('creates a product with the organization context supplied by the server', async () => {
    const prisma = {
      product: {
        create: jest.fn().mockResolvedValue({
          id: 'product_1',
          organizationId: 'org_1',
          sku: 'SKU-001',
          name: 'Demo Product',
          description: null,
          category: null,
          unit: 'piece',
          purchasePrice: new Prisma.Decimal('10.50'),
          salePrice: new Prisma.Decimal('15.75'),
          taxRate: null,
          isActive: true,
        }),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    const result = await service.createProduct('org_1', createProductDto);

    expect(prisma.product.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        sku: 'SKU-001',
        name: 'Demo Product',
        description: undefined,
        category: undefined,
        unit: 'piece',
        purchasePrice: 10.5,
        salePrice: 15.75,
        taxRate: undefined,
      },
    });
    expect(result.organizationId).toBe('org_1');
    expect(result.salePrice).toBe('15.75');
  });

  it('scopes product list by organization id', async () => {
    const prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    await service.listProducts('org_2');

    expect(prisma.product.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org_2' },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('maps duplicate sku errors to conflict responses', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        clientVersion: '6.12.0',
        code: 'P2002',
        meta: { target: ['organizationId', 'sku'] },
      },
    );
    const prisma = {
      product: {
        create: jest.fn().mockRejectedValue(uniqueError),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    await expect(
      service.createProduct('org_1', createProductDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
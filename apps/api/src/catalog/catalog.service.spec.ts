import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CatalogService } from './catalog.service';
import { ListProductsQueryDto } from './dto/list-products-query.dto';

const createProductDto = {
  sku: 'SKU-001',
  name: 'Demo Product',
  unit: 'piece',
  purchasePrice: 10.5,
  salePrice: 15.75,
  reorderPoint: 5,
};

const product = {
  id: 'product_1',
  organizationId: 'org_1',
  sku: 'SKU-001',
  name: 'Demo Product',
  description: null,
  category: null,
  unit: 'piece',
  purchasePrice: new Prisma.Decimal('10.50'),
  salePrice: new Prisma.Decimal('15.75'),
  reorderPoint: new Prisma.Decimal('0'),
  taxRate: null,
  isActive: true,
};

describe('CatalogService', () => {
  it('creates a product with the organization context supplied by the server', async () => {
    const prisma = {
      product: {
        create: jest.fn().mockResolvedValue(product),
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
        reorderPoint: 5,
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
        count: jest.fn().mockResolvedValue(0),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    await service.listProducts('org_2', new ListProductsQueryDto());

    expect(prisma.product.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org_2' },
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 20,
    });
    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { organizationId: 'org_2' },
    });
  });

  it('applies tenant-scoped filters and pagination', async () => {
    const prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(45),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);
    const query = Object.assign(new ListProductsQueryDto(), {
      page: 2,
      limit: 10,
      search: 'kalem',
      isActive: true,
      category: 'Office',
      sortBy: 'name' as const,
      sortOrder: 'asc' as const,
    });

    const result = await service.listProducts('org_1', query);

    expect(prisma.product.findMany).toHaveBeenCalledWith({
      where: {
        organizationId: 'org_1',
        isActive: true,
        category: 'Office',
        OR: [
          { sku: { contains: 'kalem', mode: 'insensitive' } },
          { name: { contains: 'kalem', mode: 'insensitive' } },
        ],
      },
      orderBy: { name: 'asc' },
      skip: 10,
      take: 10,
    });
    expect(result.meta).toEqual({
      page: 2,
      limit: 10,
      total: 45,
      totalPages: 5,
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

  it('updates only a product belonging to the active organization', async () => {
    const prisma = {
      product: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          ...product,
          salePrice: new Prisma.Decimal('20.00'),
          isActive: false,
        }),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    const result = await service.updateProduct('org_1', 'product_1', {
      salePrice: 20,
      isActive: false,
    });

    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'product_1', organizationId: 'org_1' },
      data: { salePrice: 20, isActive: false },
    });
    expect(result.salePrice).toBe('20');
    expect(result.isActive).toBe(false);
  });

  it('returns not found when the product belongs to another organization', async () => {
    const prisma = {
      product: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUniqueOrThrow: jest.fn(),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    await expect(
      service.updateProduct('org_2', 'product_1', { salePrice: 20 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.product.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});

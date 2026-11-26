import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductListResponse } from './types/product-list-response.type';
import { ProductResponse } from './types/product-response.type';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async createProduct(
    organizationId: string,
    dto: CreateProductDto,
  ): Promise<ProductResponse> {
    try {
      const product = await this.prisma.product.create({
        data: {
          organizationId,
          sku: dto.sku,
          name: dto.name,
          description: dto.description,
          category: dto.category,
          unit: dto.unit,
          purchasePrice: dto.purchasePrice,
          salePrice: dto.salePrice,
          reorderPoint: dto.reorderPoint,
          taxRate: dto.taxRate,
        },
      });

      return this.toResponse(product);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('SKU already exists in this organization.');
      }

      throw error;
    }
  }

  async listProducts(
    organizationId: string,
    query: ListProductsQueryDto,
  ): Promise<ProductListResponse> {
    const where: Prisma.ProductWhereInput = {
      organizationId,
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.category ? { category: query.category } : {}),
      ...(query.search
        ? {
            OR: [
              { sku: { contains: query.search, mode: 'insensitive' } },
              { name: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ProductOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };
    const skip = (query.page - 1) * query.limit;

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: products.map((product) => this.toResponse(product)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async updateProduct(
    organizationId: string,
    productId: string,
    dto: UpdateProductDto,
  ): Promise<ProductResponse> {
    try {
      const result = await this.prisma.product.updateMany({
        where: { id: productId, organizationId },
        data: dto,
      });

      if (result.count === 0) {
        throw new NotFoundException('Product not found.');
      }

      const product = await this.prisma.product.findUniqueOrThrow({
        where: { id: productId },
      });

      return this.toResponse(product);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('SKU already exists in this organization.');
      }

      throw error;
    }
  }

  async getProduct(
    organizationId: string,
    productId: string,
  ): Promise<ProductResponse> {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, organizationId },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    return this.toResponse(product);
  }

  private toResponse(product: Prisma.ProductGetPayload<object>): ProductResponse {
    return {
      id: product.id,
      organizationId: product.organizationId,
      sku: product.sku,
      name: product.name,
      description: product.description,
      category: product.category,
      unit: product.unit,
      purchasePrice: product.purchasePrice.toString(),
      salePrice: product.salePrice.toString(),
      reorderPoint: product.reorderPoint.toString(),
      taxRate: product.taxRate?.toString() ?? null,
      isActive: product.isActive,
    };
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    );
  }
}

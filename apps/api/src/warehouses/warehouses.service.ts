import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { WarehouseResponse } from './types/warehouse-response.type';

@Injectable()
export class WarehousesService {
  constructor(private readonly prisma: PrismaService) {}

  async createWarehouse(
    organizationId: string,
    dto: CreateWarehouseDto,
  ): Promise<WarehouseResponse> {
    try {
      const warehouse = await this.prisma.warehouse.create({
        data: {
          organizationId,
          code: dto.code,
          name: dto.name,
          description: dto.description,
        },
      });

      return this.toResponse(warehouse);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Warehouse code already exists in this organization.',
        );
      }

      throw error;
    }
  }

  async listWarehouses(organizationId: string): Promise<WarehouseResponse[]> {
    const warehouses = await this.prisma.warehouse.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });

    return warehouses.map((warehouse) => this.toResponse(warehouse));
  }

  private toResponse(
    warehouse: Prisma.WarehouseGetPayload<object>,
  ): WarehouseResponse {
    return {
      id: warehouse.id,
      organizationId: warehouse.organizationId,
      code: warehouse.code,
      name: warehouse.name,
      description: warehouse.description,
      isActive: warehouse.isActive,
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
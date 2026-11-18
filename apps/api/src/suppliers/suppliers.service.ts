import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { SupplierResponse } from './types/supplier-response.type';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async createSupplier(
    organizationId: string,
    dto: CreateSupplierDto,
  ): Promise<SupplierResponse> {
    try {
      const supplier = await this.prisma.supplier.create({
        data: { organizationId, ...dto },
      });

      return this.toResponse(supplier);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Supplier code already exists in this organization.',
        );
      }
      throw error;
    }
  }

  async listSuppliers(organizationId: string): Promise<SupplierResponse[]> {
    const suppliers = await this.prisma.supplier.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return suppliers.map((supplier) => this.toResponse(supplier));
  }

  async updateSupplier(
    organizationId: string,
    supplierId: string,
    dto: UpdateSupplierDto,
  ): Promise<SupplierResponse> {
    try {
      const result = await this.prisma.supplier.updateMany({
        where: { id: supplierId, organizationId },
        data: dto,
      });

      if (result.count === 0) {
        throw new NotFoundException('Supplier not found.');
      }

      const supplier = await this.prisma.supplier.findUniqueOrThrow({
        where: { id: supplierId },
      });

      return this.toResponse(supplier);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Supplier code already exists in this organization.',
        );
      }
      throw error;
    }
  }

  private toResponse(supplier: Prisma.SupplierGetPayload<object>): SupplierResponse {
    return {
      id: supplier.id,
      organizationId: supplier.organizationId,
      code: supplier.code,
      name: supplier.name,
      email: supplier.email,
      phone: supplier.phone,
      notes: supplier.notes,
      status: supplier.status,
    };
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}

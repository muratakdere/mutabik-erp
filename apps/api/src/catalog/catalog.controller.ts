import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { CatalogService } from './catalog.service';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { ProductResponse } from './types/product-response.type';

@Controller('products')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Post()
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateProductDto,
  ): Promise<ProductResponse> {
    return this.catalogService.createProduct(organization.id, dto);
  }

  @Patch(':id')
  update(
    @Param('id') productId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductResponse> {
    return this.catalogService.updateProduct(organization.id, productId, dto);
  }

  @Get()
  list(
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<ProductResponse[]> {
    return this.catalogService.listProducts(organization.id);
  }
}
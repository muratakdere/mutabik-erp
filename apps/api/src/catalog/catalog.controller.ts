import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { CatalogService } from './catalog.service';
import { CreateProductDto } from './dto/create-product.dto';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductListResponse } from './types/product-list-response.type';
import { ProductResponse } from './types/product-response.type';

@Controller('products')
@UseGuards(JwtAuthGuard, OrganizationContextGuard)
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Post()
  @RequirePermissions(PERMISSIONS.PRODUCT_CREATE)
  @UseGuards(PermissionsGuard)
  create(
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: CreateProductDto,
  ): Promise<ProductResponse> {
    return this.catalogService.createProduct(organization.id, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PRODUCT_UPDATE)
  @UseGuards(PermissionsGuard)
  update(
    @Param('id') productId: string,
    @CurrentOrganization() organization: OrganizationContext,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductResponse> {
    return this.catalogService.updateProduct(organization.id, productId, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.PRODUCT_READ)
  @UseGuards(PermissionsGuard)
  getOne(
    @Param('id') productId: string,
    @CurrentOrganization() organization: OrganizationContext,
  ): Promise<ProductResponse> {
    return this.catalogService.getProduct(organization.id, productId);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.PRODUCT_READ)
  @UseGuards(PermissionsGuard)
  list(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: ListProductsQueryDto,
  ): Promise<ProductListResponse> {
    return this.catalogService.listProducts(organization.id, query);
  }
}

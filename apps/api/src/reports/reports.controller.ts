import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { RequirePermissions } from '../auth/authorization/require-permissions.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrganization } from '../organizations/current-organization.decorator';
import { OrganizationContextGuard } from '../organizations/organization-context.guard';
import { OrganizationContext } from '../organizations/types/organization-context.type';
import { ReportsService } from './reports.service';
import { TopProductsQueryDto } from './dto/top-products-query.dto';
import { TopProductsResponse } from './types/top-products-response.type';
import { RevenueByPeriodQueryDto } from './dto/revenue-by-period-query.dto';
import { RevenueByPeriodResponse } from './types/revenue-by-period-response.type';
import { SalesByCustomerQueryDto } from './dto/sales-by-customer-query.dto';
import { SalesByCustomerResponse } from './types/sales-by-customer-response.type';
import { PurchasesBySupplierQueryDto } from './dto/purchases-by-supplier-query.dto';
import { PurchasesBySupplierResponse } from './types/purchases-by-supplier-response.type';
import { InventoryValuationQueryDto } from './dto/inventory-valuation-query.dto';
import { InventoryValuationResponse } from './types/inventory-valuation-response.type';
import { LowStockQueryDto } from './dto/low-stock-query.dto';
import { LowStockResponse } from './types/low-stock-response.type';
import { RevenuePeriodInvoicesQueryDto } from './dto/revenue-period-invoices-query.dto';
import { RevenuePeriodInvoicesResponse } from './types/revenue-period-invoices-response.type';

@Controller('reports')
@UseGuards(JwtAuthGuard, OrganizationContextGuard, PermissionsGuard)
@RequirePermissions(PERMISSIONS.REPORTS_READ)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('top-products')
  topProducts(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: TopProductsQueryDto,
  ): Promise<TopProductsResponse> {
    return this.reportsService.listTopProducts(organization.id, query);
  }

  @Get('revenue-by-period')
  revenueByPeriod(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: RevenueByPeriodQueryDto,
  ): Promise<RevenueByPeriodResponse> {
    return this.reportsService.revenueByPeriod(organization.id, query);
  }

  @Get('revenue-by-period/invoices')
  revenuePeriodInvoices(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: RevenuePeriodInvoicesQueryDto,
  ): Promise<RevenuePeriodInvoicesResponse> {
    return this.reportsService.revenuePeriodInvoices(organization.id, query);
  }

  @Get('sales-by-customer')
  salesByCustomer(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: SalesByCustomerQueryDto,
  ): Promise<SalesByCustomerResponse> {
    return this.reportsService.salesByCustomer(organization.id, query);
  }

  @Get('purchases-by-supplier')
  purchasesBySupplier(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: PurchasesBySupplierQueryDto,
  ): Promise<PurchasesBySupplierResponse> {
    return this.reportsService.purchasesBySupplier(organization.id, query);
  }

  @Get('inventory-valuation')
  inventoryValuation(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: InventoryValuationQueryDto,
  ): Promise<InventoryValuationResponse> {
    return this.reportsService.inventoryValuation(organization.id, query);
  }

  @Get('low-stock')
  lowStock(
    @CurrentOrganization() organization: OrganizationContext,
    @Query() query: LowStockQueryDto,
  ): Promise<LowStockResponse> {
    return this.reportsService.lowStock(organization.id, query);
  }
}

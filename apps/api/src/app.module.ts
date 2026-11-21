import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { CustomersModule } from './customers/customers.module';
import { CustomerReturnsModule } from './returns/customer-returns.module';
import { PrismaModule } from './common/database/prisma.module';
import { HealthModule } from './health/health.module';
import { GoodsReceiptsModule } from './goods-receipts/goods-receipts.module';
import { InventoryModule } from './inventory/inventory.module';
import { InvoicesModule } from './invoices/invoices.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module';
import { SalesOrdersModule } from './sales-orders/sales-orders.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { SupplierReturnsModule } from './supplier-returns/supplier-returns.module';
import { SupplierInvoicesModule } from './supplier-invoices/supplier-invoices.module';
import { WarehousesModule } from './warehouses/warehouses.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: ['.env', '../../.env'],
      isGlobal: true,
    }),
    PrismaModule,
    HealthModule,
    GoodsReceiptsModule,
    InventoryModule,
    InvoicesModule,
    AuthModule,
    CatalogModule,
    CustomersModule,
    CustomerReturnsModule,
    OrganizationsModule,
    PurchaseOrdersModule,
    SalesOrdersModule,
    SuppliersModule,
    SupplierReturnsModule,
    SupplierInvoicesModule,
    WarehousesModule,
  ],
})
export class AppModule {}

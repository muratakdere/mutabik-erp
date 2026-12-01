import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Request } from 'express';
import { AuthModule } from './auth/auth.module';
import { TokenService } from './auth/token.service';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { CatalogModule } from './catalog/catalog.module';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { CustomerReturnsModule } from './returns/customer-returns.module';
import { PrismaModule } from './common/database/prisma.module';
import { PrismaService } from './common/database/prisma.service';
import { createRateLimitTracker } from './common/rate-limit-tracker';
import { validateEnvironment } from './common/config/validate-env';
import { HealthModule } from './health/health.module';
import { GoodsReceiptsModule } from './goods-receipts/goods-receipts.module';
import { InventoryModule } from './inventory/inventory.module';
import { InvoicesModule } from './invoices/invoices.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module';
import { ReportsModule } from './reports/reports.module';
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
      validate: validateEnvironment,
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule, PrismaModule, AuthModule],
      inject: [ConfigService, TokenService, PrismaService],
      useFactory: (
        configService: ConfigService,
        tokenService: TokenService,
        prisma: PrismaService,
      ) => {
        const tracker = createRateLimitTracker(tokenService, prisma);
        return {
          throttlers: [
            {
              name: 'default',
              ttl: 60_000,
              limit: 60,
            },
          ],
          getTracker: (request: Record<string, unknown>) =>
            tracker(request as unknown as Request),
          storage: new ThrottlerStorageRedisService(
            configService.getOrThrow<string>('REDIS_URL'),
          ),
        };
      },
    }),
    PrismaModule,
    AuditLogsModule,
    HealthModule,
    GoodsReceiptsModule,
    InventoryModule,
    InvoicesModule,
    AuthModule,
    CatalogModule,
    CustomersModule,
    DashboardModule,
    CustomerReturnsModule,
    OrganizationsModule,
    PurchaseOrdersModule,
    ReportsModule,
    SalesOrdersModule,
    SuppliersModule,
    SupplierReturnsModule,
    SupplierInvoicesModule,
    WarehousesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}

-- CreateEnum
CREATE TYPE "CustomerReturnStatus" AS ENUM ('COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "customer_returns" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "returnNumber" TEXT NOT NULL,
    "status" "CustomerReturnStatus" NOT NULL DEFAULT 'COMPLETED',
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_return_items" (
    "id" TEXT NOT NULL,
    "customerReturnId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productSku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_returns_organizationId_salesOrderId_idx" ON "customer_returns"("organizationId", "salesOrderId");

-- CreateIndex
CREATE INDEX "customer_returns_organizationId_status_idx" ON "customer_returns"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "customer_returns_organizationId_returnNumber_key" ON "customer_returns"("organizationId", "returnNumber");

-- CreateIndex
CREATE INDEX "customer_return_items_customerReturnId_idx" ON "customer_return_items"("customerReturnId");

-- CreateIndex
CREATE INDEX "customer_return_items_productId_idx" ON "customer_return_items"("productId");

-- AddForeignKey
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_returns" ADD CONSTRAINT "customer_returns_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "sales_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_return_items" ADD CONSTRAINT "customer_return_items_customerReturnId_fkey" FOREIGN KEY ("customerReturnId") REFERENCES "customer_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_return_items" ADD CONSTRAINT "customer_return_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

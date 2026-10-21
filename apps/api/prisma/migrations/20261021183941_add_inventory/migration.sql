-- CreateEnum
CREATE TYPE "InventoryMovementType" AS ENUM ('PURCHASE_RECEIPT', 'SALE_SHIPMENT', 'CUSTOMER_RETURN', 'SUPPLIER_RETURN', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "inventory_balances" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "onHand" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "type" "InventoryMovementType" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "onHandDelta" DECIMAL(14,3) NOT NULL,
    "reservedDelta" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reason" TEXT,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_balances_organizationId_warehouseId_idx" ON "inventory_balances"("organizationId", "warehouseId");

-- CreateIndex
CREATE INDEX "inventory_balances_organizationId_productId_idx" ON "inventory_balances"("organizationId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_balances_organizationId_productId_warehouseId_key" ON "inventory_balances"("organizationId", "productId", "warehouseId");

-- CreateIndex
CREATE INDEX "inventory_movements_organizationId_createdAt_idx" ON "inventory_movements"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_movements_organizationId_productId_warehouseId_cr_idx" ON "inventory_movements"("organizationId", "productId", "warehouseId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_movements_organizationId_referenceType_referenceI_idx" ON "inventory_movements"("organizationId", "referenceType", "referenceId");

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce stock invariants at the PostgreSQL level.
ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "inventory_balances_on_hand_non_negative"
  CHECK ("onHand" >= 0);

ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "inventory_balances_reserved_non_negative"
  CHECK ("reserved" >= 0);

ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "inventory_balances_reserved_not_above_on_hand"
  CHECK ("reserved" <= "onHand");

ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "inventory_movements_quantity_positive"
  CHECK ("quantity" > 0);
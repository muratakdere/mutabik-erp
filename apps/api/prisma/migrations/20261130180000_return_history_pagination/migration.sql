CREATE INDEX "customer_returns_organizationId_salesOrderId_createdAt_id_idx"
ON "customer_returns"("organizationId", "salesOrderId", "createdAt", "id");

DROP INDEX "supplier_returns_organizationId_purchaseOrderId_createdAt_idx";
CREATE INDEX "supplier_returns_org_order_created_id_idx"
ON "supplier_returns"("organizationId", "purchaseOrderId", "createdAt", "id");

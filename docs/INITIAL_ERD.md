# Mutabik Initial ERD

This document defines the first database model draft for Mutabik.

It is not the final Prisma schema. The goal is to agree on the main entities, relationships, tenant boundaries, and database constraints before implementation.

## 1. Design Principles

### Tenant-owned data

Most business tables belong to an organization and must include `organizationId`.

Examples:

- products
- warehouses
- stock_balances
- inventory_movements
- customers
- suppliers
- purchase_orders
- sales_orders

### Global data

Some tables are global and do not belong to a single organization.

Examples:

- users
- system permissions
- default role definitions, if we keep them global

### Membership-based access

A user accesses an organization through a membership.

```text
users -> memberships -> organizations
```

The user's role and permissions are evaluated through the membership for the active organization.

### Database-level protection

Application-level filtering is not enough for tenant isolation.

Where practical, foreign keys should include `organizationId` so a row in one organization cannot reference a row from another organization.

Example:

```text
stock_balances.organizationId + productId
  -> products.organizationId + id

stock_balances.organizationId + warehouseId
  -> warehouses.organizationId + id
```

This prevents cross-tenant references at the database level.

## 2. Identity and Tenant Tables

### users

Global user account table.

Fields:

```text
id
email
passwordHash
firstName
lastName
status
createdAt
updatedAt
```

Constraints:

```text
unique(email)
```

Notes:

- A user can belong to multiple organizations.
- Password reset and refresh-token storage can be added after the basic auth model is implemented.

### organizations

Tenant/company table.

Fields:

```text
id
name
slug
status
createdAt
updatedAt
```

Constraints:

```text
unique(slug)
```

Notes:

- `slug` can be used for URLs or organization switching later.
- Business data is scoped by `organizationId`.

### memberships

Connects users to organizations.

Fields:

```text
id
organizationId
userId
roleId
status
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, userId)
```

Relationships:

```text
memberships.organizationId -> organizations.id
memberships.userId -> users.id
memberships.roleId -> roles.id
```

Notes:

- Role belongs to membership, not directly to user.
- A user can have different roles in different organizations.

## 3. Authorization Tables

### roles

Named permission groups.

Fields:

```text
id
key
name
description
isSystem
createdAt
updatedAt
```

Constraints:

```text
unique(key)
```

Examples:

```text
OWNER
ADMIN
SALES_MANAGER
SALES_REP
PURCHASE_MANAGER
WAREHOUSE_MANAGER
ACCOUNTANT
VIEWER
```

V1 decision:

- Start with system-defined roles.
- Avoid custom organization-specific role builder in early V1.

### permissions

Atomic authorization actions.

Fields:

```text
id
key
description
createdAt
updatedAt
```

Constraints:

```text
unique(key)
```

Examples:

```text
product.read
product.create
inventory.adjust
sales.create
purchase.approve
users.manage
```

### role_permissions

Join table between roles and permissions.

Fields:

```text
roleId
permissionId
```

Constraints:

```text
primaryKey(roleId, permissionId)
```

Relationships:

```text
role_permissions.roleId -> roles.id
role_permissions.permissionId -> permissions.id
```

## 4. Catalog Tables

### product_categories

Organization-scoped product category table.

Fields:

```text
id
organizationId
name
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, name)
unique(organizationId, id)
```

### units

Organization-scoped unit table.

Fields:

```text
id
organizationId
name
symbol
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, symbol)
unique(organizationId, id)
```

Examples:

```text
piece / pcs
kilogram / kg
meter / m
box / box
```

### products

Organization-scoped product table.

Fields:

```text
id
organizationId
categoryId
unitId
sku
name
description
purchasePrice
salePrice
taxRate
isActive
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, sku)
unique(organizationId, id)
```

Relationships:

```text
products.organizationId -> organizations.id
products.organizationId + categoryId -> product_categories.organizationId + id
products.organizationId + unitId -> units.organizationId + id
```

Notes:

- Product does not store total stock.
- Stock is managed by inventory tables.

## 5. Warehouse and Inventory Tables

### warehouses

Organization-scoped warehouse table.

Fields:

```text
id
organizationId
name
code
address
isActive
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, code)
unique(organizationId, id)
```

### stock_balances

Current stock state for one product in one warehouse.

Fields:

```text
id
organizationId
productId
warehouseId
onHand
reserved
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, productId, warehouseId)
unique(organizationId, id)
check(onHand >= 0)
check(reserved >= 0)
check(reserved <= onHand)
```

Relationships:

```text
stock_balances.organizationId + productId -> products.organizationId + id
stock_balances.organizationId + warehouseId -> warehouses.organizationId + id
```

Derived value:

```text
available = onHand - reserved
```

Notes:

- `available` can be calculated instead of stored in V1.
- Critical updates should happen inside database transactions.

### inventory_movements

Historical stock movement table.

Fields:

```text
id
organizationId
productId
warehouseId
movementType
quantity
reason
referenceType
referenceId
createdByUserId
createdAt
```

Constraints:

```text
unique(organizationId, id)
check(quantity > 0)
```

Relationships:

```text
inventory_movements.organizationId + productId -> products.organizationId + id
inventory_movements.organizationId + warehouseId -> warehouses.organizationId + id
inventory_movements.createdByUserId -> users.id
```

Movement types:

```text
PURCHASE_RECEIPT
SALE_SHIPMENT
CUSTOMER_RETURN
SUPPLIER_RETURN
TRANSFER_IN
TRANSFER_OUT
ADJUSTMENT
```

Notes:

- Movements are append-only business history.
- They explain why stock changed.

### stock_reservations

Tracks stock reserved for sales orders.

Fields:

```text
id
organizationId
salesOrderId
salesOrderItemId
productId
warehouseId
quantity
status
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
check(quantity > 0)
```

Relationships:

```text
stock_reservations.organizationId + productId -> products.organizationId + id
stock_reservations.organizationId + warehouseId -> warehouses.organizationId + id
stock_reservations.organizationId + salesOrderId -> sales_orders.organizationId + id
stock_reservations.organizationId + salesOrderItemId -> sales_order_items.organizationId + id
```

Statuses:

```text
ACTIVE
RELEASED
CONSUMED
CANCELLED
```

## 6. Partner Tables

### customers

Organization-scoped customer table.

Fields:

```text
id
organizationId
name
email
phone
taxNumber
status
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
```

### suppliers

Organization-scoped supplier table.

Fields:

```text
id
organizationId
name
email
phone
taxNumber
status
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
```

### addresses

Shared address table for customers and suppliers.

Fields:

```text
id
organizationId
ownerType
ownerId
label
line1
line2
city
district
postalCode
country
createdAt
updatedAt
```

Notes:

- `ownerType` can be CUSTOMER or SUPPLIER.
- If polymorphic ownership becomes awkward, split into `customer_addresses` and `supplier_addresses`.

## 7. Purchasing Tables

### purchase_orders

Supplier purchase order header.

Fields:

```text
id
organizationId
supplierId
orderNumber
status
orderDate
approvedAt
approvedByUserId
createdByUserId
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, orderNumber)
unique(organizationId, id)
```

Relationships:

```text
purchase_orders.organizationId + supplierId -> suppliers.organizationId + id
purchase_orders.createdByUserId -> users.id
purchase_orders.approvedByUserId -> users.id
```

Statuses:

```text
DRAFT
PENDING_APPROVAL
APPROVED
PARTIALLY_RECEIVED
RECEIVED
CANCELLED
```

### purchase_order_items

Purchase order lines.

Fields:

```text
id
organizationId
purchaseOrderId
productId
quantityOrdered
quantityReceived
unitPrice
taxRate
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
check(quantityOrdered > 0)
check(quantityReceived >= 0)
check(quantityReceived <= quantityOrdered)
```

Relationships:

```text
purchase_order_items.organizationId + purchaseOrderId -> purchase_orders.organizationId + id
purchase_order_items.organizationId + productId -> products.organizationId + id
```

### goods_receipts

Records that purchased goods physically arrived.

Fields:

```text
id
organizationId
purchaseOrderId
warehouseId
receiptNumber
receivedAt
receivedByUserId
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, receiptNumber)
unique(organizationId, id)
```

Relationships:

```text
goods_receipts.organizationId + purchaseOrderId -> purchase_orders.organizationId + id
goods_receipts.organizationId + warehouseId -> warehouses.organizationId + id
goods_receipts.receivedByUserId -> users.id
```

### goods_receipt_items

Goods receipt lines.

Fields:

```text
id
organizationId
goodsReceiptId
purchaseOrderItemId
productId
quantityReceived
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
check(quantityReceived > 0)
```

Relationships:

```text
goods_receipt_items.organizationId + goodsReceiptId -> goods_receipts.organizationId + id
goods_receipt_items.organizationId + purchaseOrderItemId -> purchase_order_items.organizationId + id
goods_receipt_items.organizationId + productId -> products.organizationId + id
```

## 8. Sales Tables

### sales_orders

Customer sales order header.

Fields:

```text
id
organizationId
customerId
orderNumber
status
orderDate
approvedAt
approvedByUserId
createdByUserId
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, orderNumber)
unique(organizationId, id)
```

Relationships:

```text
sales_orders.organizationId + customerId -> customers.organizationId + id
sales_orders.createdByUserId -> users.id
sales_orders.approvedByUserId -> users.id
```

Statuses:

```text
DRAFT
PENDING_APPROVAL
APPROVED
RESERVED
PARTIALLY_SHIPPED
SHIPPED
CANCELLED
```

### sales_order_items

Sales order lines.

Fields:

```text
id
organizationId
salesOrderId
productId
warehouseId
quantityOrdered
quantityReserved
quantityShipped
unitPrice
taxRate
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
check(quantityOrdered > 0)
check(quantityReserved >= 0)
check(quantityShipped >= 0)
check(quantityReserved <= quantityOrdered)
check(quantityShipped <= quantityOrdered)
```

Relationships:

```text
sales_order_items.organizationId + salesOrderId -> sales_orders.organizationId + id
sales_order_items.organizationId + productId -> products.organizationId + id
sales_order_items.organizationId + warehouseId -> warehouses.organizationId + id
```

### shipments

Records that sold goods physically left the warehouse.

Fields:

```text
id
organizationId
salesOrderId
warehouseId
shipmentNumber
shippedAt
shippedByUserId
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, shipmentNumber)
unique(organizationId, id)
```

Relationships:

```text
shipments.organizationId + salesOrderId -> sales_orders.organizationId + id
shipments.organizationId + warehouseId -> warehouses.organizationId + id
shipments.shippedByUserId -> users.id
```

### shipment_items

Shipment lines.

Fields:

```text
id
organizationId
shipmentId
salesOrderItemId
productId
quantityShipped
createdAt
updatedAt
```

Constraints:

```text
unique(organizationId, id)
check(quantityShipped > 0)
```

Relationships:

```text
shipment_items.organizationId + shipmentId -> shipments.organizationId + id
shipment_items.organizationId + salesOrderItemId -> sales_order_items.organizationId + id
shipment_items.organizationId + productId -> products.organizationId + id
```

## 9. Audit and Notification Tables

### audit_logs

Records critical business actions.

Fields:

```text
id
organizationId
userId
action
entityType
entityId
before
after
metadata
createdAt
```

Relationships:

```text
audit_logs.organizationId -> organizations.id
audit_logs.userId -> users.id
```

Notes:

- `before`, `after`, and `metadata` can be JSONB.
- Audit logs should be append-only.

### notifications

In-app user notifications.

Fields:

```text
id
organizationId
userId
type
title
message
readAt
createdAt
```

Relationships:

```text
notifications.organizationId -> organizations.id
notifications.userId -> users.id
```

## 10. Initial Relationship Overview

```text
users
  -> memberships
      -> organizations
      -> roles
          -> role_permissions
              -> permissions

organizations
  -> products
  -> warehouses
  -> customers
  -> suppliers
  -> stock_balances
  -> inventory_movements
  -> purchase_orders
      -> purchase_order_items
      -> goods_receipts
          -> goods_receipt_items
  -> sales_orders
      -> sales_order_items
      -> stock_reservations
      -> shipments
          -> shipment_items
  -> audit_logs
  -> notifications
```

## 11. Important Indexes

Indexes to consider early:

```text
memberships(userId, organizationId)
products(organizationId, sku)
products(organizationId, name)
warehouses(organizationId, code)
stock_balances(organizationId, productId, warehouseId)
inventory_movements(organizationId, productId, warehouseId, createdAt)
purchase_orders(organizationId, status, createdAt)
sales_orders(organizationId, status, createdAt)
audit_logs(organizationId, entityType, entityId, createdAt)
notifications(organizationId, userId, readAt)
```

## 12. Open Decisions

These decisions should be finalized before writing the Prisma schema:

- Should `roles` be global only, or should we support organization-specific custom roles later with nullable `organizationId`?
- Should addresses use a polymorphic `ownerType + ownerId` model, or separate customer/supplier address tables?
- Should order numbers be generated by the backend, or configurable per organization later?
- Should purchase and sales approvals be mandatory for all orders in V1, or optional per organization later?
- Should `available` stock remain derived only, or should it be stored for query performance later?

## 13. V1 Simplification Decisions

To keep V1 manageable:

- Use global system-defined roles.
- Keep addresses simple.
- Keep invoice records out of the first implementation slice.
- Keep Redis unused until a real cache or background job need appears.
- Start with direct SQL/Prisma queries for reports.
- Add caching only after measuring or identifying expensive queries.

# Mutabik Domain Glossary

This document defines the core business terms used in Mutabik. The goal is to keep language consistent across code, database tables, API contracts, tests, and documentation.

## Tenant and Identity

### Organization

An organization is a company using Mutabik. Most business data belongs to one organization.

Rules:

- Organization-owned data must not be visible to another organization.
- Tenant isolation is a security requirement.
- Tenant-owned tables should include `organizationId`.

### User

A user is a person who can log in to Mutabik.

Rules:

- A user is global.
- A user may belong to more than one organization.
- A user's permissions depend on membership in the active organization.

### Membership

A membership connects a user to an organization and defines the user's role in that organization.

Example:

```text
User: murat@example.com
Organization: Demo Company
Role: OWNER
```

Rules:

- Role assignment belongs to membership, not directly to user.
- A user can have different roles in different organizations.

### Active Organization

The active organization is the organization context of the current request.

Rules:

- Every tenant-scoped request must know the active organization.
- Queries must be scoped by the active organization.
- Cross-organization access must be rejected.

## Authorization

### Role

A role is a named group of permissions.

Examples:

- OWNER
- ADMIN
- SALES_MANAGER
- SALES_REP
- PURCHASE_MANAGER
- WAREHOUSE_MANAGER
- ACCOUNTANT
- VIEWER

Rules:

- Roles make permission management easier.
- Endpoints should check permissions, not hardcoded role names.
- V1 starts with system-defined roles.

### Permission

A permission is a specific allowed action.

Examples:

- product.read
- product.create
- product.update
- inventory.read
- inventory.adjust
- sales.create
- sales.approve
- purchase.create
- purchase.approve
- reports.read
- users.manage

Rules:

- Permissions are the main authorization unit.
- Roles grant permissions.
- API guards enforce permissions.

## Catalog

### Product

A product is an item that can be purchased, stored, sold, or tracked.

Important fields:

- SKU
- Name
- Description
- Category
- Unit
- Purchase price
- Sale price
- Tax rate
- Active status

Rules:

- SKU must be unique inside an organization.
- Product records should not store total stock as a simple `stock` field.
- Stock belongs to inventory, not catalog.

### SKU

SKU means Stock Keeping Unit. It is the business identifier used to distinguish products.

Rules:

- SKU must be unique per organization.
- Two different organizations may use the same SKU.

### Category

A category groups products for browsing, filtering, and reporting.

### Unit

A unit describes how product quantity is measured.

Examples:

- piece
- kg
- meter
- box

## Warehousing and Inventory

### Warehouse

A warehouse is a physical or operational place where stock is stored.

Rules:

- Warehouses belong to an organization.
- Stock balances are tracked per product and warehouse.

### Stock Balance

A stock balance is the current inventory state for one product in one warehouse.

Conceptual key:

```text
organization + product + warehouse
```

Important fields:

- onHand
- reserved

Derived value:

```text
available = onHand - reserved
```

Rules:

- Stock balance is the current state.
- Inventory movement is the history.
- Critical updates must be transactionally safe.

### On Hand Stock

On hand stock is the physical quantity currently available in a warehouse.

### Reserved Stock

Reserved stock is the quantity allocated to sales orders but not shipped yet.

Rules:

- Reservation does not reduce physical stock.
- Reservation reduces available stock.

### Available Stock

Available stock is the quantity that can still be sold or reserved.

Formula:

```text
available = onHand - reserved
```

Rules:

- Sales reservations must not make available stock negative.
- Overselling must be prevented.

### Inventory Movement

An inventory movement is a historical record of a stock change.

Movement types:

- PURCHASE_RECEIPT
- SALE_SHIPMENT
- CUSTOMER_RETURN
- SUPPLIER_RETURN
- TRANSFER_IN
- TRANSFER_OUT
- ADJUSTMENT

Rules:

- Every stock-changing operation should create an inventory movement.
- Movements explain why stock changed.
- Movements are important for auditing and reports.

### Stock Adjustment

A stock adjustment is a manual correction to inventory.

Rules:

- Adjustments require proper permission.
- Adjustments create inventory movements.
- Adjustments should be audit logged.

### Stock Transfer

A stock transfer moves stock from one warehouse to another.

Rules:

- Transfer out decreases stock in the source warehouse.
- Transfer in increases stock in the destination warehouse.
- Both sides should be transactionally consistent.

## Partners

### Customer

A customer is a person or company that buys products from the organization.

Important data:

- Name
- Contact information
- Addresses
- Status
- Sales history

### Supplier

A supplier is a person or company that provides products to the organization.

Important data:

- Name
- Contact information
- Addresses
- Status
- Purchase history

## Purchasing

### Purchase Order

A purchase order is a request to buy products from a supplier.

Rules:

- Creating a purchase order does not increase stock.
- Stock increases only after goods receipt.
- Purchase orders have a status workflow.

### Purchase Order Item

A purchase order item is a product line inside a purchase order.

### Goods Receipt

A goods receipt records that ordered goods physically arrived.

Rules:

- Goods receipt increases on hand stock.
- Goods receipt creates inventory movements.
- Goods receipt may be partial.

### Partial Receiving

Partial receiving means only part of a purchase order arrives.

Example:

```text
Ordered: 100
Received now: 60
Remaining: 40
Status: PARTIALLY_RECEIVED
```

## Sales

### Quotation

A quotation is a non-binding offer sent to a customer.

Rules:

- A quotation does not reserve stock.
- A quotation does not reduce stock.
- A quotation may later become a sales order.

### Sales Order

A sales order is a confirmed customer order.

Rules:

- A sales order may reserve stock.
- Reservation reduces available stock.
- Shipment reduces on hand stock.

### Sales Order Item

A sales order item is a product line inside a sales order.

### Stock Reservation

A stock reservation allocates available stock to a sales order.

Rules:

- Reservation increases reserved stock.
- Reservation must not make available stock negative.
- Reservation should be linked to the sales order.

### Shipment

A shipment records that products physically left the warehouse.

Rules:

- Shipment decreases on hand stock.
- Shipment releases the related reservation.
- Shipment creates inventory movements.

## Returns

### Customer Return

A customer return records products returned by a customer.

Rules:

- It may increase stock if returned goods are sellable.
- It creates inventory movements when stock changes.

### Supplier Return

A supplier return records products sent back to a supplier.

Rules:

- It decreases stock when goods physically leave.
- It creates inventory movements.

## Invoicing

### Invoice Record

An invoice record is an internal ERP document representing a commercial invoice.

Rules:

- V1 invoice records are not official Turkey e-Fatura or e-Arsiv documents.
- Invoice records should stay simple in V1.
- Full accounting is out of scope.

## Audit and Notifications

### Audit Log

An audit log records important actions in the system.

Examples:

- Product price changed
- Inventory adjusted
- Sales order approved
- Purchase order approved
- User role changed

Important fields:

- Organization
- User
- Action
- Entity
- Entity id
- Before state
- After state
- Timestamp
- Request metadata

### Notification

A notification informs users about an operational event.

Examples:

- Low stock
- Purchase approval required
- Sales approval required

V1 starts with in-app notifications only.

## Reporting

### Dashboard

The dashboard shows high-level operational metrics.

Examples:

- Revenue
- Sales orders
- Purchase orders
- Inventory value
- Low-stock products
- Top-selling products
- Recent transactions

### Report

A report is a more detailed query or summary for business analysis.

Examples:

- Revenue by period
- Sales by product
- Sales by customer
- Purchases by supplier
- Inventory valuation
- Low stock
- Stock movements

# Mutabik Project Blueprint

## 1. Product Definition

Mutabik is a multi-tenant, cloud-based business management platform for small and medium-sized businesses.

The first production-ready version focuses on:

- Inventory management
- Warehouse operations
- Purchasing workflow
- Sales workflow
- Role-based operations
- Tenant-safe data isolation

Mutabik is not intended to be a full accounting, payroll, banking, or official e-invoicing system in V1.

## 2. Target Users

The target users are small and medium-sized businesses that need to track:

- Products
- Warehouses
- Stock levels
- Purchase orders
- Sales orders
- Stock reservations
- Stock movements
- Basic operational reports

## 3. Core Problem

Many small businesses manage stock, purchasing, and sales with spreadsheets or disconnected tools.

Mutabik aims to provide a single system where a business can answer questions such as:

- Which products do we sell or buy?
- How much stock do we have in each warehouse?
- How much stock is reserved for sales orders?
- How much stock is actually available to sell?
- Which purchase orders are waiting to be received?
- Which sales orders are waiting to be shipped?
- Who performed a critical action and when?

## 4. V1 Core Scope

V1 should deliver a small but solid ERP core instead of a broad but shallow system.

Included in V1 core:

- Authentication
- Organizations
- Organization memberships
- Permission-based authorization
- Products
- Warehouses
- Inventory balances
- Inventory movements
- Stock adjustments
- Stock transfers
- Purchase orders
- Purchase approvals
- Goods receipts
- Partial receiving
- Sales orders
- Stock reservations
- Shipments
- Basic audit logging
- Basic dashboard and reports

## 5. Explicitly Out of Scope for V1

The following areas are intentionally excluded from V1:

- Official Turkey e-Fatura / e-Arsiv integration
- Full accounting
- Payroll
- Bank integrations
- Payment collection
- Advanced tax compliance
- Manufacturing / MRP
- Bill of Materials
- Production orders
- Microservices
- Kubernetes
- Kafka
- Elasticsearch
- Advanced custom role builder

These can be reconsidered only after the V1 production core is stable.

## 6. High-Level Technical Decisions

Initial architecture decisions:

- Architecture: modular monolith
- Backend: NestJS REST API
- Frontend: Next.js admin application
- Language: TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Cache / async dependency: Redis, added only when needed
- Local development: Docker Compose
- API documentation: Swagger / OpenAPI
- Production target: AWS ECS/Fargate with RDS PostgreSQL

## 7. Multi-Tenancy Decision

Initial tenant model:

- Shared PostgreSQL database
- Shared database schema
- Tenant-owned rows scoped by `organizationId`

Reasons:

- Practical for a solo developer
- Works well with Prisma
- Easier local development
- Easier migrations
- Lower production operations cost
- Still realistic for a SaaS portfolio project

Required safeguards:

- Every tenant-owned table must include `organizationId`
- Unique constraints must be scoped by organization where needed
- Queries must be scoped by the active organization
- Tenant isolation must be covered by tests
- Cross-organization access must be treated as a security bug

## 8. Authorization Decision

Authorization will be permission-based RBAC.

Users do not receive permissions directly. A user belongs to an organization through a membership, and that membership has a role.

Conceptual model:

```text
User
Organization
Membership
Role
Permission
```

Example roles:

- OWNER
- ADMIN
- SALES_MANAGER
- SALES_REP
- PURCHASE_MANAGER
- WAREHOUSE_MANAGER
- ACCOUNTANT
- VIEWER

Example permissions:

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

Controllers should check permissions, not hardcoded role names.

## 9. Inventory Principles

Inventory must not be implemented as a simple `product.stock` field.

The system should model:

- On hand stock
- Reserved stock
- Available stock
- Inventory movements
- Stock transfers
- Adjustments
- Stock reservations

Important rule:

```text
available = onHand - reserved
```

Stock changes must be traceable through inventory movements.

Example movement types:

- PURCHASE_RECEIPT
- SALE_SHIPMENT
- CUSTOMER_RETURN
- SUPPLIER_RETURN
- TRANSFER_IN
- TRANSFER_OUT
- ADJUSTMENT

Inventory operations must use database transactions where consistency matters.

## 10. Purchasing Principles

Target workflow:

```text
Purchase Order
  -> Approval
  -> Goods Receipt
  -> Inventory Movement
```

Rules:

- Creating a purchase order must not increase physical stock.
- Goods receipt increases physical stock.
- Partial receiving must be supported.
- Invalid state transitions must be rejected.
- Inventory updates and receipt records must be transactionally consistent.

## 11. Sales Principles

Target workflow:

```text
Sales Order
  -> Stock Reservation
  -> Shipment
  -> Inventory Movement
```

Rules:

- Creating a sales order may reserve stock.
- Reservation reduces available stock but not on hand stock.
- Shipment reduces on hand stock and releases the related reservation.
- Overselling must be prevented.
- Critical operations must be transactionally safe.

## 12. Initial Backend Module Boundaries

Proposed NestJS modules:

```text
auth
organizations
users
authorization
catalog
warehouses
inventory
partners
purchasing
sales
returns
invoicing
reports
audit
notifications
```

Shared technical areas:

```text
common/config
common/database
common/errors
common/decorators
common/guards
common/pagination
common/logging
```

Notes:

- `catalog` owns products, categories, and units.
- `inventory` owns stock balances, movements, reservations, transfers, and adjustments.
- `purchasing`, `sales`, and `returns` must not modify stock directly. They should call inventory use cases.
- `partners` can start with customers and suppliers together, then split later if needed.
- `invoicing` should remain simple in V1 and should not become official accounting.

## 13. Milestones

### Milestone 0: Blueprint

- Product definition
- Scope boundaries
- Architecture decisions
- Domain glossary
- Initial ERD
- Backend module boundaries

### Milestone 1: Project Foundation

- Repository setup
- Backend setup
- Frontend setup
- Docker Compose
- PostgreSQL
- Redis container, unused until needed
- Environment configuration
- Prisma setup
- Health check endpoint

### Milestone 2: Auth and Organization

- Register
- Login
- Password hashing
- Access token
- Refresh token
- Organization creation
- Membership model
- Active organization context
- Tenant isolation tests

### Milestone 3: Authorization

- Default roles
- Permissions
- Role-permission mapping
- Permission guard
- Unauthorized access tests

### Milestone 4: Catalog and Warehouses

- Product management
- Organization-scoped SKU uniqueness
- Warehouse management
- Pagination
- Filtering
- Sorting
- Duplicate SKU tests

### Milestone 5: Inventory Core

- Stock balances
- Inventory movements
- Adjustments
- Transfers
- Reservations
- Insufficient stock tests
- Transaction rollback tests

### Milestone 6: Purchasing

- Purchase orders
- Approval workflow
- Goods receipts
- Partial receiving
- Inventory integration
- Invalid transition tests

### Milestone 7: Sales

- Sales orders
- Stock reservations
- Shipments
- Inventory integration
- Overselling tests
- Concurrency tests

### Milestone 8: Returns

- Customer returns
- Supplier returns
- Inventory movement integration

### Milestone 9: Audit and Notifications

- Audit log for critical actions
- Basic in-app notifications
- Low-stock notification basics

### Milestone 10: Dashboard and Reports

- Basic KPIs
- Stock movement report
- Low-stock report
- Sales summaries
- Purchase summaries
- Redis caching evaluation

### Milestone 11: Production Hardening

- Structured logging
- Rate limiting
- Security headers
- CORS configuration
- Graceful shutdown
- Health checks
- Migration strategy
- Swagger / OpenAPI
- Integration and API tests

### Milestone 12: CI/CD and AWS Deployment

- GitHub Actions
- Test pipeline
- Docker build
- AWS ECR
- AWS ECS/Fargate
- RDS PostgreSQL
- CloudWatch logs
- Route 53
- HTTPS / TLS
- Database backups
- Production runbook

## 14. Development Principles

- Build in small milestones.
- Do not generate the whole project at once.
- Explain new backend and architecture concepts before implementation.
- Prefer production-relevant decisions.
- Avoid unnecessary abstractions.
- Avoid unnecessary technologies.
- Keep business logic out of controllers.
- Think at the PostgreSQL level when constraints, indexes, and transactions matter.
- Add tests for important business rules.
- Keep documentation updated as decisions change.


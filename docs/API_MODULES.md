# Mutabik API Modules

This document defines the initial NestJS module boundaries for Mutabik.

It is intentionally written before implementation so the project has clear ownership rules from the beginning.

## 1. NestJS Module Concept

In NestJS, a module is a class marked with `@Module()`.

A module groups related backend pieces together:

- Controllers
- Services
- Providers
- Imports
- Exports

Conceptually:

```text
Controller -> receives HTTP request
Service    -> contains use-case/business logic
Provider   -> injectable dependency used by services
Module     -> groups related controllers/providers and controls visibility
```

Example:

```text
ProductsController
  -> ProductsService
      -> PrismaService
```

The controller should not contain business logic. It should validate/receive the request, call the service, and return a response.

## 2. Modular Monolith Rule

Mutabik starts as a modular monolith.

This means:

- One backend application
- One deployment unit
- One database
- Multiple clearly separated domain modules

We are not building microservices in V1.

The benefit is that we keep deployment and operations simple while still keeping the code organized by business capability.

## 3. Module Ownership Rules

Each module should own its own business concepts.

Important rules:

- Controllers should be thin.
- Business logic should live in services or domain-focused helpers.
- One module should not directly modify another module's internal data in an uncontrolled way.
- Cross-module behavior should go through explicit service/use-case methods.
- Inventory changes must go through the Inventory module.

Example rule:

```text
Sales module can request a stock reservation.
Inventory module performs the reservation and updates stock balances.
```

This prevents stock rules from being duplicated across sales, purchasing, and returns.

## 4. Proposed Module List

Initial backend modules:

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

## 5. Module Responsibilities

### auth

Owns authentication flows.

Responsibilities:

- Register
- Login
- Logout
- Password hashing
- Access token creation
- Refresh token flow
- Password reset by email

Should know about:

- users
- organizations, during register flow
- memberships, during register flow

Current first slice:

- `POST /api/auth/register` stores a pending signup and sends a single-use, 24-hour email verification token; only the token's SHA-256 hash is stored. No user, organization, membership, or password is created at this stage.
- `POST /api/auth/registration-details` returns pending signup fields only when the supplied token is valid and unexpired.
- `POST /api/auth/verify-email` requires the valid token and the user's chosen password. It atomically claims the pending signup and creates the verified user, organization, and initial `OWNER` membership in one transaction.
- `POST /api/auth/verification/resend` rotates a pending signup's token and returns the same generic message whether or not a pending signup exists.
- `POST /api/auth/password-reset/request` stores a 30-minute token hash for an active verified user, rotates an earlier request, and sends a reset link. The response is the same for unknown addresses.
- `POST /api/auth/password-reset/complete` atomically consumes the link, updates the password, increments the user's auth version, and revokes refresh tokens. The Next.js BFF clears the user's Redis sessions and omits the user id from the browser response. `/forgot-password` requests the link and `/reset-password` accepts the new password.
- `POST /api/auth/change-password` requires a valid access token and the current password. It changes the hash, increments auth version, revokes refresh tokens, and invalidates pending reset links in one transaction. The BFF removes Redis sessions and the profile page asks the user to sign in again.
- The response must not include `passwordHash` or raw credential data.
- Login verifies the password and requires an active user with a verified email before returning active organization memberships.
- Login returns a short-lived access token containing the user id as `sub` and the current `authVersion`; organization context is selected separately.
- JWT guard protects `/api/auth/me` and other protected endpoints, verifies the Bearer token and current user auth version, then places the authenticated user id on the request. Password reset invalidates previously issued access tokens immediately.
- `@CurrentUser()` reads the authenticated user context for the controller method.

Should not own:

- Business permissions
- Product data
- Inventory logic

### organizations

Owns tenant/company data and membership context.

Responsibilities:

- Organization creation
- Organization profile
- Membership lookup
- Active organization validation
- Organization switching support, later

Should know about:

- users
- memberships

Should not own:

- Role permission checks
- Product/inventory business logic

### organizations

Owns organization context and membership-scoped organization reads.

Current first slice:

- `GET /api/organizations` lists active organizations available to the authenticated user.
- `GET /api/organizations/context` requires `X-Organization-Id` and verifies active membership before attaching the organization context to the request.
- `POST /api/organizations/invitations` requires `users.manage`. It stores one pending invitation per organization and normalized email, with a hashed token and seven-day expiry, then sends an email link.
- `GET /api/organizations/invitations?page=1&limit=20` requires `users.manage` and lists only the selected organization's unaccepted invitations. Results include `PENDING` or `EXPIRED` status and pagination metadata; raw tokens are never returned.
- `POST /api/organizations/invitations/:invitationId/resend` requires `users.manage`, rotates the stored token and extends expiry by seven days before mailing a fresh link. The old link immediately stops working. `DELETE /api/organizations/invitations/:invitationId` removes the invitation and invalidates its link. Both actions write audit events and are scoped to the selected organization. ADMIN cannot manage OWNER or ADMIN invitations.
- `POST /api/organizations/invitations/details` returns the company name, invited email, and role for a valid, unexpired token; it does not expose whether an account exists.
- OWNER may invite any role; ADMIN may invite roles other than OWNER and ADMIN. The API checks the inviter's active membership again inside the database transaction.
- `POST /api/organizations/invitations/accept` lets an authenticated, verified user accept a valid invitation only when the account email matches the invited email. The token claim, membership creation, and audit event run in one transaction.
- `POST /api/organizations/invitations/accept-new` lets a person without an account set their name and password. It consumes the token, creates a verified user and membership, clears any pending owner registration for the email, and writes an audit event in one transaction. Existing accounts must sign in and use `/accept`.
- A pending invitation does not grant organization access. The web `/accept-invitation` page supports both existing and new accounts; BFF routes forward invitation creation, detail lookup, and both acceptance paths with Origin checks. The Users page contains the invitation form.

The client-provided organization id is never trusted by itself; access is checked against the authenticated user membership.
### users

Owns user profile and organization user management.

Responsibilities:

- Current user profile
- Organization user list
- Invitation acceptance and membership creation through the organization module
- Update user status, later

Should not own:

- Login flow
- Password token logic
- Inventory or sales behavior

### authorization

Owns roles, permissions, and guards.

Responsibilities:

- Role definitions
- Permission definitions
- Role-permission mapping
- Permission guard
- Permission decorators
- Seed default roles/permissions

Important rule:

```text
Endpoints check permissions, not hardcoded role names.
```

### catalog

Owns product-related master data.

Responsibilities:

- Products
- Categories
- Units
- SKU uniqueness
- Product active/inactive status

Should not own:

- Current stock
- Stock movements
- Reservations

Important rule:

```text
Product is master data. Inventory is stock state and history.
```

### warehouses

Owns warehouse master data.

Responsibilities:

- Warehouse CRUD
- Warehouse code uniqueness
- Warehouse active/inactive status

Should not own:

- Stock transfer logic
- Stock balance updates

Stock transfer belongs to inventory because it changes stock.

### inventory

Owns stock state, stock history, and stock consistency.

Responsibilities:

- Stock balances
- Inventory movements
- Stock adjustments
- Stock transfers
- Stock reservations
- Available stock calculation
- Overselling prevention
- Transaction-safe stock updates
Initial persistence model:

- `InventoryBalance` stores on-hand and reserved quantities per organization, product, and warehouse.
- `InventoryMovement` stores immutable stock movement history and signed quantity deltas.
- Available quantity is calculated as `onHand - reserved`.
- PostgreSQL CHECK constraints prevent negative balances and reserved quantity above on-hand.- Stock adjustments update the balance and movement history in one transaction.
- Balance rows are locked with PostgreSQL `FOR UPDATE` before recalculation.- Reservations change reserved quantity only; on-hand quantity changes on shipment.
- Reservation and release events are recorded as separate movement types.

Important rule:

```text
Any operation that changes stock must go through inventory.
```

Used by:

- purchasing
- sales
- returns

### partners

Owns customers and suppliers.

Responsibilities:

- Customer management
- Supplier management
- Contact information
- Addresses
- Partner status

V1 decision:

- Start customers and suppliers in one module because their data shapes are similar.
- Split later only if the module grows too much.

### purchasing

Owns purchase workflow.

Responsibilities:

- Purchase orders
- Purchase order items
- Approval workflow
- Goods receipts
- Partial receiving
- Purchase status transitions

Uses:

- inventory, for goods receipt stock increase
- partners, for supplier lookup
- catalog, for product validation
- warehouses, for receiving warehouse validation

Important rule:

```text
Goods receipt increases stock through inventory.
Purchasing does not update stock balances directly.
```

### sales

Owns sales workflow.

Responsibilities:

- Quotations, later
- Sales orders
- Sales order items
- Approval workflow
- Stock reservation requests
- Shipments
- Sales status transitions

Uses:

- inventory, for reservation and shipment stock changes
- partners, for customer lookup
- catalog, for product validation
- warehouses, for shipping warehouse validation

Important rule:

```text
Shipment decreases stock through inventory.
Sales does not update stock balances directly.
```

### returns

Owns customer and supplier return workflows.

Responsibilities:

- Customer returns
- Supplier returns
- Return status transitions
- Return reason tracking

Uses:

- inventory, when a return changes stock
- sales, when customer return references a sale
- purchasing, when supplier return references a purchase

V1 decision:

- Customer and supplier returns are implemented as stock movements. An existing invoice amount is unchanged by a stock return.
- Order detail responses contain the five newest return records, the total return count, and per-item returned quantity totals. Quantity totals include all completed returns, not only the visible history page.
- Order detail responses also expose `canCreateReturn`, calculated from the current organization role and the backend permission map. The UI uses it to hide return actions; the create endpoint still enforces `inventory.adjust` independently.
- `GET /api/sales-orders/:id/returns?page=N` and `GET /api/purchase-orders/:id/supplier-returns?page=N` return five records and pagination metadata. Both require the corresponding read permission and an active organization membership. The web BFF forwards these requests through the server-side session.

### invoicing

Owns internal invoice records.

Responsibilities:

- Sales invoice records
- Supplier invoice records
- Invoice status tracking

V1 limitation:

- No official e-Fatura/e-Arsiv integration.
- No full accounting.
- No payment collection.

### reports

Owns dashboard and reporting queries.

Responsibilities:

- Dashboard KPIs
- Revenue summaries
- Sales reports
- Purchase reports
- Inventory valuation reports
- Low-stock reports
- Stock movement reports

Important rule:

- Start with direct PostgreSQL/Prisma queries.
- Add Redis caching only when a real performance need appears.

### audit

Owns critical action history.

Responsibilities:

- Audit log creation
- Audit log querying
- Before/after snapshots
- Request metadata capture, where appropriate

Important actions:

- Product price changed
- Inventory adjusted
- Sales order approved
- Purchase order approved
- User role changed

### notifications

Owns in-app notifications.

Responsibilities:

- Notification creation
- Notification list
- Mark as read
- Low-stock notification, later
- Approval required notification, later

V1 limitation:

- In-app notifications only.
- No email/SMS/push in early V1.

## 6. Common Technical Areas

### common/config

Owns environment variable loading and validation.

### common/database

Owns Prisma integration and database access helpers.

### common/errors

Owns common error types and exception mapping.

### common/decorators

Owns custom decorators such as:

- `@CurrentUser()`
- `@CurrentOrganization()`
- `@RequirePermissions()`

### common/guards

Owns reusable request guards such as:

- JWT auth guard
- Organization context guard
- Permission guard

### common/pagination

Owns common pagination, sorting, and filtering helpers.

### common/logging

Owns structured logging setup.

## 7. Dependency Direction

Preferred dependency direction:

```text
HTTP Controllers
  -> Application Services
    -> Domain-specific Services
      -> Database/Prisma
```

Cross-module dependencies should be intentional.

Allowed examples:

```text
purchasing -> inventory
sales -> inventory
returns -> inventory
reports -> read from multiple modules/tables
audit -> called by other modules
notifications -> called by other modules
```

Avoid:

```text
inventory -> sales
inventory -> purchasing
catalog -> inventory
warehouses -> inventory
```

Reason:

Inventory should expose stock operations. It should not need to know every workflow that can cause stock changes.

## 8. Initial Implementation Order

Recommended module implementation order:

```text
1. common/config
2. common/database
3. auth
4. organizations
5. users
6. authorization
7. catalog
8. warehouses
9. inventory
10. purchasing
11. sales
12. returns
13. audit
14. notifications
15. reports
```

This order keeps dependencies natural.

For example:

- Catalog and warehouses must exist before inventory.
- Inventory must exist before purchasing and sales workflows become meaningful.
- Audit becomes more valuable once critical workflows exist.

## 9. Testing Focus by Module

### auth

- Invalid credentials
- Password hashing
- Token generation
- Refresh token behavior, when added

### organizations

- User cannot access organization without membership
- Active organization must exist
- Tenant context is required for tenant-scoped endpoints

### authorization

- Missing permission returns forbidden
- Correct permission allows access
- Role permissions are evaluated through membership

### catalog

- Duplicate SKU inside same organization is rejected
- Same SKU across different organizations is allowed
- Product queries are tenant-scoped
- Product listing supports pagination, search, filtering, and sorting
- Product updates require both product id and organization context
- Deactivation is preferred over deletion for product master data

### inventory

- Insufficient stock is rejected
- Reservation cannot exceed available stock
- Shipment updates on hand and reserved correctly
- Transfer updates both warehouses consistently
- Transaction rollback preserves stock consistency

### purchasing

- Goods receipt increases stock
- Partial receiving updates status correctly
- Receiving more than ordered is rejected
- Invalid state transitions are rejected

### sales

- Reservation reduces available stock
- Shipment decreases on hand stock
- Overselling is prevented
- Concurrent sales cannot oversell stock

## 10. Learning Notes

When implementing each module, follow this rhythm:

```text
1. Explain the concept
2. Explain why we need it in Mutabik
3. Mention simpler and more advanced alternatives
4. Implement the smallest useful slice
5. Add focused tests for important behavior
6. Commit the change
```

This project is not about generating a large codebase quickly. It is about learning how production-oriented backend systems are designed and built step by step.

# Mutabik

Mutabik is a multi-tenant, cloud-based business management platform for small and medium-sized businesses.

The project is focused on building a production-oriented ERP core with real backend concerns such as tenant isolation, permission-based authorization, inventory consistency, database transactions, automated tests, Docker-based local development, continuous integration, container image publishing, and AWS deployment.

**Live site:** [mutabik.site](https://mutabik.site)

The CV demo runs on one AWS EC2 instance with Docker Compose. Caddy serves HTTPS and routes requests to the Next.js web app; the NestJS API, PostgreSQL, and Redis run on the same instance behind the web edge. Cloudflare manages DNS and proxies public traffic. PostgreSQL is backed up daily, and a restore into a separate database has been verified. GitHub Actions runs CI on pushes to `main`; image publishing and deployment to EC2 are currently manual steps.

A [controlled CD workflow](docs/CONTROLLED_CD_SETUP.md) is prepared for the private repository. Successful CI can publish images automatically when `PUBLISH_ON_CI=true`; production deployment always requires manually starting the separate `Deploy production` workflow. AWS Systems Manager access must be configured before the first run.

## Product Scope

Mutabik V1 focuses on operational workflows around:

- Organizations and memberships
- Authentication and authorization
- Products and catalog data
- Warehouses
- Inventory balances and movements
- Stock reservations
- Purchase orders and goods receipts
- Sales orders and shipments
- Basic audit logging
- Basic dashboard and reports

The goal is not to build a broad demo CRUD app. The goal is to build a smaller but solid ERP core that models real business rules.

## Out of Scope for V1

The following areas are intentionally excluded from V1:

- Official Turkey e-Fatura / e-Arsiv integration
- Full accounting
- Payroll
- Bank integrations
- Payment collection
- Manufacturing / MRP
- Microservices
- Kubernetes
- Kafka
- Elasticsearch

These may be reconsidered only after the V1 production core is stable.

## Tech Stack

Current stack:

- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui
- Backend: Node.js, TypeScript, NestJS, Prisma, REST API, Swagger / OpenAPI
- Data: PostgreSQL, Redis
- Infrastructure: Docker, Docker Compose, Caddy, GitHub Actions
- CV demo hosting: AWS EC2 with an EBS volume, Cloudflare DNS and proxy, HTTPS/TLS

## Architecture

Mutabik starts as a modular monolith.

The current one-server CV demo deployment plan is in [docs/DEPLOYMENT_TOPOLOGY.md](docs/DEPLOYMENT_TOPOLOGY.md). Its separate [production Compose file](compose.production.yaml) keeps the existing local development setup independent.

The first-boot, backup and migration order is documented in [docs/DEPLOYMENT_RUNBOOK.md](docs/DEPLOYMENT_RUNBOOK.md).

This means:

- One backend application
- One deployment unit
- One database
- Clear internal module boundaries
- No microservices in V1

Initial tenant model:

- Shared PostgreSQL database
- Shared schema
- Tenant-owned rows scoped by `organizationId`

Tenant isolation is a security requirement. Cross-organization access must be treated as a bug.

## Repository Structure

```text
apps/
  api/      NestJS backend API
  web/      Next.js frontend and BFF
deploy/     Production Caddy config and backup script
docs/       Planning and architecture documents
```

## Continuous Integration

GitHub Actions runs `.github/workflows/ci.yml` for pushes to `main` and pull requests. The quality job starts a disposable Redis 7 service, installs dependencies with `npm ci`, generates the Prisma client, runs API and web tests, lints the web app, and builds both applications. It sets `REDIS_TEST_URL` only for web tests, which use Redis database 15. Its placeholder `DATABASE_URL` is used only for Prisma Client generation.

The PostgreSQL integration job starts a disposable PostgreSQL 16 service, applies committed migrations to `mutabik_integration_test`, and runs the API integration suites against it. These suites cover stock transfer concurrency, refresh token reuse, membership changes, and invitation authorization/isolation.

## Local Development

Install dependencies:

```bash
npm install
```

Run the API in development mode:

```bash
npm run dev:api
```

Build the API:

```bash
npm run build:api
```

Run API tests:

```bash
npm run test:api
```

API rate limits are stored in Redis. Login attempts are grouped by normalized email; authenticated requests and known refresh tokens are grouped by user ID. Invalid tokens or requests without an account identifier fall back to the source IP. This prevents different users behind the same BFF instance from sharing one rate limit bucket. Before production, add a trusted client IP limit at the web edge to address attempts spread across many email addresses; do not trust a client supplied `X-Forwarded-For` header directly.

Run BFF session integration tests against the separate local Redis database 15 (PowerShell):

```powershell
$env:REDIS_TEST_URL = 'redis://127.0.0.1:6379/15'
try { npm.cmd test -w web } finally { Remove-Item Env:REDIS_TEST_URL }
```

These tests create unique session IDs and remove their own records. Session touches, token rotation, and organization changes update Redis atomically so stale requests cannot overwrite unrelated session fields.

On a successful BFF login, a new opaque session ID is issued. If the request carries an older session cookie, that Redis session is removed atomically and its refresh token is sent for revocation. Failed logins keep the existing session. This applies to the cookie in the current browser; sessions on other devices remain separate.

Cookie-backed API refresh and logout require an allowed `Origin` header, including on server-to-server BFF calls. The BFF sends the first origin from `BFF_ALLOWED_ORIGINS`; include that origin in the API `FRONTEND_ORIGINS` allowlist when configuring an environment. Requests with no origin are rejected for these endpoints.

The PostgreSQL integration tests use a separate database. With Docker Compose running, create it once, then run these commands in PowerShell from the repository root:

```powershell
$pgUser = (docker compose exec -T postgres printenv POSTGRES_USER).Trim()
docker compose exec -T postgres createdb -U $pgUser mutabik_integration_test
docker build --target build -t mutabik-api-integration -f apps/api/Dockerfile .
$apiDbUrl = (docker compose exec -T api node -p 'process.env.DATABASE_URL').Trim()
$testDbUrl = $apiDbUrl -replace '@postgres:5432/[^?]+', '@postgres:5432/mutabik_integration_test'
if (([uri]$testDbUrl).AbsolutePath -ne '/mutabik_integration_test') { throw 'Unexpected test database URL' }
$env:DATABASE_URL = $testDbUrl
docker run --rm --network mutabik-erp_default --env DATABASE_URL mutabik-api-integration npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
Remove-Item Env:DATABASE_URL
$env:INTEGRATION_TEST_DATABASE_URL = $testDbUrl
docker run --rm --network mutabik-erp_default --env INTEGRATION_TEST_DATABASE_URL mutabik-api-integration npm test -w @mutabik/api -- --runInBand --runTestsByPath src/inventory/inventory-transfers.integration.spec.ts src/auth/auth-refresh.integration.spec.ts src/organizations/organizations-membership.integration.spec.ts src/organizations/organization-invitations.integration.spec.ts
Remove-Item Env:INTEGRATION_TEST_DATABASE_URL
```

`createdb` is needed only the first time; an "already exists" message on later runs is harmless. The test refuses to run against any database other than `mutabik_integration_test` and removes its own records afterward. Regular API tests skip it when `INTEGRATION_TEST_DATABASE_URL` is unset. The invitation suite also sends HTTP requests through the real JWT, organization context, and permission guards, checking `401`, `403`, and cross-organization `404` responses.

Validate the Prisma schema:

```bash
npm run prisma:validate -w @mutabik/api
```

Generate Prisma Client:

```bash
npm run prisma:generate -w @mutabik/api
```

Run local database migrations after PostgreSQL is running:

```bash
npm run prisma:migrate:dev -w @mutabik/api
```

If Prisma on the Windows host cannot authenticate against Docker PostgreSQL, run the migration from the Docker network as a temporary local workaround.

Apply committed migrations from a development shell when needed:

```bash
npm run prisma:migrate:deploy -w @mutabik/api
```

The production API image does not include the Prisma CLI. Build the one-off `migrator` target from the same commit as the API image:

```bash
docker build --target migrator -t mutabik-api-migrator -f apps/api/Dockerfile .
```

In the deployment pipeline, run that image once with `DATABASE_URL` supplied by the deployment secret store and network access to PostgreSQL. Its default command is `prisma migrate deploy`; wait for a successful exit before updating API containers. Never run migrations or the demo seed from every API startup. Review migration compatibility and database backups before applying schema changes to production.

Build the production web image from the repository root with `docker build -t mutabik-web -f apps/web/Dockerfile .`. Next.js standalone output keeps the runtime image small; production configuration, including `API_INTERNAL_URL`, `REDIS_URL`, `BFF_ALLOWED_ORIGINS`, and `SESSION_ENCRYPTION_KEY`, must be supplied when the container starts. Local `.env` files are excluded from the Docker build context.

Create a local environment file:

```bash
cp .env.example .env
```

Start local infrastructure:

```bash
docker compose up -d
```

The local stack includes Mailpit for development email. API verification messages are captured rather than sent externally; view them at:

```text
http://localhost:8025
```

Open the verification message and click its link. Review the signup details, choose a password, and submit **Hesabı oluştur**. The user, organization, and initial `OWNER` membership are created only after this step succeeds. The token is kept in the URL fragment, stored hashed in PostgreSQL, expires after 24 hours, and can only be used once.  Existing accounts are grandfathered as verified by the migration, and the demo seed also marks demo users verified.

For production, use [Resend SMTP](https://resend.com/docs/send-with-smtp): `EMAIL_SMTP_HOST=smtp.resend.com`, `EMAIL_SMTP_PORT=465`, and `EMAIL_SMTP_USER=resend`. Set `EMAIL_SMTP_PASSWORD` to a Resend API key through the deployment secrets manager. [Verify the sending domain](https://resend.com/docs/dashboard/domains/introduction), set `EMAIL_FROM` to an address at that domain, and set `WEB_BASE_URL` to the public HTTPS web origin. Local development continues to use Mailpit. Never put production credentials in `.env.example` or commit them.

To test Resend from the local Docker API, create a Resend API key with **Sending access**, restricted to the verified domain if available. Add these values to your ignored local `.env` (do not share or commit the key):

```dotenv
API_EMAIL_SMTP_HOST=smtp.resend.com
API_EMAIL_SMTP_PORT=465
EMAIL_SMTP_USER=resend
EMAIL_SMTP_PASSWORD=<your Resend API key>
EMAIL_FROM="Mutabık <no-reply@mutabik.site>"
```

`API_EMAIL_SMTP_HOST` and `API_EMAIL_SMTP_PORT` override the Docker API's Mailpit defaults. Recreate the API container with `docker compose up -d --no-deps --force-recreate api`; then send a verification email to an address you control. Keep the local `WEB_BASE_URL` when opening its link on the same computer. Remove the two `API_EMAIL_SMTP_*` overrides and recreate the API container to return to Mailpit. Production deployments set `EMAIL_SMTP_HOST` and `EMAIL_SMTP_PORT` directly, without the Compose-specific overrides.

The API validates critical environment settings at startup. `JWT_SECRET` is required in every environment; production requires a non-placeholder value of at least 32 characters, `DATABASE_URL`, `REDIS_URL`, `FRONTEND_ORIGINS`, an HTTPS `WEB_BASE_URL`, and complete SMTP settings (`EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD`, `EMAIL_FROM`). Local Mailpit settings are rejected in production. Generate a random JWT secret and keep it with the other production values in the deployment secrets/configuration service. The sample local JWT secret must never be used in production.

Start the API with the local infrastructure:

```bash
docker compose up -d --build api
```

Check running services:

```bash
docker compose ps
```

Stop local infrastructure:

```bash
docker compose down
```

Health check endpoint:

```text
GET http://localhost:3000/api/health
```

Expected response:

```json
{
  "status": "ok",
  "service": "mutabik-api"
}
```

`GET /api/health` is a liveness check. `GET /api/health/ready` checks PostgreSQL and Redis and returns HTTP 503 when either dependency is unavailable. Docker Compose uses the readiness route for API health. Health routes bypass API rate limiting so they can still report status during a Redis outage. The Redis health connection closes when NestJS shuts down.

Register endpoint:

```text
POST http://localhost:3000/api/auth/register
```

Example body:

```json
{
  "email": "founder@mutabik.test",
  "firstName": "Murat",
  "lastName": "Akdere",
  "organizationName": "Mutabik Demo"
}
```

The API generates the internal organization slug. Registration stores temporary signup details and a hash of a one-time verification token. The email owner chooses a password after opening the link; only then does the API create the verified user, organization, and initial `OWNER` membership in one transaction. Use the Next.js `/register` page for the complete local flow so the link uses the web application origin.
Login endpoint:

```text
POST http://localhost:3000/api/auth/login
```

Example body:

```json
{
  "email": "founder@mutabik.test",
  "password": "strong-password"
}
```

Current user endpoint:

```text
GET http://localhost:3000/api/auth/me
Authorization: Bearer <access-token>
```

Organization endpoints:

```text
GET http://localhost:3000/api/organizations
Authorization: Bearer <access-token>

GET http://localhost:3000/api/organizations/context
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

Product endpoints:

```text
POST  http://localhost:3000/api/products
GET   http://localhost:3000/api/products
PATCH http://localhost:3000/api/products/<product-id>
GET   http://localhost:3000/api/products?page=1&limit=20&search=kalem&isActive=true&sortBy=name&sortOrder=asc
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

PATCH updates product master data. Setting `isActive` to `false` deactivates a product without deleting its history.
Warehouse endpoints:

```text
POST http://localhost:3000/api/warehouses
GET  http://localhost:3000/api/warehouses
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

Warehouse codes are normalized to uppercase and are unique within an organization. Setting `isActive` to `false` deactivates a warehouse without deleting its history.

Customer endpoints:

```text
POST  http://localhost:3000/api/customers
GET   http://localhost:3000/api/customers
PATCH http://localhost:3000/api/customers/<customer-id>
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

Customer codes are normalized to uppercase and are unique within an organization. Setting `status` to `INACTIVE` deactivates a customer without deleting its history.
Sales Order endpoint:

```text
POST  http://localhost:3000/api/sales-orders
PATCH http://localhost:3000/api/sales-orders/<order-id>/confirm
PATCH http://localhost:3000/api/sales-orders/<order-id>/ship
POST  http://localhost:3000/api/sales-orders/<order-id>/invoice
POST  http://localhost:3000/api/sales-orders/<order-id>/returns
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

Sales Orders start as `DRAFT`. Confirmation reserves every item through Inventory in the same database transaction and changes the order to `CONFIRMED`. If any item lacks available stock, the order remains `DRAFT` and no reservation is committed. Shipment changes the order to `SHIPPED`, decreases on-hand stock, releases the reservation, and records a `SALE_SHIPMENT` movement. A shipped order can create one internal `ISSUED` invoice record; this does not integrate with Turkish e-Invoice systems. Customer returns are supported after shipment or invoicing; partial returns increase on-hand stock and record a `CUSTOMER_RETURN` movement in the same transaction, while cumulative returns cannot exceed shipped quantities.

Inventory adjustment endpoint:

```text
POST http://localhost:3000/api/inventory/adjustments
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

The adjustment operation updates the balance and movement history in one transaction.
Reservation endpoint:

```text
POST http://localhost:3000/api/inventory/reservations
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

Use `operation: RESERVE` to reserve available stock or `operation: RELEASE` to release an existing reservation without changing on-hand stock.

Top products report endpoint:

```text
GET http://localhost:3000/api/reports/top-products?from=2026-01-01T00:00:00.000Z&to=2026-01-31T23:59:59.999Z&sortBy=quantity&limit=10
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

It ranks products from issued internal sales invoices. `sortBy` accepts `quantity` or `revenue`; `limit` is between 1 and 100.

Sales by customer report endpoint:

```text
GET http://localhost:3000/api/reports/sales-by-customer?from=2026-01-01T00:00:00.000Z&to=2026-01-31T23:59:59.999Z&sortBy=revenue&limit=10
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

It reports issued invoice count, sold quantity, and invoice total for each customer. `sortBy` accepts `quantity` or `revenue`; `limit` is between 1 and 100.

Purchases by supplier report endpoint:

```text
GET http://localhost:3000/api/reports/purchases-by-supplier?from=2026-01-01T00:00:00.000Z&to=2026-01-31T23:59:59.999Z&sortBy=cost&limit=10
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

It reports issued supplier invoice count, quantity on invoice items, and the supplier invoices' grand total per supplier. `sortBy` accepts `quantity` or `cost` (`cost` sorts by invoice grand total); `limit` is between 1 and 100. This is supplier invoice spend, not inventory valuation or cost of goods sold.

Inventory valuation report endpoint:

```text
GET http://localhost:3000/api/reports/inventory-valuation?page=1&limit=20&warehouseId=<warehouse-id>
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

The report returns on-hand and available quantities and values for each product/warehouse balance. The current estimate uses the product's current `purchasePrice`; it is not weighted-average or official accounting valuation. `warehouseId` is optional; `page` defaults to 1 and `limit` to 20 (maximum 100).

Low-stock report endpoint:

```text
GET http://localhost:3000/api/reports/low-stock?page=1&limit=20&warehouseId=<warehouse-id>
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

This current-state report lists balances where `available` (`onHand - reserved`) is below the product's `reorderPoint`. Products with a zero reorder point are not included. `warehouseId` is optional; pagination defaults to 20 rows per page.

Period report endpoint:

```text
GET http://localhost:3000/api/reports/revenue-by-period?from=2026-01-01T00:00:00.000Z&to=2026-01-31T23:59:59.999Z&groupBy=day
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

This report groups issued internal sales invoice totals by day or month in the `Europe/Istanbul` business timezone. Each period includes its invoice count, and `summary` includes the total amount and invoice count for the selected range. The date range is inclusive and must start at or before its end. It does not subtract customer returns or represent official accounting revenue.

To inspect invoices in one report period, use the paginated detail endpoint with the same date range and grouping:

```text
GET http://localhost:3000/api/reports/revenue-by-period/invoices?from=2026-01-01T00:00:00.000Z&to=2026-01-31T23:59:59.999Z&period=2026-01-01T00:00:00.000Z&groupBy=day&page=1&limit=20
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

The API returns issued invoices for that bucket, including the customer and sales order number. `limit` defaults to 20 and cannot exceed 100; the response includes pagination metadata.
Inventory read endpoints:

```text
GET http://localhost:3000/api/inventory/balances?page=1&limit=20&warehouseId=<warehouse-id>
GET http://localhost:3000/api/inventory/movements?page=1&limit=20&type=ADJUSTMENT
Authorization: Bearer <access-token>
X-Organization-Id: <organization-id>
```

## Documentation

Current planning documents:

- [Project Blueprint](docs/PROJECT_BLUEPRINT.md)
- [Domain Glossary](docs/DOMAIN_GLOSSARY.md)
- [Initial ERD](docs/INITIAL_ERD.md)
- [API Modules](docs/API_MODULES.md)
- [V1 Acceptance Checklist](docs/V1_ACCEPTANCE_CHECKLIST.md)

## Development Philosophy

This is a learning-focused but production-oriented project.

Development rules:

- Build in small milestones.
- Explain new backend and architecture concepts before implementation.
- Avoid unnecessary abstractions and technologies.
- Keep business logic out of controllers.
- Think at the PostgreSQL level for constraints, indexes, and transactions.
- Add tests for important business rules.
- Keep documentation updated as decisions evolve.

## Current Status

The project is now connecting the existing backend workflows to the Next.js workspace in small steps.

Implemented so far:

- npm workspace structure
- Minimal NestJS API application
- Health module
- Unit test for health service
- Docker Compose services for API, PostgreSQL, and Redis
- Mailpit in Docker Compose for local email verification testing
- Prisma database layer and initial identity schema
- Initial register endpoint with user, organization, and owner membership creation
- Email verification with single-use hashed tokens, 24-hour expiry, resend flow, and login enforcement
- Login endpoint with a short-lived JWT access token and active memberships
- JWT guard, current-user decorator, and protected `/auth/me` endpoint
- Organization context guard and membership-scoped organization endpoints
- Tenant-scoped product catalog with organization-level SKU uniqueness
- Tenant-scoped warehouse management
- Transaction-safe inventory adjustments, movements, and reservations
- Tenant-scoped customer master data
- Draft sales orders with product price snapshots and calculated totals
- Transaction-safe sales order confirmation with stock reservations
- Full sales order shipment with stock and reservation reduction
- Internal invoice records created from shipped orders
- Partial customer returns with transaction-safe stock movements
- Partial supplier returns with cumulative received-quantity validation and transaction-safe stock movements
- Next.js BFF with Redis-backed opaque sessions
- Revenue-by-period report BFF route with tenant context forwarding and query allow-listing
- Dashboard, reports, inventory, product, warehouse, customer, supplier, sales/purchase order lists, sales order draft creation/details, confirmation, shipment, invoice recording and customer returns, purchase order draft creation/details, purchase approval, partial goods receipt, supplier invoice recording and supplier returns
- Tenant-scoped sales and purchase order lists/details and pagination/filtering APIs

Next planned step:

- Run the [V1 acceptance checklist](docs/V1_ACCEPTANCE_CHECKLIST.md), record browser results, and resolve any findings before production preparation.
- Review the initial [local capacity check](docs/CAPACITY_CHECK.md) before selecting a small production server.

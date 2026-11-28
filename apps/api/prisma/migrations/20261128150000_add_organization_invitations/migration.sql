CREATE TABLE "organization_invitations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "RoleKey" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "invitedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_invitations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organization_invitations_tokenHash_key"
ON "organization_invitations"("tokenHash");

CREATE UNIQUE INDEX "organization_invitations_organizationId_email_key"
ON "organization_invitations"("organizationId", "email");

CREATE INDEX "organization_invitations_expiresAt_idx"
ON "organization_invitations"("expiresAt");

CREATE INDEX "organization_invitations_invitedByUserId_idx"
ON "organization_invitations"("invitedByUserId");

ALTER TABLE "organization_invitations"
ADD CONSTRAINT "organization_invitations_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "organization_invitations"
ADD CONSTRAINT "organization_invitations_invitedByUserId_fkey"
FOREIGN KEY ("invitedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

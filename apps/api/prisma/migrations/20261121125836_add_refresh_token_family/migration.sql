-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN "familyId" TEXT;

-- Give existing refresh token sessions their own family.
UPDATE "refresh_tokens"
SET "familyId" = gen_random_uuid()::text
WHERE "familyId" IS NULL;

ALTER TABLE "refresh_tokens"
ALTER COLUMN "familyId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");

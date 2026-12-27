-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "revoked_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "used_at" TIMESTAMPTZ;


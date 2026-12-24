ALTER TABLE "Cart" ADD COLUMN "restrictions" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Confirmation" ADD COLUMN "fingerprint" TEXT;

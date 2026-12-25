ALTER TABLE "Cart" ADD COLUMN "invite" TEXT, ADD COLUMN "until" TIMESTAMP(3), ADD COLUMN "members" JSONB NOT NULL DEFAULT '[]';
CREATE UNIQUE INDEX "Cart_invite_key" ON "Cart"("invite");

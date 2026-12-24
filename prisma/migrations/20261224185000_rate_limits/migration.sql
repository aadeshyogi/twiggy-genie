CREATE TABLE "RateBucket" (
 "key" TEXT PRIMARY KEY,
 "hits" INTEGER NOT NULL,
 "expires" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "RateBucket_expires_idx" ON "RateBucket"("expires");

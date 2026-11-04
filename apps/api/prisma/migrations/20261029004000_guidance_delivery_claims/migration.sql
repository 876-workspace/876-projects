CREATE TABLE "guidance_delivery_claims" (
  "execution_id" TEXT NOT NULL,
  "card_digest" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "guidance_delivery_claims_pkey" PRIMARY KEY ("execution_id", "card_digest")
);

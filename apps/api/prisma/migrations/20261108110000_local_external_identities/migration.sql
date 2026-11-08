-- Additive: links local users to OpenID Connect identities by (issuer, subject).
CREATE TABLE "projects_local_external_identities" (
    "id" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_local_external_identities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_local_external_identities_issuer_subject_key" ON "projects_local_external_identities"("issuer", "subject");
CREATE INDEX "projects_local_external_identities_userId_idx" ON "projects_local_external_identities"("userId");

ALTER TABLE "projects_local_external_identities" ADD CONSTRAINT "projects_local_external_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "projects_local_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

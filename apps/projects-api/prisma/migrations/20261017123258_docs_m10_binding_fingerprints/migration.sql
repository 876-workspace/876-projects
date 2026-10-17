-- M10 contract fingerprints: bindings carry the typed fingerprint of the
-- contract they observe so the Docs resolver can compare stored vs current.
ALTER TABLE "projects_software_bindings" ADD COLUMN "contract_fingerprint" TEXT;
ALTER TABLE "projects_software_bindings" ADD COLUMN "fingerprint_type" TEXT;
ALTER TABLE "projects_software_bindings" ADD COLUMN "fingerprint_source" TEXT;

-- Phase 3 to 5 state columns get a CHECK, and Verification gets its tenant-leading unique key.
--
-- Every value below is the set the code writes today (sdk/src/types/software.ts,
-- knowledge.ts and delivery.schemas.ts). The live dump of 24 November holds only
-- values inside these sets (binding links: owner_type software-entity; role
-- implementation/contract; confidence high; verification_state observed;
-- verified_by_kind null; verification subject_type run). Verification subject
-- types written today: run (default), statement and example (verification checks
-- for knowledge), repository (guidance standards check).

CREATE UNIQUE INDEX "projects_verifications_tenant_id_id_key" ON "projects_verifications"("tenant_id", "id");

ALTER TABLE "projects_knowledge_sources" ADD CONSTRAINT "projects_knowledge_sources_record_type_check"
  CHECK ("record_type" IS NULL OR "record_type" IN ('decision', 'glossary', 'glossary-map'));

ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_owner_type_check"
  CHECK ("owner_type" IN ('software-entity', 'statement', 'example', 'transition'));
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_confidence_check"
  CHECK ("confidence" IN ('high', 'medium', 'low'));
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_role_check"
  CHECK ("role" IN ('entry-point', 'implementation', 'contract', 'test', 'config', 'example', 'implements', 'enforces', 'tests'));
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_verification_state_check"
  CHECK ("verification_state" IN ('inferred', 'observed', 'confirmed'));
ALTER TABLE "projects_software_binding_links" ADD CONSTRAINT "projects_software_binding_links_verified_by_kind_check"
  CHECK ("verified_by_kind" IS NULL OR "verified_by_kind" IN ('human', 'agent-revised', 'agent-attested'));

ALTER TABLE "projects_software_entity_relations" ADD CONSTRAINT "projects_software_entity_relations_type_check"
  CHECK ("type" IN ('depends-on', 'uses', 'calls', 'exposes', 'consumes', 'owns-data', 'reads-from', 'writes-to', 'integrates-with', 'related', 'contains', 'implements', 'configures', 'authorizes', 'triggers', 'handles', 'verifies', 'documents', 'replaces'));

ALTER TABLE "projects_verifications" ADD CONSTRAINT "projects_verifications_subject_type_check"
  CHECK ("subject_type" IN ('run', 'statement', 'example', 'repository'));

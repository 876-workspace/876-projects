-- Allow Issue identifier/number updates ONLY when moving an Issue to a
-- different Project AND the previous identifier is already preserved in
-- projects_issue_identifier_aliases (so old keys keep resolving forever).
-- Tenant identity and arbitrary identifier edits remain strictly immutable.
CREATE OR REPLACE FUNCTION projects_issue_identity_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'Issue tenant identity is permanent' USING ERRCODE = '23514';
  END IF;
  IF NEW.identifier IS DISTINCT FROM OLD.identifier OR NEW.number IS DISTINCT FROM OLD.number THEN
    IF NEW.project_id IS NULL OR NEW.project_id IS NOT DISTINCT FROM OLD.project_id THEN
      RAISE EXCEPTION 'Issue identity is permanent unless moving to another project' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM projects_issue_identifier_aliases
      WHERE tenant_id = OLD.tenant_id
        AND issue_id = OLD.id
        AND identifier = OLD.identifier
    ) THEN
      RAISE EXCEPTION 'Issue identifier change requires preserving the old identifier as an alias' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Serialize new Issue assignments with the cycle deletion transaction.
-- Existing Issue history and assignments are not rewritten.
CREATE FUNCTION projects_require_live_cycle_on_issue_assignment()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.cycle_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.cycle_id IS NOT DISTINCT FROM NEW.cycle_id AND
       OLD.tenant_id IS NOT DISTINCT FROM NEW.tenant_id THEN
      RETURN NEW;
    END IF;
  END IF;

  PERFORM id
    FROM projects_cycles
   WHERE tenant_id = NEW.tenant_id AND id = NEW.cycle_id AND deleted_at IS NULL
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The cycle is not available for Issue assignment.'
      USING ERRCODE = '23503', CONSTRAINT = 'projects_issues_live_cycle';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER projects_issues_live_cycle
BEFORE INSERT OR UPDATE OF tenant_id, cycle_id ON projects_issues
FOR EACH ROW EXECUTE FUNCTION projects_require_live_cycle_on_issue_assignment();

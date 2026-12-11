ALTER TABLE "projects_verifications"
  DROP CONSTRAINT "projects_verifications_subject_type_check",
  ADD CONSTRAINT "projects_verifications_subject_type_check"
    CHECK ("subject_type" IN ('run', 'statement', 'example', 'repository', 'release'));

ALTER TABLE "projects_workflow_transitions"
ADD COLUMN "field_criteria" JSONB NOT NULL DEFAULT '[]'::jsonb,
ADD CONSTRAINT "projects_workflow_field_criteria_array"
CHECK (jsonb_typeof("field_criteria") = 'array' AND jsonb_array_length("field_criteria") <= 20);

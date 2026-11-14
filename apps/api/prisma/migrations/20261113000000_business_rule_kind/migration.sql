UPDATE projects_software_entities
SET kind = 'business-rule'
WHERE kind = 'module' AND profile = 'business-rule';

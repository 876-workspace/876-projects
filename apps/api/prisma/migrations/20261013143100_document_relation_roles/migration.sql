ALTER TABLE "projects_wiki_page_associations" DROP CONSTRAINT "projects_wiki_page_associations_relation_check";
ALTER TABLE "projects_wiki_page_associations" ADD CONSTRAINT "projects_wiki_page_associations_relation_check" CHECK ("relation" IN (
  'context', 'plans', 'implements', 'documents', 'explains', 'originated-from',
  'primary_plan', 'supporting', 'design', 'research', 'reference', 'generated_reference'
));

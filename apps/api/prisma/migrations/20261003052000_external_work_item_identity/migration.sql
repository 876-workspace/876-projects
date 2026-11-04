-- Allow provider-neutral identities without inventing repository records or issue numbers.
ALTER TABLE "projects_external_work_item_links"
  ALTER COLUMN "repository_id" DROP NOT NULL,
  ALTER COLUMN "external_number" DROP NOT NULL,
  ALTER COLUMN "repository_name" DROP NOT NULL;

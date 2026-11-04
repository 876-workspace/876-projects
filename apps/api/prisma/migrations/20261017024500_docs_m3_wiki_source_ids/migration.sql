-- M3 compat columns: Wiki source ids for exact legacy ordering parity.
-- Page lists break updatedAt ties on the Wiki page id (not the Docs id);
-- association lists reproduce the legacy association id order. Backfilled
-- from aliases / Wiki associations (see m3backfill3). Remove in M6.
ALTER TABLE "projects_docs_pages" ADD COLUMN "wiki_source_id" TEXT;
ALTER TABLE "projects_docs_page_links" ADD COLUMN "wiki_source_id" TEXT;

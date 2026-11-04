-- Optional semantic work-kind classification for issues (cleanup, refactor,
-- documentation, testing, performance, security, infrastructure, migration,
-- design, investigation). Null means unclassified; the icon resolver renders
-- no icon rather than guessing one.
ALTER TABLE "projects_issues" ADD COLUMN "work_kind" TEXT;

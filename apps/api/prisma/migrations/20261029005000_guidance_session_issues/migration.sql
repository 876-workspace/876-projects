CREATE TABLE "guidance_session_issues" (
  "session_id" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "guidance_session_issues_pkey" PRIMARY KEY ("session_id", "issue_id")
);

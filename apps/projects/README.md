# 876 Projects

Run `pnpm dev:projects` from the repository root to start the Projects app and
its Core, Projects, Work and Storage APIs. Work serves reminders and calendar
resources; Storage serves attachments.

`pnpm dev:env` configures Storage to verify Core service tokens through the
local Core API. Storage reads `.env.development.local` after its base env files.

After pulling Delivery schema changes, check migrations with
`pnpm --filter @876/projects-api exec prisma migrate status` and apply pending
migrations with `pnpm --filter @876/projects-api db:deploy` before using the new
readers. Development and production currently share the Projects database.

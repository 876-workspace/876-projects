# Advisor brief: how to unblock sign-in when the feature branch is 1029 commits behind main

You are an advisor (read-only). Do NOT edit files, commit, stash, merge, checkout, or run anything that writes
to the repo or a database. Read-only git (`git log/diff/show/merge-tree/rev-list`) and `rg`/`sed` are fine. Work at MEDIUM
depth: be decisive, no exhaustive survey. Reply in <= 450 words, with exact commands and a clear recommendation.
Repo: /root/projects/876 (pnpm monorepo). Read .claude/rules/git.md (branching/merge rules) first; nothing else is required.

## Facts (verified 2026-09-29)
- Branch `feature/projects-mobile` is 22 commits ahead and 1029 behind `origin/main` (forked 2026-09-16, merge-base 8304130e0).
  Its 22 commits: Expo app `apps/projects-mobile`, a Core seed for the native OAuth public client
  (`apps/api/src/seeds/native-apps*.ts`), the Enterprise proxy `apps/enterprise/src/app/api/oauth/native-authorize/route.ts`,
  `jose` dep + lockfile, docs. Core `/oauth/authorize` public-client handling may also be branch-only: check.
- `main` added a new scoped API-key system (commit f573186c7 "store scoped API keys and their daily usage"): `apps/api/prisma/schema/api-key.prisma`
  now has NOT NULL `environment`, plus `boundary`, `scopes`, `keyPrefix`, `last4`, etc. The shared Neon database (dev and prod share
  ONE database) is already migrated to it.
- On this branch, local Core (run from this checkout) rejects every app key with `api-key/invalid` (reason: hash not found), including
  Enterprise's `API_876_KEY` and Core's own `API_876_SECRET_KEY`. The Enterprise app already has two non-revoked rows named
  "platform credential" created by main's system. Minting a new key from branch code fails: `prisma.apiKey.create` is missing `environment`.
- Consequence: Enterprise web sign-in (email and Google) is broken locally, so the mobile OAuth flow (system browser -> Enterprise login ->
  native-authorize -> Core /oauth/authorize -> app) cannot be tested.
- Working tree is dirty (uncommitted: the redesign in apps/projects-mobile, one enterprise route fix, pnpm-lock.yaml churn; untracked plans/ and
  START_MOBILE_EXPO*). Repo rule: never commit without the user's explicit approval. Deploys are Vercel-only and manual; CI is ignored.
- Host has 7.7 GB RAM and is memory-starved; a merge is fine, a full install/typecheck of every workspace is not.

## Questions
1. Best way to reach a working state: (a) merge origin/main into the branch, (b) rebase the 22 commits onto main, (c) cherry-pick only the mobile-relevant
   commits onto a fresh branch from main, (d) run Core/Enterprise from a main export and keep the branch only for the app, (e) something else.
   Use `git merge-tree --write-tree HEAD origin/main` (read-only) to estimate conflicts; name the conflicting files and who owns them.
2. Does main's Core still support what the native flow needs (public client + PKCE at /oauth/authorize|token, the seeded client `876_projects_mobile`)?
   Check main for `native-apps`/public-client handling and the Enterprise route; say what is missing there.
3. Sequencing and safety: what must be committed/stashed first, how to keep the redesign work safe, and what to verify afterwards
   (Core key validation with the existing .env keys, `pnpm --filter @876/projects-mobile typecheck test`, lockfile handling).
4. Any risk in the shared dev/prod database that the merge could trigger (migrations must NOT be applied automatically).

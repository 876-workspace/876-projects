---
id: D35
status: accepted
date: 2026-11-14
---

# D35: Moving, folding or archiving a page keeps its identity, history and links

## Context

Phase 17 archives nine PROJ pages and re-parents the rest; Phase 11a folds small pages (Issue overview timeline, Issue Remind me action) into larger ones and rewrites others. Links to those pages exist in Issues, Reports, Plans and chats as `/projects/…/docs/unit-…`. The ChatGPT plan of 2026-11-14 asks that page identity and history be preserved, merged pages aliased, old URLs resolve or show a tombstone, a migration manifest be kept and a backup taken first.

What exists: `DocsAlias` (`apps/api/prisma/schema/docs.prisma`) maps an alias to a page and is resolved on read (`docs.reads.repository.ts`, `docs.repository.ts`); page `lifecycle` has `archived`; revisions are kept (`DocsRevision`).

## Decision

- Pages are never deleted by this plan. A page that is no longer wanted is archived (`lifecycle: archived`).
- Folding page A into page B: B receives A's content in a new revision; A's key becomes a `DocsAlias` of B; A is archived. A link to A opens B.
- Opening an archived page's URL that has no alias shows a tombstone: the page title, `This page was archived on {date}.`, and a link to the product or Project it belonged to. Readers never see its content; Maintain can.
- Rewriting a page keeps its id and key; the old text stays in its revisions.
- Phase 17 and Phase 11a each write a migration manifest in their report: one row per page with its old key, action (kept, re-parented, folded into, archived, rewritten), target, and the reason from D30 or D34.
- The PROJ-187 export (31 pages, 118 sections, with ids and revision ids) is the snapshot taken before migration; Phase 17 confirms it is stored in PROJ (as an attachment of PROJ-187 or a Plan document) before it changes anything.

## Why

Docs links are shared in work records. Breaking them would make the clean-up look like data loss, and archived content must stay recoverable.

## Rejected

- Hard-deleting retired pages: not recoverable, and their history explains past work.
- Redirecting every archived page to the Docs home: readers would not know the page they wanted is gone.

---
brief: 13a-cloud-pin-and-sdk
status: complete
result: Monorepo branch feat/projects-model-guidance pins Community ccd817a7 and vendors the matching SDK.
worker:
  harness: claude-code
  account: claude2
  model: claude-opus-5-5
  effort: high
started: 2026-11-09T20:15:00Z
ended: 2026-11-09T20:45:00Z
attempt: 1
---

# 13a report: Cloud pin and SDK refresh

## Outcome

Monorepo commit `060d259e9` on `feat/projects-model-guidance` (pushed) pins Community `ccd817a773a000c9b17dff3a7b342748e72f0152` (Phases 01, 02, 03, 14 and Phase 04 briefs 04a to 04c) and vendors `projects-sdk-872a180d1a466980.tgz`.

## Work performed

- Created the branch from `origin/main` after deleting four untracked notes (user instruction).
- Packed the SDK from a detached worktree of the pinned commit with a 2 GB Node cap; removed the worktree afterwards.
- Updated `projects/pin.json`, `vendor/projects-sdk/provenance.json`, the three `package.json` files that reference the tarball (`projects-hosted`, `projects-portal`, `projects-finance`) and `pnpm-lock.yaml`; removed the old tarball.

## Verification

| Command | Result | Status |
| ------- | ------ | ------ |
| `pnpm check:projects-sdk-drift -- --source=/root/projects/876-projects` | pinned `ccd817a7`, behind 0 (Community main `d3e32251` is the unmerged base) | observed |
| `pnpm test:projects-hosted` | 146 files, 1444 tests passed; drift script tests passed | observed |

## Notes for the orchestrator

- `projects-finance`, `projects-portal` and `projects-time` need `pnpm run generate` (Prisma client, git-ignored) before `cloud-modules-api.test.ts` can load. I ran it locally. It is not part of the pin.
- The import script only edits `projects-hosted/package.json`; the portal and finance package.json files referenced the old tarball name and were edited by hand.
- No hosted breakage came from the pin bump.

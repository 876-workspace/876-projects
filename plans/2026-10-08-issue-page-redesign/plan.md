# Issue Detail Page Redesign — Implementation Plan

**Date:** 2026-10-08
**App:** `apps/projects` (Next.js App Router) + `apps/projects-api` (Express/Prisma)
**Plans in:** v1, v2, v3 — v3 wins where they conflict.

---

## Current state (what already exists)

| Area                                                                | Status                                        |
| ------------------------------------------------------------------- | --------------------------------------------- |
| Tab system (`ISSUE_TABS`, `IssueTabs`, `parseIssueTab`)             | ✅ Done                                       |
| Sticky tab strip (`876-detail-header-shell 876-detail-header-tabs`) | ✅ Done                                       |
| `IssueDetailHeader` (breadcrumb, title, chips, actions, back link)  | ✅ Done                                       |
| `IssueDetailsRail` (aside + bottom sheet via `SheetContent`)        | ✅ Done                                       |
| `IssueImplementationData` (runs, briefs, reports, checks)           | ✅ Done                                       |
| `IssueLinksData` + `IssueLinksPanel` (relations + deps)             | ✅ Done                                       |
| `IssueMetaRail` (flat details section)                              | ✅ Reworked as an always-open details card    |
| Two-column grid in `IssueDetailData`                                | ✅ Overview only; other tabs use full width   |
| `AgentBadge`/icon registry                                          | ❌ Missing                                    |
| `RailSection` accordion component                                   | ✅ Done in `@876/projects-ui/issue-rail`      |
| **Overview-only** two-column (v3 §1.3)                              | ✅ Done                                       |
| Details card as always-open (no collapse)                           | ✅ Done                                       |
| Work panel (parent+phase+sub-items in accordion)                    | ✅ Done                                       |
| Relationships panel in accordion with grouped list                  | ✅ Done                                       |
| Dependencies chain view in accordion                                | ✅ Done                                       |
| `formatLag` helper with unit coverage                               | ✅ Done in the issue links panel              |
| `Issue.summary` schema field                                        | ✅ Done                                       |
| `IssueSection` model                                                | ✅ Done                                       |
| `AgentTranscript` model                                             | ✅ Done; stores an opaque 876 Storage file ID |
| `ImplementationBrief.authorExecutionId`                             | ✅ Done                                       |
| `ImplementationRun.summary`                                         | ✅ Done                                       |

---

## Phases

### Phase 1 — Schema changes (additive only)

Files: `apps/projects-api/prisma/schema/*.prisma`

1. Add `Issue.summary String?` to `issue.prisma`
2. Add `ImplementationRun.summary String?` to `delivery.prisma`
3. Add `ImplementationBrief.authorExecutionId` + back-relation to `delivery.prisma`
4. Add `IssueSection` model to `issue.prisma`
5. Add `AgentTranscript` model to `delivery.prisma`
6. Add back-relations to `tenant.prisma`
7. Run `prisma validate` then generate migration `20261008000000_issue_sections_summary_transcripts`
8. Update SDK types / REST serializers / contracts

### Phase 2 — Rail accordion and Details card (implemented)

Files: New `_components/rail-section.tsx`, update `issue-detail.tsx`, `issue-detail-data.tsx`

1. Create `RailSection` client component (§4 of v3)
2. Rewrite `IssueMetaRail` → `DetailsCard` (always-open, no chevron)
3. Add accordion card with: Work, Relationships, Dependencies, Schedule, Reminders sections
4. Move links/deps data into the rail (from `IssueLinksData` in left column of Overview)
5. Move the right column to Overview-only (other tabs go full-width)

### Phase 3 — Work, Relationships, Dependencies panels (implemented)

Files: New `_components/rail-work-panel.tsx`, `_components/rail-relations-panel.tsx`, `_components/rail-dependencies-panel.tsx`

1. `formatLag` utility in `packages/projects-ui/src/format-duration.ts`
2. Work panel: parent + phase + progress bar + sub-item rows
3. Relationships panel: grouped list by type, one-line add form
4. Dependencies chain: vertical chain with `This issue` in middle
5. `IssueRefRow` shared component

### Phase 4 — AgentBadge + icon registry

Files: New `packages/projects-ui/src/agent-badge.tsx`, `packages/projects-ui/src/agent-icons.tsx`

1. `AgentBadge` component with model/harness/role display
2. Icon registry with monogram fallback
3. Unit tests for resolution order and unknown keys

### Phase 5 — Delivery tab restructure

Files: Update `issue-implementation-data.tsx`

1. Phase accordion when steps exist, flat fallback when not
2. Brief/report cards with `AgentBadge`
3. Superseded reports in collapsed disclosure

---

## Acceptance criteria (abbreviated)

- [x] At ≥ 901px: Overview has two columns; Delivery/Discussion/Activity/Files are full-width
- [x] Rail accordion sections open/close independently
- [x] `formatLag` unit tests pass
- [ ] Migration applies clean on an empty DB; existing Delivery rows remain unchanged
- [ ] AgentBadge shows monogram for unknown model/harness keys without errors

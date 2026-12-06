# OPEN: Reuse record attachments and reactions instead of building bespoke Idea media and voting

Status: Proposed (draft for orchestrator and owner review)

## Context

`apps/api/src/modules/record-attachments/record-attachments.schemas.ts` already manages file uploads and Storage keys for `project`, `goal`, `task-list`, `issue`, and `comment`. `apps/api/src/modules/reactions/reactions.schemas.ts` already manages emoji reactions for `issue_comment`, `status_update`, `status_update_comment`, and `discussion_post`.

Ideas and Research need file/screenshot attachments, discussion comments, and lightweight interest signals (votes/reactions).

## Decision

Extend `recordAttachmentResourceTypeSchema` to include `idea` and `research` for file and screenshot attachments, and extend `REACTION_SUBJECT_TYPES` to include `idea` and `idea_comment` for lightweight reactions/upvotes. Add a focused `projects_idea_comments` table (supporting `idea` and `research` targets) that reuses the same markdown/richdoc payload contract as `apps/api/src/modules/comments/comments.schemas.ts`.

## Rationale

- Avoids duplicating Storage key generation, upload presigning, and attachment authorization.
- Gives Ideas instant emoji reactions and thumbs-up voting without building a separate voting subsystem in Phase 1.
- Keeps comment storage clean and decoupled from `Issue` foreign keys while matching the existing comment UX.

## Alternatives considered

- **Add polymorphic columns to `projects_comments` (Issue comments):** Risky migration on a high-traffic table and complicates Issue-only cascade rules.
- **Build dedicated attachment and voting tables inside `modules/ideas`:** Duplicates canonical Storage ownership rules.

## Consequences

- `record-attachments` authorization must resolve `idea` and `research` resource scopes when validating upload/read requests.
- Dedicated priority/voting scores can still be added later as an enhancement if simple reactions are not enough.

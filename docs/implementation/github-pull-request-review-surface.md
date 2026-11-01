# GitHub Pull Request Review Surface — Implementation Plan

> Repository scope: `876-workspace/876-projects` only.  
> This plan must not depend on, modify, or require the 876 monorepo.

## Decision

876 Projects should copy **the useful decision surface** of Linear Reviews, not reproduce GitHub's pull-request UI.

GitHub remains the source of truth for code-review and merge data. The 876 surface should answer one question quickly:

> **What is the delivery/review state of the pull request attached to this issue, and what is blocking it from shipping?**

Initial product shape:

```text
Issue
  ↓
Pull request
  ├─ state
  ├─ checks
  ├─ reviewers
  ├─ comments
  ├─ verification
  └─ merge status
```

## Linear benchmark

Linear's current Reviews experience is broader than what 876 should build initially. It includes a review queue, native diffs, inline discussion, CI/check summaries, review state, merge actions, and synchronized GitHub activity.

Useful ideas to copy:

- attention/readiness signals;
- compact CI/check status;
- reviewer state;
- comment/activity awareness;
- merge readiness;
- GitHub synchronization;
- an obvious escape hatch to GitHub.

Deliberately do not copy initially:

- full native diff rendering;
- inline line-by-line code review;
- full CI/check annotation viewing;
- a complete replacement for the GitHub PR page;
- a global review inbox before issue-local usage proves valuable.

## Product principle

The issue remains the primary unit of work in 876 Projects.

The PR is a delivery artifact attached to the issue, not a second competing workspace. The normal flow should be:

```text
Issue
  ↓
Development / Pull request
  ↓
Is this change reviewable, verified, and mergeable?
```

GitHub should remain one click away for deep review.

## V1 issue-level PR surface

On an issue with an attached PR, display a compact PR card/section containing the following.

### Identity

- repository;
- PR number;
- PR title;
- author;
- branch/head SHA where useful;
- `Open in GitHub`.

### State

Normalize GitHub state into user-facing values such as:

- Draft;
- Open;
- Closed;
- Merged.

Do not invent a parallel lifecycle when GitHub already owns it.

### Checks

Show an aggregate first:

- Running;
- Passed;
- Failed;
- Cancelled/neutral where relevant;
- number of failing/pending checks.

When useful, expand only enough to identify the blocking check names.

Do **not** reproduce full CI logs or rich check annotations in v1. Link to GitHub for that depth.

### Reviewers

Summarize:

- review requested;
- approved;
- changes requested;
- pending.

Prefer the current meaningful review state per reviewer rather than a raw history of every review submission.

### Comments

For v1, show context, not a new discussion system:

- total/relevant comment activity;
- latest activity timestamp;
- optional recent comment preview if data cost is reasonable;
- link to the GitHub PR discussion.

Do not build inline diff comments in v1.

### Verification

Treat **876 verification** as a separate concept from GitHub approval.

GitHub review answers:

> Has the code been reviewed?

876 verification answers:

> Has the issue's expected outcome been validated?

Possible verification states:

- Not required;
- Pending;
- Passed;
- Failed / changes required.

Verification can later hold QA/product-acceptance metadata, but it should not be conflated with `APPROVED` from GitHub.

### Merge status

Show a derived, reasoned result:

- Ready to merge;
- Blocked;
- Merged.

If blocked, show the human-readable reasons rather than only a red badge.

Examples:

- Draft PR;
- Checks still running;
- 2 checks failing;
- Review requested from `@name`;
- Changes requested;
- Verification pending;
- Merge conflict;
- Branch-protection requirement not satisfied.

## Source of truth and data ownership

### GitHub owns

- PR state;
- draft/open/closed/merged;
- head SHA;
- checks/check suites;
- reviewer requests;
- submitted review states;
- GitHub comments;
- mergeability;
- merge result.

### 876 owns

- issue ↔ PR association where the product requires it;
- 876 verification state;
- derived presentation/readiness state;
- synchronization metadata;
- local audit metadata for 876 actions.

Avoid storing:

- full diffs;
- CI logs;
- complete duplicated comment threads.

The goal is a normalized **read model**, not a GitHub mirror.

## Standalone-repo implementation rule

All implementation work belongs in `876-workspace/876-projects`.

Before adding new integration layers:

1. audit the standalone repo's existing issue/development-link model;
2. identify its current GitHub client, webhook handlers, and persisted linkage;
3. extend those seams where appropriate;
4. do not import code from or create runtime dependencies on the 876 monorepo.

If the standalone repo already stores a PR/development link, evolve that model rather than introducing a competing PR entity without a clear need.

## Proposed PR summary model

Adapt names to the standalone repo's existing conventions.

Conceptually, the issue-facing read model needs:

```ts
type PullRequestSummary = {
  provider: "github";
  repository: {
    owner: string;
    name: string;
  };
  number: number;
  url: string;
  title: string;
  author?: {
    login: string;
    avatarUrl?: string;
  };
  headSha: string;

  state: "draft" | "open" | "closed" | "merged";

  checks: {
    status: "pending" | "passed" | "failed" | "neutral";
    total: number;
    pending: number;
    failed: number;
    blockingChecks?: Array<{
      name: string;
      status: string;
      url?: string;
    }>;
  };

  reviewers: Array<{
    login: string;
    state: "requested" | "approved" | "changes_requested" | "commented";
  }>;

  comments: {
    count: number;
    latestActivityAt?: string;
  };

  verification: {
    state: "not_required" | "pending" | "passed" | "failed";
  };

  merge: {
    state: "ready" | "blocked" | "merged";
    blockers: string[];
  };

  syncedAt: string;
};
```

This is a contract sketch, not a requirement to persist the entire object as one table.

## Synchronization strategy

Use **webhook-first synchronization plus reconciliation**.

Relevant GitHub event families:

- `pull_request`
  - opened;
  - synchronize;
  - reopened;
  - closed;
  - ready_for_review;
  - converted_to_draft;
  - review_requested;
  - review_request_removed;
- `pull_request_review`
  - submitted;
  - dismissed/updated as applicable;
- check events used by the repo's chosen GitHub integration;
- comment events only to the depth required for the summary.

Also support reconciliation:

- on initial PR link;
- when opening an issue with stale PR data;
- after an 876-triggered mutation;
- after ambiguous/out-of-order webhook events.

Rules:

- webhook handlers must be idempotent;
- verify webhook authenticity/signatures;
- tolerate reordered/replayed delivery;
- keep `headSha` associated with check state so green checks for an old commit cannot make a new commit appear ready;
- when local event state is ambiguous, fetch authoritative current state from GitHub.

## Merge-readiness calculation

Do not reduce readiness to one opaque boolean internally.

Return:

```ts
type MergeReadiness = {
  state: "ready" | "blocked" | "merged";
  blockers: Array<{
    code: string;
    message: string;
  }>;
};
```

Conceptually:

```text
ready when:
- PR is not draft
- required checks are satisfied
- blocking review requirements are satisfied
- no blocking "changes requested" state remains
- 876 verification is passed when required
- GitHub reports the branch/PR as mergeable under applicable repository rules
```

Do not infer required reviewers/checks from simple counts if GitHub exposes the actual requirements.

## API/backend work

Fit this to the standalone repo's existing API conventions rather than creating a new framework.

Required capabilities:

- fetch PR summary for an issue;
- reconcile/refresh PR state from GitHub;
- compute merge readiness plus blocker reasons;
- read/update 876 verification;
- later: execute merge through GitHub when authorized.

Keep merge authorization server-side.

## UI work

### Issue PR card

Default collapsed/compact state:

- PR number + title;
- state;
- checks badge;
- review badge;
- verification badge;
- merge readiness;
- `Open in GitHub`.

Expanded state:

- failing/pending checks;
- reviewer-by-reviewer state;
- comment/activity summary;
- blocker list.

The UI should optimize for:

> "Can I ship this issue?"

not:

> "Can I perform every GitHub code-review operation here?"

## Delivery phases

### Phase 0 — Standalone repo integration audit

- map current issue ↔ development/PR linkage;
- map current GitHub client/auth/webhook path;
- identify persisted state already available;
- define the smallest additional read model;
- confirm no monorepo dependency is required.

**Exit:** concrete integration points in `876-workspace/876-projects` are identified before schema/API duplication is introduced.

### Phase 1 — Read-only PR status

Build:

- issue PR identity;
- Draft/Open/Closed/Merged;
- check aggregate;
- head-SHA awareness;
- merge-readiness/blocker reasons;
- `Open in GitHub`.

No review/comments UI yet beyond the GitHub link.

**Exit:** a user can tell whether the linked PR is broadly healthy without leaving the issue.

### Phase 2 — Review context

Add:

- requested reviewers;
- approval state;
- changes requested;
- comment/activity summary;
- reconciliation for review/comment changes.

Still no native diff or inline commenting.

**Exit:** the issue explains whether human review is blocking delivery.

### Phase 3 — 876 verification

Add:

- explicit issue/PR verification state;
- verification actor/timestamp/history as appropriate;
- verification requirement in merge readiness;
- clear visual distinction between code approval and verification.

**Exit:** "approved in GitHub" and "verified by 876" cannot be confused.

### Phase 4 — Merge from 876

Only after read state is trustworthy:

- permission checks;
- re-fetch/reconcile immediately before merge;
- reject stale/blocked state;
- perform merge via GitHub;
- audit actor/action;
- synchronize resulting merged state.

Keep `Open in GitHub` available.

**Exit:** merge from 876 is safe and does not bypass repository rules.

### Phase 5 — Optional Reviews inbox

Only after issue-level adoption validates the feature:

- PRs requiring my attention;
- reviews requested from me;
- changes requested/re-review needed;
- failing checks on active issue PRs;
- verification waiting on me.

This is where a Linear-style `Reviews → For me` experience becomes worthwhile.

Native diffs are still a separate decision.

## Explicit non-goals for the initial implementation

- full GitHub PR interface;
- native code diff renderer;
- inline/per-line code-review comments;
- CI logs;
- rich check-run annotations;
- conflict-resolution UI;
- rebase/update-branch tooling;
- CODEOWNERS editor;
- complete branch-protection configuration;
- replacing GitHub notifications;
- global Reviews inbox in the first slice.

## Testing

### Unit

Cover the readiness matrix:

- draft PR;
- checks pending;
- checks failed;
- review pending;
- changes requested;
- verification pending;
- merge conflict/not mergeable;
- all gates satisfied;
- merged.

Also test:

- stale check results tied to a previous SHA are not treated as current;
- latest reviewer state wins appropriately;
- verification remains independent of GitHub review state.

### Integration

Test webhook/reconciliation behavior:

- opened → draft → ready;
- new commit (`synchronize`) invalidates stale readiness;
- checks fail → pass;
- review requested → approved;
- approved → changes requested where applicable;
- review dismissed;
- closed/reopened;
- merged;
- duplicate webhook;
- out-of-order webhook;
- stale issue view triggers reconciliation.

### End-to-end

- link/open issue with PR;
- show current PR status;
- expose understandable blocker reasons;
- GitHub escape hatch works;
- verification can be completed independently;
- merge action is unavailable when blocked;
- merged state synchronizes back to the issue.

## Security and observability

### Security

- least-privilege GitHub permissions;
- webhook-signature verification;
- server-side merge authorization;
- never trust client-computed readiness for mutation authorization;
- audit merge actions and verification-state changes.

### Observability

- webhook failures/retries;
- reconciliation failures;
- GitHub API/rate-limit errors;
- age of last successful sync;
- stale-state indicator when appropriate;
- merge failures with an actionable reason.

## Acceptance criteria

The first meaningful release is successful when:

1. an issue linked to a PR shows current PR state;
2. users can see whether checks are passing;
3. users can see whether review is outstanding or blocking;
4. users can see GitHub comment/activity context without duplicating the whole thread;
5. 876 verification is visibly separate from GitHub approval;
6. merge readiness exposes specific blockers;
7. GitHub remains one click away for deep review;
8. no native diff/review editor is required for the initial release;
9. the implementation is contained in `876-workspace/876-projects`;
10. the implementation adds no dependency on the 876 monorepo.

## Decisions frozen for v1

1. **Issue-first, not Reviews-dashboard-first.**
2. **GitHub is the source of truth for PR/review/CI/merge state.**
3. **876 verification is a separate product concept.**
4. **No native diff renderer in v1.**
5. **Summaries beat complete GitHub replication.**
6. **Always provide an `Open in GitHub` escape hatch.**
7. **Trust read/sync correctness before adding merge mutation.**
8. **A global Reviews inbox is a later phase.**
9. **No runtime or implementation dependency on the 876 monorepo.**

## Later decision: native diffs

Revisit native diffs only if issue-level usage shows a repeated need to:

- understand small changes without leaving 876;
- review generated/agent changes in context;
- keep project-state decisions and code review in one flow.

If built, start read-only. Inline commenting and submitted GitHub reviews should be separate follow-on decisions, not assumed scope.

## Recommended first implementation ticket

> **Add read-only GitHub PR delivery status to an 876 Projects issue.**

Scope:

- identify/reuse existing standalone-repo PR linkage;
- fetch/synchronize PR state;
- show Draft/Open/Closed/Merged;
- show checks aggregate;
- show merge-readiness blockers;
- show `Open in GitHub`;
- capture head SHA + sync timestamp;
- no diff, comments, reviewer mutation, or merge action.

This creates the data/sync foundation every later review feature depends on without committing 876 to rebuilding GitHub.

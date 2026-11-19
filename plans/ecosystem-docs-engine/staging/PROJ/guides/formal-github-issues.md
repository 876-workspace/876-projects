---
title: Formal GitHub issues
summary: Publish reviewed, structured Issue specifications to GitHub repositories while keeping 876 Projects as the authoritative internal tracker.
layer: guides
kind: feature
sources:
  - sdk/src/formal-issue.ts
  - apps/api/src/modules/external-work-items/github-publication.service.ts
  - apps/api/src/modules/external-work-items/github-configuration.service.ts
  - apps/api/src/modules/external-work-items/external-work-items.service.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-formal-github-issues.md
---

# Formal GitHub issues

876 Projects is the authoritative, exhaustive work tracker. Formal GitHub issues provide a selective, reviewed repository-facing publication layer without leaking internal descriptions, comments, plans, or execution logs into GitHub.

## In plain words

When an internal Issue needs a public or repository-facing GitHub Issue, teams preview and publish a structured formal document (Bug, Feature, or Task) into an associated GitHub repository. Editing the published document never overwrites the internal Issue. Closing the GitHub Issue never completes the internal Issue or its implementation Run unless status mapping is enabled for that repository.

## How to use it

1. **Register a GitHub App installation:** A platform operator binds a verified GitHub App installation to one workspace (an installation can never be rebound to another tenant).
2. **Associate repositories and policy:** Project administrators connect repositories under GitHub settings and set the publication policy (`suggest` by default, `manual`, or `disabled`), primary repository, type mappings, and explicit public-label mappings. Nothing bulk-publishes historical Issues.
3. **Preview before publishing:** Preview validates policy, repository authorization, type mapping, structured fields, and security checks while searching open and closed GitHub issues for possible matches. Security checks reject sensitivity flags, sensitive labels, recognized credentials, and caller-supplied publication markers.
4. **Publish or link:** Confirm publication to create the remote GitHub Issue or link an existing one. One internal work item can link separate GitHub issues across multiple repositories.
5. **Refresh, update, or unlink:** Refresh updates the local snapshot without importing GitHub discussion text. Explicit updates require the last observed remote hash and ask for overwrite approval if the GitHub body changed remotely. Unlinking removes only the local relationship and never closes or deletes the remote GitHub Issue.

## How it works

Before creating a remote GitHub Issue, 876 Projects reserves an opaque publication token on the link record. If a creation call times out or fails locally, retries search the repository (including closed issues) for that token instead of creating a duplicate GitHub Issue.

Pull request reference formatting emits `Fixes` only when the pull request indicates full resolution targeting the default branch; partial or non-default-branch pull requests emit `Refs`. Optional historical imports and opt-in inbound or two-way sync use hidden markers for loop prevention, per-field conflict handling, and optional status mapping. Unlinked GitHub issues never auto-create internal work items unless sync is enabled.

## Rules

- **Strict structured content:** Formal Bug, Feature, and Task schemas render deterministic Markdown with empty sections omitted. Titles forbid type prefixes and Projects identifiers. Acceptance criteria describe behavioral or technical outcomes rather than internal verification commands.
- **Human review still required:** Automated checks block flagged sensitivity and recognized credentials, but human reviewers remain responsible for catching sensitive customer or incident prose.
- **Single-tenant installations:** A GitHub App installation binds to one workspace and cannot be moved to another tenant.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/external-work-items" %}
Formal schemas and Markdown rendering live in `sdk/src/formal-issue.ts`. Publication reservations (`ExternalPublication`), link identity (`ExternalWorkItemLink`), GitHub App token scoping, and webhook ingress (`POST /webhooks/github`) live in `apps/api/src/modules/external-work-items/` and `apps/api/src/modules/code/`. See the GitHub development links and webhooks Internals architecture page for exact payload limits, env vars, and recovery rules.

{% source path="sdk/src/formal-issue.ts" role="owner" /%}
{% source path="apps/api/src/modules/external-work-items/github-publication.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/external-work-items/github-configuration.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/external-work-items/external-work-items.service.ts" role="owner" /%}
{% /under-the-hood %}

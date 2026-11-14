---
id: D08
status: accepted
date: 2026-11-13
---

# D08: "Scope" is never used alone; endpoint pages state permissions and data scope

## Context

The `endpoint` page template has `auth: 'string'` and `scopes: 'string[]'` with no description (`sdk/src/docs-templates.ts`). The rule text says "auth and scopes". Meanwhile:

- the monorepo plan defines a record scope: one organization, or every organization for the operator principal (its D05), and gives every metric and report a `scopes` field with the same two values (its D14);
- preferences have scopes: organization, team, project, user (`sdk/src/preferences/catalog.ts`);
- Briefs have `scopePaths`.

An agent filling `scopes` on an endpoint page cannot know which is meant.

## Decision

- Three qualified terms: **data scope** (which records one call can reach), **permissions** (what the credential must be allowed to do), **preference scope** (the level a setting applies at).
- The `endpoint` template replaces `scopes` with `permissions: string[]` and `dataScope: string`, both described (`guidance/docs.md` §2.1).
- The new `metric` and `analytics-report` templates (D09) have `dataScope`.
- `dataScope` is a described string, not an enum: "organization" and "platform" are one organization's words; other products have users, workspaces or tenants.
- Agent-facing prose never says "scope" without a qualifier. Field names that already exist (`scopePaths`, preference `scopes`) keep their names.
- Existing endpoint pages keep their stored `scopes` value until the page is next written; `docs_check` reports them as needing the two new fields the next time their source changes. No bulk rewrite.

## Why

After the monorepo work, "who can see every organization's records" is the most security-relevant fact about an endpoint. It needs its own named field.

## Rejected

- An enum `dataScope: 'organization' | 'platform'`: it bakes one product's tenancy model into a general tool.
- Keeping `scopes` and adding a description: one field would still carry two unrelated facts.

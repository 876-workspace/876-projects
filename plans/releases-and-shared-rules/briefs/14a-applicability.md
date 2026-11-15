# Phase 14a: applicability by Project and repository

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules` (rules lane `lane-rules`). Read
`00-shared-rules.md` first.

## Read first

`sdk/src/types/guidance.ts` (`guidanceApplicabilitySchema`, lines 33–53), `apps/api/src/modules/guidance/guidance.service.ts`
(scope resolution near line 115, `resolve` near 146–350, the mirrored refusal near 705),
`guidance.repository.ts`, `guidance.controller.ts`, `guidance.instruction-archive.ts`, `mcp/src` handler for
`guidance_resolve`, `apps/api/prisma/schema` `Repository` model.

## Do

1. Schema: add to `guidanceApplicabilitySchema`
   `projects: z.array(z.string().min(1).max(100)).max(200).default([])` and
   `repositories: z.array(z.string().min(1).max(100)).max(200).default([])` (Project ids and Repository ids). Ignored
   on `system` scope artifacts (validation error if set there). Allowed on `organization` and `team` scope.
2. Resolver: an artifact with a non-empty `projects` list applies only when the request's resolved `projectId` is in it;
   with a non-empty `repositories` list only when the request's repository is in it. Both lists non-empty: both must
   match. The request gains an optional `repository` (remote URL or Repository id); the service resolves a URL to a
   registered Repository by normalised URL (strip `.git`, lower-case host). MCP sends the current repository's
   `origin` URL when it can read it (the MCP server already knows its working directory; find where it reads git
   information, else add a small `git remote get-url origin` read with a 1-second timeout and no failure on error).
3. Resolve result entries gain `source: { scope, shared: boolean, revision }`; the line format for shared rules is in
   `guidance/mcp-tools.md` § Guidance.
4. Promote: `POST /organizations/:organizationId/guidance/:guidanceId/promote` (permission `guidance.draft`) on a
   `mirrored` artifact creates an `organization`-scope `projects`-mode artifact with the mirror's latest body, same kind,
   slug without the mirror prefix, `applicability.projects = [the mirror's project]`, status `draft`. The mirror stays.
   Conflicting slug → error `projects/guidance-slug-taken` ("A shared rule named {slug} already exists. Open it and
   add this Project to it instead.").
5. Assign: `PATCH` on an artifact's applicability is the existing draft-revision flow; add SDK helpers
   `guidance.assignProjects(id, projectIds)` and `guidance.assignRepositories(id, repositoryIds)` that draft a revision
   changing only those lists.
6. Running Briefs keep their snapshot (existing D13 behaviour of the preferences plan): add a test proving a Brief created
   before an assignment change still resolves the old set.

## Tests

Resolver: org artifact with `projects: [A, B]` applies to A and B only; repository list; both lists; team scope with a
list; system scope rejects lists. Promote happy path and slug conflict. Scenario A with four Projects.

## Additions from the feature review (D19)

- **Size (I30).** Each artifact's published revision carries `stats: { lines, bytes, tokensEstimate }`
  (`tokensEstimate = ceil(bytes / 4)`), computed on publish. `guidance_resolve` metadata includes the total for what it
  returned. Preference `guidance.ruleSizeWarning` (advisory, default 400 lines) marks larger artifacts `large`.

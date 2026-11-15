---
id: D13
status: accepted
date: 2026-11-15
---

# D13: Shared rules apply to chosen Projects, reach repositories as generated copies, and drift is checked

## Context

Guidance exists at system, organization, team and one-project scope. Repository files are archived (`mirrored`) and
never delivered. 37 of 61 shared rule and skill files already differ between the two repositories.

## Decision

1. `guidanceApplicabilitySchema` gains `projects: string[]` and `repositories: string[]` (empty = all). No assignment
   table.
2. Source per artifact: `sourceMode: projects` (authored in 876; 876's own organization uses this) or
   `repository` (a designated repository path is canonical; Projects pins its revision). `mirrored` stays an archive;
   "Promote to shared rule" creates a `projects` artifact from a mirror.
3. `eight76 guidance sync` writes the rules and skills that apply to a repository into `.agents/rules/` and
   `.agents/skills/` with a first-line header `<!-- 876:shared slug=<slug> revision=<n> sha256=<hex> -->` and writes
   `.agents/876.lock`. Files without the header are never touched. The result is committed in a normal PR.
4. `eight76 guidance check` reports `edited`, `behind`, `missing`, `unknown`; exits non-zero only with `--strict`; records
   a Verification on the repository.
5. `Release.standardsSnapshot` = the lock at the tag commit.
6. `releases.requireStandardsCheck` (default off) makes `release publish` refuse when the latest check is not clean.
7. Precedence is unchanged: user and repository instructions win over organization guidance.

## Why

One source, pinned revisions per repository and a visible lag is how packages avoid drift; rules are treated the
same way. Delivering live through `guidance_resolve` and writing files serves both agents with MCP and harnesses that
only read files.

## Not chosen

A Git standards repository as the only source (Codex): Community organizations may choose it (`repository` mode), but
agents on several machines read 876 live, and the Console already edits guidance.

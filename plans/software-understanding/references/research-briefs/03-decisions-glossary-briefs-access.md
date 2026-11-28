# Decisions, glossary, briefs and project access

## Goal
Recommend how 876 records decisions, terms and one Brief per phase, and how people are invited and given projects. Report: `plans/software-understanding/research/decisions-glossary-briefs-access.md`.

## Work
1. Read https://github.com/mattpocock/skills (clone nothing; read files on the web). Cover domain-modeling with its ADR and glossary formats, grilling, to-spec, to-tickets, AGENT-BRIEF, out-of-scope records, wayfinder, retro, handoff, wait-what. For each: what it produces, where it lives, and adopt, adapt or skip for one person with a small compute budget.
2. Compare with MADR, Log4brains, adr-tools, GitHub Spec Kit, OpenSpec, Kiro and Context7 on: record length, when to write one, status and superseding, and how files in Git are shown in another system. Recommend one-way synchronization rules: identity, rename, edit on the wrong side, deleted file, repository split.
3. Glossary as a feature: hover definitions, words to avoid, search, use in agent context, per product and shared terms. Name products that ship it.
4. One Brief per phase. Read in `/root/projects/876-projects`: `apps/api/prisma/schema/delivery.prisma` (Brief), `plans.prisma` (PlanPhase, PhaseNote), `apps/api/src/modules/delivery/delivery.plan-service.ts`, `delivery.plan-import.ts`, `delivery.phase-service.ts`, `delivery.attempt-service.ts`. Propose the smallest change that gives: one Brief, editable with kept revisions, each attempt pinned to the revision it received, notes attached and returned with the Brief in order, and no follow-up, continuation or replacement Briefs. Say what to delete. There is no need for backward compatibility. Mirror it in the planning folder.
5. Invitations, organization roles, guests, teams, private and shared projects in Linear, GitHub, Vercel, Notion and Jira: every screen, button, role and default. Read `src/app/(app)/settings/users`, `apps/api/src/modules/projects`, `apps/api/src/modules/teams` in 876-projects, and `apps/api/src/modules/organizations/invitations.service.ts` and `packages/projects-hosted/src/providers/workspace` in the monorepo. State whether project membership restricts reading today, with the code that proves it, for web, API, search, docs and MCP.
6. End with a table: item | include now, later or drop | reason.

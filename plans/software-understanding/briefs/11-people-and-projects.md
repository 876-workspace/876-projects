# Phase 11: People can be invited and given projects

## Goal
The owner invites someone, chooses what they can see, and nothing else leaks.

## Issues
PROJ-97, 99, 103. Apply the access section of `research/decisions-glossary-briefs-access.md` before launch, including its proof of what is enforced today.

## Proven today (research applied)
Project membership restricts nothing on web, API, search, docs or MCP. `ProjectMember` and `ProjectCollaborator` are two tables for one idea. Team access restricts Issues and Docs only when `projects_team_access_enforcement` is on. Core already issues seven-day invite links and the hosted client exposes `invites`; only the screens are missing. A service key reads the whole organization.

## Work
0. One roster: merge `ProjectCollaborator` into `ProjectMember` with `lead`, `editor`, `viewer`; `ProjectTeam` grants through a team. Project visibility, roster and team grants feed the one access function, replacing the team-only checks in `issue-team-authorization.ts` and `docs-team-authorization.ts`. Turn enforcement on for everyone and remove the flag.
1. Core keeps invitations, membership and organization roles. Projects uses the existing hosted client (`packages/projects-hosted/src/providers/workspace`) and adds no identity tables. Confirm first that 876 Projects is provisioned for a new Cloud organization end to end; fix what is missing at its owner.
2. Settings, Users: Invite people (email, role, projects), pending list with resend, copy link and cancel, remove, change role. Roles: admin, member, guest.
3. Project settings, People and teams: add a person or team as lead, member or viewer; Private project switch with its effect explained before saving.
4. One access function decides reading and writing a project. Every route, list, search, docs page and export, graph edge, notification, file, MCP read and agent credential uses it. A hidden project appears as nothing, not as a locked name.
5. Agents inherit the authority of the person or Run that launched them, never more.
6. Merge COMM and CLOUD into PROJ: move records, keep old keys resolving, mark Cloud-only pages private, archive the empty entries. Rehearse on a dump; the orchestrator runs it.
7. Issue moves take the target key and keep the old one as an alias; new projects appear to admins; numbering never reuses.

## Verification
A matrix test generated from the route list: admin, member, project viewer, guest, other organization, agent credential, against public and private projects, for every reading surface. Invitation flow in a browser with a captured email. Merge rehearsal counts.

## Report
`reports/11-people-and-projects-report.md`

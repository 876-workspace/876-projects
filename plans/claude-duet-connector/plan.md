# 876 Projects connector for Claude Duet

Project: PROJ (876 Projects, prj_f4f272425dce430a897ec4d3ba6520fc)
Goal: 876 Projects connector for Claude Duet (key claude-duet-connector)
Issues: PROJ-776 to PROJ-786. No umbrella issue exists yet; see "Before import" in `runbook.md`.

Owner, 2026-12-12: Claude Duet supports custom connectors. People should be able to create and update
876 Projects goals and issues from Claude Duet, acting as themselves. Design written as the Claude Doc
"876 Projects connector for Claude Duet"; goal and issues filed the same day. This folder holds what the
web app could not take: the plan, decisions, briefs, runbook, the full design and each filed record.

## Summary

A remote MCP connector lets anyone in an 876 organization list, create and update goals and issues in
876 Projects from Claude Duet (and claude.ai or Claude Code), signed in with their own 876 account.
876 Projects is most of the way there: `mcp/` ships an MCP server with goal and issue operations, and
`mcp/src/protocol.test.ts` already serves it over Streamable HTTP. Three things are missing: a public
HTTPS endpoint, per-user sign-in through 876 identity, and a small set of typed tools an assistant can
call without a describe step. Nine gaps close that, mostly small; the largest are token audience
handling and a member list. Full design: `research/design.md`.

Code was read on 2026-12-12 at 876-workspace/876-projects `cf0135c` and 876-workspace/876 `0ab45db`.

## Issues

| Issue | Title | Intended type | Gap | Build step | Phase |
| --- | --- | --- | --- | --- | --- |
| PROJ-781 | Projects scopes and a Claude client in 876 identity | Task | 5 | 1 | Phase 1 |
| PROJ-780 | Projects API accepts more than one token audience | Enhancement | 4 | 1 | Phase 2 |
| PROJ-776 | HTTP entry point for the Projects MCP server | Feature | 1 | 2 | Phase 3 |
| PROJ-777 | Per-request identity in the Projects MCP server | Refactor | 2 | 2 | Phase 4 |
| PROJ-779 | Decision record for a separate assistant tool endpoint | Documentation | 3 | 3 | Phase 5 |
| PROJ-782 | Member list operation in the Projects API and MCP server | Feature | 6 | 3 | Phase 6 |
| PROJ-783 | Goal status on the goal update operation | Enhancement | 7 | 3 | Phase 7 |
| PROJ-784 | Goal comments and a goal filter for issue listing | Enhancement | 8 | 3 | Phase 7 |
| PROJ-778 | Assistant tool set for the Projects MCP connector | Feature | 3 | 3 | Phase 8 |
| PROJ-786 | Deploy the Projects MCP connector and connect it in Claude Duet | Task | none | 4 | Phase 9 |
| PROJ-785 | Client ID Metadata Documents and resource indicators in 876 identity | Feature | 9 | 5 | Phase 10 |

All eleven were filed as type Task, status To do, with no goal link, because the web app could not set
either (see `research/goal-linking-gap.md`). Each description starts with its intended type, the goal
name and its summary. A comment on the goal lists all eleven by release.

## Decisions

- D01 Separate connector endpoint with typed assistant tools
- D02 876 identity is the OAuth server, with per-user sign-in
- D03 Token audience: accept a list first, resource indicators later
- D04 Pre-registered public Claude client first, then Client ID Metadata Documents; no Dynamic Client Registration
- D05 Connector runs as its own process from `mcp/`
- D06 Organization comes from the token's `org_id`
- D07 No delete tools on the connector
- D08 Self-hosted installs out of scope; the 876 token check sits behind the hosted provider seam
- D09 OPEN: Live tracker signs in through 876 identity

## Phases

Steps 1 to 4 of the design's build plan are the first release (Phases 1 to 9). Step 5 comes after
(Phase 10). Phases 1, 2 and the hosted part of Phase 3 change the monorepo (876-workspace/876); the rest
change 876-workspace/876-projects.

### Phase 1
Projects scopes and the Claude client in 876 identity. Brief 01. Covers PROJ-781. Monorepo
(`apps/api/src/modules/oauth`). Runs first, beside Phase 2.

### Phase 2
Token audience list in the hosted Projects API. Brief 02. Covers PROJ-780. Monorepo
(`packages/projects-hosted`). Runs beside Phase 1.

### Phase 3
HTTP entry point at `/mcp` with the 401 gate and protected resource metadata. Brief 03. Covers PROJ-776.
876-projects `mcp/`, plus the 876 token check in `packages/projects-hosted`. Runs after Phase 2 (it uses
the audience list).

### Phase 4
Per-request identity. Brief 04. Covers PROJ-777. Runs after Phase 3: both change `mcp/src` startup and
`principal.ts`.

### Phase 5
ADR for the separate assistant tool endpoint. Brief 05. Covers PROJ-779. Runs any time before Phase 8.

### Phase 6
Member list operation. Brief 06. Covers PROJ-782. Runs beside Phases 3 to 5 (API and catalog only).

### Phase 7
Goal status on goal update, goal comment operations and a goal filter on issue listing. Brief 07. Covers
PROJ-783 and PROJ-784. Runs beside Phase 6; both add catalog entries, so the second to finish rebases.

### Phase 8
Sixteen typed assistant tools on the connector endpoint. Brief 08. Covers PROJ-778. Runs after Phases 4,
5, 6 and 7.

### Phase 9
Deploy at `https://<projects host>/mcp`, check from Claude Code, connect in Claude Duet and try the six
example asks. Brief 09. Covers PROJ-786. Runs after Phases 1 to 8 are merged and deployed. Owner steps
included.

### Phase 10
Client ID Metadata Documents and RFC 8707 resource indicators in 876 identity. Brief 10. Covers PROJ-785.
After the first release. Removes the client ID step from connecting and replaces D03's audience list.

### Phase 11
Documentation. Brief 11. Covers the goal (no documentation issue filed). Runs after Phase 9 for the first
release; the connect page is updated again when Phase 10 merges.

## Risks

- D09 is open: if the live tracker signs in only through local sign-in, 876 identity tokens won't match
  its users and D02 needs revisiting before Phase 1.
- How 876 picks `org_id` for a third-party client is unchecked (D06). Someone in several organizations
  may land in the wrong one.
- The current MCP schemas take Unix seconds; the connector tools take YYYY-MM-DD. Phase 8 converts at
  the edge; a mismatch would silently shift due dates by time zone.
- `issue.create` may record the default user rather than the signed-in person until Phase 4 lands; check
  before Phase 9.
- The deployed host must be reachable from Anthropic's network, 160.79.104.0/21, for both `/mcp` and the
  876 sign-in pages. A firewall or private DNS name blocks connecting with no clear error.
- Update tools overwrite fields; Claude treats them as destructive. Phase 8 must pass `expectedRevision`
  through so two editors don't overwrite each other.
- ADR 0007 (one tool list for every caller) stands until Phase 5's ADR is accepted.

## Verification

- An unsigned POST to `/mcp` returns 401 with `WWW-Authenticate: Bearer resource_metadata="..."`.
- Both protected resource metadata paths name the connector URL as `resource` and the 876 issuer as the
  only authorization server.
- Two people connected at once each act as themselves; comments and changes carry their names.
- All 16 tools listed with their annotations; read tools can be set to Always allow without allowing any
  write.
- The six example asks in `runbook.md` work end to end in Claude Duet.
- Disconnecting in Claude or revoking in 876 ends access (`invalid_grant` on the next refresh).
- `pnpm typecheck`, `pnpm lint` and the `mcp/` tests pass in 876-projects; the touched packages' checks
  pass in the monorepo.

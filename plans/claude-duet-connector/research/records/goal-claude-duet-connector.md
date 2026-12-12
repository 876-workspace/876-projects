TITLE: 876 Projects connector for Claude Duet
SUMMARY: A custom Claude connector so people can list, create and update 876 Projects goals and issues from Claude Duet, signed in with their own 876 account.

## Summary

A remote MCP connector that lets anyone in an 876 organization create, read and update goals and issues in 876 Projects from Claude Duet (and claude.ai or Claude Code), acting as themselves through 876 identity sign-in. 876 Projects is most of the way there: the `876-projects` repo ships an MCP server with goal and issue operations, and that server already answers over Streamable HTTP in its own tests. Three things are missing: a public HTTPS endpoint, per-user sign-in through 876 identity, and a small set of plain tools an assistant can call without a describe step.

Full design doc: "876 Projects connector for Claude Duet" (Claude Doc, 12 Dec 2026). Tags below: (read) = seen in code on 12 Dec 2026 at 876-workspace/876-projects cf0135c and 876-workspace/876 0ab45db; (inferred) = reasoned conclusion that needs checking.

## Recommendation

- **Tools:** 16 typed tools (list, get, create, update for issues and goals, plus comments, statuses, labels and members), modelled on Linear's connector, each a thin wrapper over an operation the MCP server already registers.
- **Sign-in:** 876 identity is the OAuth server. Claude signs in with a public client pre-registered in 876 first, and with a Client ID Metadata Document once 876 supports it.
- **Hosting:** a small HTTP entry in the existing `mcp/` package, run as its own process at `https://<projects host>/mcp`.
- **Effort:** nine gaps, mostly small. The largest are token audience handling in 876 identity and the Projects API, and a member list.

## What 876 Projects has today (read)

| Part | Path | What it does today |
| --- | --- | --- |
| Web app | `src/` | Next.js app. Hosted dev runs it with `IDENTITY_PROVIDER=876` (`scripts/dev-projects.mjs` in the monorepo). |
| API | `apps/api/src` | Express and Prisma service on port 4030, routes under `/v1/organizations/:org/...`. |
| SDK | `sdk/` | Typed `@876/projects` client and wire contracts. |
| MCP server | `mcp/` | `@876/projects-mcp`, built for coding agents. Six gateway tools over 288 registered operations. |
| CLI | `cli/` | `eight76` command; logs in and installs the MCP server into Claude Code and Codex. |

The monorepo holds only the hosted wiring (`packages/projects-hosted`) and a pinned SDK copy (`vendor/projects-sdk`).

### Records a connector needs (read)

| Record | Key fields | Notes |
| --- | --- | --- |
| Project | name, key (issue prefix such as BILLING), status, health, priority, lead, start and target dates | Status: planned, active, paused, completed, canceled. |
| Issue | identifier (BILLING-12), title, summary (280 chars), description, status, priority, assignee, labels, goal, cycle, parent, estimate, due date, revision | Status: backlog, todo, in-progress, in-review, done, canceled, mapped to a configurable workflow state. Priority: none, low, medium, high, urgent. |
| Goal | key, name, summary (280 chars), description, status, owner, start and target dates, parent goal, exit criteria, sections, comments | Status: open, completed, canceled. Goals belong to one project and group its issues. |
| Label | name, colour, description, group | Shared across the organization. |
| Comment | body, author, on an issue or a goal | Goal comments exist in the API (`/goals/:id/comments`) but have no MCP operation. |

### The existing MCP server (read)

- **Tools:** projects_context, projects_read, projects_write, projects_describe, projects_workflow, projects_session. The model names a resource and action (such as `issue.create`) and calls projects_describe first for the input shape. ADR 0006 and ADR 0007 fix this six-tool list for every caller.
- **Goal and issue operations:** issue.list, issue.get, issue.create, issue.update, issue.history, issue_comment.create, issue_comment.list, goal.list, goal.get, goal.create, goal.update, goal.delete, project.list, project.get, label.list, label.create, workflow_state.list, cycle.list.
- **Transport:** stdio only in production (`mcp/src/index.ts`). `mcp/src/protocol.test.ts` already serves the same server through `createMcpHandler` from `@modelcontextprotocol/server` 2.0.0 with the Streamable HTTP client, on MCP 2026-07-28.
- **Auth:** one service key (`API_876_SECRET_KEY`), one organization (`PROJECTS_ORGANIZATION_ID`) and an optional default user, from environment variables. Fine for one person's coding agent, not for a connector many people sign in to.

### Identity (read)

- 876 identity (Core API, `apps/api/src/modules/oauth`) is an OAuth 2 and OpenID Connect server: authorize, token, userinfo, revoke, introspect, consent and JWKS. It supports authorization code with S256 PKCE, public clients (`none` auth), refresh tokens with rotation and reuse detection, and offline_access. Access tokens are RS256 JWTs whose audience is the client ID they were issued to. It serves OpenID discovery but no `registration_endpoint` and no Client ID Metadata Document support.
- The hosted Projects API checks 876 access tokens against JWKS and introspection, with one expected audience (`OAUTH_AUDIENCE`). A service caller can pass a signed-in person's token in `x-actor-session-token`; the API verifies it before acting as that person.
- Self-hosted Projects has its own local sign-in and can sign in through any OpenID provider, but it is not an OAuth server itself.

## How Claude custom connectors work (from Anthropic's connector docs)

- **Transport:** Streamable HTTP at one URL, such as `https://projects.example.com/mcp`. Calls come from Anthropic's network, 160.79.104.0/21, so the server and sign-in pages must be reachable from there.
- **Adding it:** personal plan: Customize > Connectors > Add custom connector, then the URL. Team and Enterprise: an Owner adds it under Organization settings > Connectors; each member connects with their own account. In Claude Duet the connection shows under Settings > Plugins or Connections.
- **Sign-in options:** OAuth per user (recommended), a fixed request header such as an API key (beta, Owners only, one shared identity), or none.
- **Discovery:** an unsigned call gets 401 with `WWW-Authenticate: Bearer resource_metadata="..."`, pointing to a protected resource metadata document (RFC 9728) whose `resource` must equal the connector URL exactly. Claude uses only the first `authorization_servers` entry and reads its RFC 8414 or OpenID discovery document.
- **Client identification, in order:** Client ID Metadata Document (only when the server advertises `client_id_metadata_document_supported: true` and `none` auth), Dynamic Client Registration, or a client ID typed under Advanced settings. Claude always sends S256 PKCE and uses redirect `https://claude.ai/api/mcp/auth_callback`. Claude Code uses a loopback redirect on any port.
- **Tokens:** token endpoint accepts form-encoded bodies and answers within 10 seconds (30 for refresh). Public-client refresh tokens should rotate; a dead refresh token returns `invalid_grant`. Claude asks for offline_access when listed.
- **Tool permissions:** each tool gets Always allow, Needs approval or Blocked. Annotations (readOnlyHint, destructiveHint) decide how Claude treats a call, so one tool that both creates and deletes can't be allowed safely.

### What Claude Duet adds (inferred)

- Duet reads freely inside a task, so list and get tools run without a prompt.
- Duet writes only when the person's message names the target and details; otherwise it shows the change and asks once.
- Task threads, the morning brief and check-ins start from connected tools, so a connector that lists "issues assigned to me, due this week" lets them mention 876 Projects work unasked.
- Duet treats tool descriptions and results as data; plain tool names and short descriptions work best.

## Sign-in flow (design inferred; 876 capabilities read)

1. Add the connector by URL. First version: under Advanced settings, enter the client ID of a public OAuth client named "Claude" registered in 876 with redirect `https://claude.ai/api/mcp/auth_callback`. No secret: 876 accepts `none` auth with PKCE.
2. Claude calls `/mcp` with no token. The server answers 401 with `WWW-Authenticate: Bearer resource_metadata="https://<projects host>/.well-known/oauth-protected-resource/mcp", scope="projects:read projects:write"`.
3. That document names the connector URL as `resource` and the 876 issuer as the only `authorization_servers` entry.
4. Claude reads 876's OpenID discovery and opens `/oauth/authorize` with S256 PKCE. The person signs in with 876 and approves on the consent screen, which shows claude.ai is asking.
5. Claude swaps the code at `/oauth/token` for an access token and a rotating refresh token (offline_access).
6. On every MCP call the server checks the JWT against 876's JWKS (issuer, audience, expiry, scope), takes the user and organization from `sub` and `org_id`, and builds the tools for that person.
7. The server calls the Projects API with its own service credential and passes the person's token in `x-actor-session-token`. The API verifies it again and applies the person's permissions, so the connector can never do more than they can in the app.
8. Disconnecting in Claude or revoking in 876 ends access. The next refresh gets `invalid_grant` and Claude asks to connect again.

Decisions inside the flow: token audience (accept a list first, RFC 8707 later); scopes projects:read and projects:write with 403 `insufficient_scope` step-up; pre-registered client first, then CIMD, skip DCR (it creates a new client on every connection); organization comes from the token's single `org_id`, chosen at sign-in (inferred; check how 876 picks `org_id` for a third-party client).

Rejected: a fixed API key header (beta, Owner-set, one shared identity, so comments and changes wouldn't carry the person's name); a separate login inside the MCP server (duplicates 876 identity); self-hosted Community installs in the first version (no OAuth server; later would need a minimal one, PKCE plus CIMD, on top of local sessions; keep the 876-specific token check behind the hosted provider seam so the open-source repo doesn't depend on 876).

## Where the server lives (inferred)

- Its own small process from `mcp/`, served at `/mcp` on the Projects host. Claude calls only this service; it checks the 876 token, then calls the Projects API as the person, so the API stays the one place that decides permissions.
- Why its own process: `mcp/` already builds with tsup and has the server factory (`buildProjectsMcpServer`); a separate process leaves the web app's Next build alone and restarts independently.
- Transport: Streamable HTTP through `createMcpHandler` (as in `protocol.test.ts`), plain JSON responses, no session ID, so any instance takes any call. Keep MCP 2026-07-28 with legacy negotiation, as the stdio server does.
- Hosted and open source: the HTTP entry and a small "who is calling" interface live in 876-projects; the 876 token check plugs in through the hosted provider package (`PROJECTS_PROVIDERS_ENTRY` in `packages/projects-hosted`), like identity, billing and storage.
- Alternative: a route handler at `src/app/mcp/route.ts` in the web app saves a process but ties the MCP build to the web build. Only worth it if a second process is a burden.

## Example asks in Claude Duet (inferred)

| You ask | What Claude calls | What you get back |
| --- | --- | --- |
| "File a Billing issue: invoice PDFs show the wrong tax for Jamaica, high priority." | list_projects (finds BILLING), create_issue | "Filed BILLING-41, high priority, in Todo" with its link |
| "What's on my plate in Console this week?" | get_me, list_issues (assignee me, project CONSOLE, due this week) | A short list, nearest due date first |
| "Make a goal in Accounts: passkey sign-in live by 31 January, and put ACCOUNTS-7 to 12 under it." | create_goal, link_issues_to_goal | The new goal with six issues under it |
| "Move BILLING-41 to in review and tell the team the fix is on staging." | list_issue_statuses, update_issue, add_comment | Status changed and comment posted under your name |
| "Close the Enterprise SSO goal; everything's shipped." | get_goal (checks open issues), then update_goal status completed | If issues are still open, Duet names them and asks before closing |
| "Reassign BILLING-41 to Dana." | list_members (finds Dana), update_issue | Duet asks which Dana if two match |

Also: longer asks (such as meeting notes into ten issues) run in a task thread that reads the project first and reports what it filed; the morning brief and check-ins can list issues due soon or overdue and goals with close target dates; reads never change anything, edits overwrite fields so Duet treats them with care, and there are no delete tools.

## Build plan

1. Prepare 876 identity: projects:read and projects:write scopes; public "Claude" client with redirect `https://claude.ai/api/mcp/auth_callback` and S256 PKCE required; Projects API accepts that client as a second token audience.
2. Add the HTTP entry to `mcp/`: `createMcpHandler` at `/mcp` in a small Node process; bearer check, 401 with resource_metadata, 403 insufficient_scope; serve both protected resource metadata paths; per-request tools from the token's user and organization; Projects API calls with `x-actor-session-token`; 876 token check in the hosted provider package.
3. Write the assistant tools: 16 typed tools over existing operations, close the small API gaps (member list, goal status, goal comments, goal filter), write the ADR, tests in the style of `mcp/src/protocol.test.ts`.
4. Deploy and connect: route `https://<projects host>/mcp` to the process behind the web app's TLS proxy, allow 160.79.104.0/21, check from Claude Code, then add in Claude Duet with the Claude client ID; try the six example asks.
5. Remove the manual client ID: CIMD and RFC 8707 resource indicators in 876 identity; consider a directory listing after.

Steps 1 to 4 are the first release; step 5 comes after.

## Success measures

- [ ] Claude Duet connects to `https://<projects host>/mcp` and signs in with an 876 account through OAuth
- [ ] All 16 tools work as the signed-in person, with their permissions, and comments and changes carry their name
- [ ] The six example asks above work end to end in Claude Duet
- [ ] Read tools can be set to Always allow without allowing any write

## Out of scope

- Delete tools (deletes stay in the app), dependencies and relations, cycles, initiatives, plans, docs, time and agent-session tools; each can be added later as one more typed tool
- Self-hosted (Community) installs, which have no OAuth server
- Dynamic Client Registration

## Open question

- Does the live tracker sign people in through 876 identity, rather than local sign-in? The design assumes 876 identity is the OAuth server.

## Sources

- Authentication for connectors (Anthropic); Add a connector that isn't in the directory (Anthropic); Lazy authentication for MCP servers (Anthropic)
- Linear connector and Linear MCP docs (22 tools); Notion MCP supported tools (about 70)
- Code: 876-workspace/876-projects at cf0135c (`mcp/`, `apps/api/prisma/schema`, `apps/api/src/modules/work-structure`) and 876-workspace/876 at 0ab45db (`apps/api/src/modules/oauth`, `packages/projects-hosted`)

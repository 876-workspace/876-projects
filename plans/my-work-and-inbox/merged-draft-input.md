# 876 Projects — My Work + Inbox Overhaul

## Merged plan for the orchestrator (ChatGPT exploration + Claude review)

| | |
|---|---|
| Status | **Proposed**. For the orchestrator to challenge, correct against the real code, and finalize. Not an approved spec. |
| Date | 15 Dec 2026 |
| Owner | Raheem McDonald |
| Inputs | (1) ChatGPT's "My Work & Inbox overhaul" exploration (kept where sound), (2) Claude's review of it, (3) mobile screenshots of the current My Work and Inbox, (4) Raheem's earlier plans and notes (Oct to Dec 2026), (5) public GitHub pages read in this pass |
| Goal | Make My Work the personal command centre of 876 Projects, fold Inbox into it, make agent (delegated) work a first-class part of it, and give admins outcome-level visibility without micromanagement |
| Not in scope | The Home page (organization-wide activity), Live View internals, Invoice/Console |

---

## 0. How to read this document

Every section is tagged so you can tell what is real from what is a proposal. **Please keep these tags when you finalize.**

| Tag | Meaning |
|---|---|
| `[EXISTING-SCREENSHOT]` | Visible in the mobile screenshots of the current app (iPhone PWA, dark theme) |
| `[EXISTING-PUBLIC]` | Read on a public GitHub page in this pass (URL in section 22) |
| `[PRIOR-PLAN]` | Stated by Raheem in an earlier plan thread (Oct to Dec 2026). Treat as a constraint, but re-confirm with him if it conflicts with the code |
| `[KEPT]` | ChatGPT recommendation adopted unchanged |
| `[CHANGED O#]` | I changed ChatGPT's recommendation. The reason is in the Override Log (section 2) under the same ID |
| `[NEW]` | Not in ChatGPT's draft |
| `[PROPOSED]` | Design that does not exist in code yet |
| `[UNVERIFIED]` | I could not confirm it. The audit in Phase 0 must |

**What this document deliberately does not contain: snippets of existing code or verified file paths.**
GitHub page fetches were rate-limited in this pass (section 3.1), so I only read search-result excerpts of the README and three PR descriptions. I did not read source. ChatGPT's draft also admitted it could not retrieve the source directories. Rather than guess at file names, every path below is marked `[PROPOSED]` or `[UNVERIFIED]`, and Phase 0 (section 17) requires the orchestrator to produce the verified inventory first. Where a repo-wide convention exists (naming, folder layout, SDK style), **the code wins over this document**.

---

## 1. Executive summary

**What we are building.** My Work stops being a stack of dashboard widgets and becomes a working surface for one person: what needs me, what I am doing, what my agents are doing for me, and what got done. The Inbox moves inside it. Home stays organization-wide, Live View stays operational observability, and a separate permission-controlled Team Work surface (later) serves admins and supervisors.

**Verdict on ChatGPT's draft.** The direction is right and most of it is kept: Home vs My Work vs Projects vs Issues roles, Option B (one personal workspace with internal views), human responsibility surviving agent delegation, "read does not resolve", deterministic focus ordering, My Work aggregating records instead of copying them, and the privacy stance on supervisor visibility. What I change is mostly **scope, order and risk**, not direction.

**The ten decisions that matter most**

1. **Four views at launch, not six.** Today, Inbox, Issues, Activity. Agents live inside Today and an Issues filter. Planner is a Today section until there is demand. `[CHANGED O1]`
2. **Quick wins first, with no schema change.** The screenshots show the real problem is layout, not missing features: four big stat cards, a dependency card that says "none", empty and disabled sections taking space, single-line truncated rows, and a giant empty Inbox box. Fix those before building anything new. `[CHANGED O3]`
3. **Inbox v1 extends what already exists.** Public PR text shows followers, mentions and notifications already exist in the API. Do not build a second "notification foundation". `[CHANGED O3]`
4. **Today is computed, not curated, in v1.** No personal-focus table until the rest works. `[CHANGED O4]`
5. **Agent chatter stays out of the Inbox.** Only transitions that need a human (input, approval, failure, stale, review) notify. Completion goes to Activity. This is how we avoid duplicating harness notifications. `[CHANGED O7]`
6. **No direct agent process control in v1.** My Work can show, request and approve, but it does not drive subscription-authenticated harnesses. This follows Raheem's provider-ToS concern and the "do not overstep T3 Code" rule. `[CHANGED O8]`
7. **One source of truth for "active".** Delegated work must reuse Live View's resolver and the Oct 19 delivery-finalization semantics, or the stale "Active now" bug will recur in a second place. `[CHANGED O9]`
8. **Team Work waits for Teams/Roles.** It has a hard dependency on the Teams plan (Oct 23). Everything personal can ship before it, provided six "seams" are kept (section 14). `[CHANGED O10]`
9. **Hosted vs standalone.** Calendar/reminders sit behind a provider port so the open-source build works without 876 services. SDK naming follows the agnostic `client.*` convention. `[CHANGED O12, O13]`
10. **Home and My Work share components, not code paths.** The Dec 14 plan wants "completed today", agenda and "recently completed" on Home; this plan wants them in My Work. Same components, different scope parameter. `[CHANGED O16]`

**Answer to "should this come before or after the members/roles work?"** Personal My Work first, right after the condensing pass. Team Work after Teams/Roles. Details and the dependency diagram are in section 14.

**Answer to "can the external reviewer read the repo?"** Partly. See section 3.1 for exactly what worked and the caveats (including that the public repo describes itself as frozen).

---

## 2. Override log: where I changed ChatGPT's recommendation, and why

Raheem asked for every change to be explicit. IDs are referenced throughout the document.

| ID | ChatGPT said | I say | Why |
|---|---|---|---|
| **O1** | Six views inside My Work: Today, Inbox, Issues, Agents, Planner, Activity | Four at launch: Today, Inbox, Issues, Activity. "Delegated" is a Today section plus an Issues filter. Agenda is a Today section. Agents and Planner become tabs only if usage justifies them | Six segments do not fit a 390px screen. The Dec 14 modernization direction is bare PM features first. Live View already covers agent observability, so a full Agents tab risks duplicating it |
| **O2** | Segmented tabs or bottom segmented views for switching | On mobile the large title is the view switcher (`Today ˅`, `Inbox ˅`) plus an attention badge on the bottom-nav My Work icon. Desktop uses a sub-nav or tabs | The app already uses title-as-filter (the Inbox screenshot shows `Inbox ˅`; the public PR for the mobile pass describes the page title as the status filter on Issues and Board). Consistent with the existing pattern, saves vertical space, no overflow |
| **O3** | Phase 1 audit, then shell, then adaptive rows, then a notification foundation (phase 4), then the unified Inbox (phase 5) | Phase 0 audit, then **Phase 1 quick wins with no schema change**, then Today, then Inbox v1 built by **extending the existing notification records** | The screenshots show layout problems that can be fixed in days. ChatGPT marked notifications "not verified" and planned a new foundation, but a public PR (#615) shows followers, token-only mentions and notifications already in the API |
| **O4** | Personal focus list (`PersonalFocusItem`, planned date, position) is part of Today from the start | Today v1 is computed from existing data (needs-you, in progress, delegated, due, completed). Pinned focus and planned dates arrive in Phase 7 | Avoids a new table, a new sync problem and a new ordering UI before the basics are proven. 7 in-progress issues does not need a planner yet |
| **O5** | Twelve inbox categories | Five user-facing filters (Needs action, Mentions & replies, Assigned & following, Agents, Captures) over a richer internal `reason` enum | Twelve chips is a desktop idea. A phone needs a short filter row. The richer enum is kept so desktop and future views can use it |
| **O6** | One merged inbox feed including captures | Notifications and captures stay separate sources. Captures is a source toggle; the "All" view shows a single "N captures to triage" row at the top | Merging two sources into one cursor-paginated stream is a known source of duplicate/missing rows. Captures also have a different lifecycle (triage into issues) |
| **O7** | "Agent updates: execution completed, failed or paused" are Inbox notifications | Completion and progress go to Activity (and an optional digest). Inbox gets only human-action transitions: needs input/approval, failed, stale/disconnected, review requested | Raheem wants PWA notifications that do not duplicate harness notifications. One agent run can emit dozens of events. Low-end Android users |
| **O8** | My Work offers send instructions, pause, resume, cancel, retry, reassign | Capability tiers. v1: read, plus "request" (comment/instruction queue the agent pulls through MCP), plus approve/reject only for approvals Projects itself issued. Direct process control (pause/cancel/resume) is off by default and behind a flag | Raheem's stated worry about AI-provider ToS and the Dec 14 rule that Projects must not overstep T3 Code. Usage/fleet features are being modularized, not extended. ChatGPT itself notes "request is not confirmation" |
| **O9** | Twelve-plus agent presentation states (queued, starting, running, awaiting input, awaiting approval, blocked, paused, quota exhausted, disconnected, failed, canceled, completed, awaiting review) | At most seven badges, derived from the existing Run/Execution/Issue lifecycle: Running, Needs input, Needs approval, Failed, Stale, Completed, Canceled. "Active" comes only from Live View's presence resolver | Oct 19 Delivery Finalization plan: presence expiry never auto-completes; stale non-terminal work shows as needs-attention; the TRI-1 incident was a second computation of "Active now" disagreeing with the run |
| **O9b** | D07: execution completion and accepted issue completion are distinct | Keep the idea, but **do not add an "accepted" state**. Per the Oct 19 plan the agent closes the Issue when implementation finishes; a human who wants changes reopens via a **new Run**. The review surface is "Completed by agent: review report" with a "Request changes" action that creates that new Run | Avoids a competing state machine. Matches Raheem's stated pattern: agent opens, updates, closes, and reopens if changes are requested |
| **O10** | Team Work is Phase 10 with no stated dependency | Hard dependency on the Teams/Roles plan. v1 permission is org admin plus team owner (no new role). Org policy toggle for member-work visibility. A "what admins can see" panel shows members exactly what is visible. No rankings | The Teams plan (Oct 23) only has owner/member roles. Visibility rules must hang off real roles. Transparency is what keeps this from feeling like surveillance |
| **O11** | Proposed `src/features/my-work/...` and `apps/api/src/modules/...` trees | Do not prescribe folders. Conform to the real layout found in Phase 0 | Two layouts are plausible: the standalone repo (ChatGPT reports `src/`, `apps/api/src/`, `sdk/`, `mcp/`, `cli/`) and the earlier monorepo shape (`apps/projects-api`, `packages/projects`, `packages/projects-ui`, `apps/projects-app`) |
| **O12** | `sdk.myWork.*` | `client.myWork.*` with typed resources following the existing SDK shape, no "876" strings in public names | Dec 14 provider-neutral/agnostic decision and the `client.auth.login`-style SDK direction |
| **O13** | "Verify provider integration" for events and reminders | Define a `WorkProvider` port. Hosted: the 876 Work service (public monorepo README: shared service, tasks and reminders, scoped `work.*` keys). Standalone: none or ICS. Section states distinguish `unavailable` (broken) from `not_configured` (hidden) | Standalone installs must not show a permanent error or an empty "No events" that is actually a missing provider |
| **O14** | (Not addressed) sequencing against condensing and Teams | Condensing, then personal My Work, then Teams/Roles, then Team Work | See section 14 |
| **O15** | "Daily metrics need explicit definitions" (listed, not defined) | Definitions supplied in section 12 | The orchestrator should not have to invent them |
| **O16** | Completed today, agenda and activity live inside My Work | Same components also serve Home with an organization scope. Home shows recently completed across the org; My Work shows me plus my delegated work | Dec 14 plan placed these on Home. Building twice is the failure to avoid |
| **O17** | No gamification, streaks or leaderboards | Kept for Projects. Note: the Invoice Achievements/streaks plan (Dec 9) is a separate product decision scoped to Invoice and is not contradicted | Avoids confusion between two plans |
| **O18** | Four stat cards become a compact strip | Kept, specified: one wrapping row of tappable chips, zero-count chips hidden (except when the zero is the news, which is never in v1) | Directly addresses the screenshots |
| **O19** | Competitor findings presented as researched | Carried over, but I did **not** independently re-verify every Linear/Jira/Plane/OpenProject/Leantime claim in this pass. I added a few references that surfaced during search (section 5.3) | Honesty about verification depth. The orchestrator should spot-check anything load-bearing |

---

## 3. Evidence, access and verification status

### 3.1 Can the external reviewer read the repository? (answer to Raheem's question)

| Check | Result |
|---|---|
| Normal web search finds `github.com/876-workspace/876-projects` | **Yes.** Public repo. Search excerpt shows the README and an AGPL-3.0-only license |
| Repository description | "Frozen 876 Projects product; historical preservation during Invoice-first consolidation" `[EXISTING-PUBLIC]` |
| Normal web search finds `github.com/876-workspace/876` | **Yes.** The monorepo (pnpm/Turborepo), including merged Projects PRs #615, #617 and #626 `[EXISTING-PUBLIC]` |
| Fetching the repo root and PR pages directly | **Failed in this pass**: "fetch rate limit exceeded" on three attempts. No source tree, no file contents were read |
| GitHub connector | Not used (Raheem asked to try normal web access first; not needed for this document) |

**Caveats the orchestrator and any external reviewer must handle**

1. **"Frozen" vs "being worked on."** The public repo describes itself as a frozen product preserved during the Invoice-first consolidation (Oct 20 decision). Raheem is now actively modernizing Projects again (Dec 14). The public copy may be behind the working copy. **Verify the commit SHA and branch before treating any file as current.**
2. **Two repo shapes.** README excerpts for the standalone repo list `sdk/` (the typed `@876/projects` client). ChatGPT reports `src/` (Next.js), `apps/api/src/` (Express + Prisma), `mcp/`, `cli/`, `plans/`, `tests/`. The monorepo shows `packages/projects`, `apps/projects-api`, and package names `@876/projects-ui`, `@876/projects-app`, `@876/projects-mcp`, `@876/ui`, `@876/storage`. I could not confirm the current layout.
3. **Personal vs org repo.** ChatGPT reported that the repo under Raheem's personal profile was not publicly reachable. Raheem has said the org repo is a synced copy. Confirm which is the source of truth and how stale the sync is.
4. **Search-visible PR text is dated Sep 2026.** It describes the state at that time, not necessarily today.

### 3.2 What exists today: observed in screenshots `[EXISTING-SCREENSHOT]`

Mobile PWA, iPhone, dark theme. Bottom bar: Home, My Work, Projects, Issues, More, plus a floating `+` and a search button.

**My Work page (top to bottom)**

| Element | Observation |
|---|---|
| Large title "My Work" | Title collapses to a small centered title on scroll |
| Four stat cards (2x2) | Assigned 7, In progress 7, Overdue 0, Agents working 0. Each card is tall; together with the next card they fill most of the first screen |
| "Unblocks the most work" card | Shows "No dependencies to resolve." (empty, still takes a full card) |
| "Assigned to me" list | Single-line rows: mono issue ID, title truncated with an ellipsis, project key, priority dot + label, status text. Rows seen: CON-147, INV-547, INV-516, INV-513, INV-453, INV-479, CORE-24. Titles are cut at roughly 20 characters. The project key repeats what the ID already says. No wrapping |
| "My teams' Issues" | "No open Issues for your teams" (empty section still shown) |
| "Assigned Goals" | "Goals are turned off for this organization." (disabled section still shown) |
| "My agents' work" | "None of your agents are working on an Issue right now" (while 7 issues are In progress) |
| "Upcoming events" | "No upcoming events" |
| "Reminders" | "No reminders due" |

**Inbox page** (reached from **More**, the bottom bar highlights "More")

| Element | Observation |
|---|---|
| Title `Inbox ˅` | Title with a dropdown chevron (a view/filter switcher pattern already exists) |
| One large card | Subtitle "Captured ideas waiting to become work.", centered "No captures", footer "0 captures in this view". The card is roughly a third of the screen when empty |
| Meaning | This Inbox is a **capture queue**, not a notification inbox |

### 3.3 What exists today: public sources `[EXISTING-PUBLIC]`

| Fact | Source |
|---|---|
| Public repo, AGPL-3.0-only. README: projects, issues with acceptance criteria and lifecycle status, labels, custom fields, comments, reactions, attachments, dependencies, development links; software-understanding catalogue; delivery library; SDK in `sdk/` (`@876/projects`, typed client + wire contracts shared by web app, CLI and MCP server); MCP server (`@876/projects-mcp`, binaries `876-projects-mcp`, `876-projects-capture`, `876-projects-doctor`; env `PROJECTS_API_URL`, `LOCAL_SERVICE_KEY` or saved login); credentials file `~/.config/876/credentials.json` mode 0600 | Repo README (search excerpt) |
| Monorepo is pnpm/Turborepo. `@876/projects` lives in `packages/projects` (session, service and operator entrypoints, wire contracts at `@876/projects/contracts`). `apps/projects-api` owns projects, issues, labels and comments in its own datastore and references the 876 organization by an opaque ID | Monorepo README |
| **876 Work** is a shared platform service. CRM's Tasks and Reminders are stored in Work. Product apps reach it at the integration tier with their own app key and four scopes `work.{tasks,reminders}.{read,write}`; the operator tier prepares the workspace (`workspace.work.ensure`) | Monorepo README |
| PR #615 (Sep 16 2026): followers, **token-only mentions that produce notifications**, an **activity read model with cursor pagination**, discussions (15-minute author edit window with history), wiki, client grants, `clientVisible` flags, portal. UI: activity feed, follow, discussions, mention input | PR #615 |
| PR #626: Issues and Board page title **is** the status filter, filters in a popover with removable chips; a large-title app bar below the `sm` breakpoint in `ResourceToolbar`; "phases, time, timesheets and notifications get the phone list"; an `issue_brief` MCP tool; `capture_create` MCP tool that takes a thought without naming a project; test counts for `@876/ui`, `@876/projects-ui`, `@876/projects`, `@876/projects-api`, `@876/projects-mcp`, `@876/storage`, `@876/projects-app` | PR #626 |
| PR #617: public integration API, webhooks fed by an automation outbox, CSV/Jira/Trello/Asana/Zoho import, operator entrypoint `@876/projects/operator`, MCP read tools and scoped writes | PR #617 |

**Implications for this plan**

- A notification concept, an activity read model, followers and mentions **already exist** in the API (as of Sep 2026). Inbox v1 must extend them.
- Time tracking and timesheets exist as modules. "Time logged" can feed Activity if the module is enabled.
- A capture concept and an MCP capture tool exist. The Inbox capture queue has a real backend.
- Issues already have acceptance criteria. That supports a per-criterion review affordance later (section 11).

### 3.4 Constraints from Raheem's earlier plans `[PRIOR-PLAN]`

| Plan / date | Constraint for this work |
|---|---|
| Projects modernization, Dec 14 | Bare PM features first. Immediate focus: Live view, completed today, agenda for today/tomorrow/week with a mini calendar, recently completed on Home. Hide/modularize (not delete) usage/fleet, diffs and PR features. Keep AI catalogs and harnesses. Raheem uses his own harnesses (Claude Code, Codex, Cursor, T3 Code mobile); Projects integrates under the hood and must not overstep T3 Code. Wants My Work possibly as an inbox, agent communication from Projects (worried about AI-provider ToS), and PWA notifications that do not duplicate harness notifications. Open source (AGPL-3.0-only), provider-neutral, no "876" in public names except product name and license/copyright, `client.auth.login`-style SDK. One codebase for hosted and standalone |
| Teams, People, Groups & Teamspaces, Oct 23 (Proposed) | Core owns identity, org membership, IAM Groups. Projects owns work Teams. Teams own the issue key and counter; `Issue.teamId` required, `projectId` eventually optional; Open/Closed/Private access modes; Team roles owner/member only; `ProjectMember` becomes `ProjectCollaborator`; Group-to-Team sync via bindings; migration is expand/backfill/enforce/contract |
| Delivery finalization, Oct 19 | Agent opens work, updates, closes on implementation finish even if not committed or merged, reopens if changes are requested. Server-owned atomic `runs_complete` (Run + root Execution + Issue). New Run for follow-ups; terminal Runs immutable. Presence expiry never auto-completes. "Active now" only for fresh presence; stale non-terminal work is needs-attention. Incident: TRI-1 stayed under Active now after finishing |
| Agent access and data policy, Oct 19 | MCP tools grouped into feature families, configurable globally and per project, provisioning supplies defaults; **session transcripts disabled by default**; admin-disabled workspace settings are inherited by all users |
| Live View resume reliability, Oct 13 | Live disappearing after backgrounding/returning in PWA/browser/desktop. My Work must not repeat this: refetch on resume, no single fragile realtime channel |
| Mobile native UX spec, Oct 14 | Large title, Apple Games/iMessage-style section headers and list rows, avatar button at top opening an account sheet, list items separated rather than one big card |
| Adaptive UI design system, Dec 14 | UI wrapped in adaptive components so desktop-vs-mobile logic lives in components; Console first; Jamaica market is mostly mid/low-end Android on the PWA/web |
| Frontend loading standard, Dec 11 | Every page has a skeleton shaped like its content; repo-wide data-loading rules; server vs client rendering guidance |
| Saved views, Dec 12 | Saved Views and advanced filters originate in Projects and are now in Invoice/Console; wants per-user personal default view and "Active" as the default list filter |
| Invoice focus, Oct 20 | Invoice is the primary product; Projects work is bounded and should stay lean |

### 3.5 Unverified items the audit must resolve `[UNVERIFIED]`

1. The actual My Work route/component and its data queries; the capture Inbox route/component; the bottom-nav component and how Inbox is mounted under More.
2. The notification model, service and endpoints behind PR #615 (fields, recipient key, read state, delivery, pagination). Does it already have `readAt`, archive or snooze?
3. The activity read model: can it answer "what did I complete today" and attribute agent completions to a responsible human?
4. Run / Execution / Issue lifecycle models, `runs_complete`, the Live View presence resolver, and whether an "approval" or "awaiting input" signal exists.
5. How "agents" are tied to a person (owner of an agent, who delegated a run). The screenshot says "My agents' work", so some relation exists.
6. What "My teams' Issues" is computed from today (Teams plan is still Proposed).
7. What feeds "Upcoming events" and "Reminders" (the 876 Work service? Google? the avatar shows a Google badge, which may only be the account).
8. Whether goals are a module flag and how modules are enabled/disabled (needed for "hide, don't render").
9. Time module and timesheets: enabled per org? exposed through the SDK?
10. Saved views implementation in Projects (to provision "My Issues" views).
11. Realtime transport used by Live View (SSE/WebSocket/polling) and how resume is handled.
12. Which repo/branch/commit is the live source of truth (section 3.1).

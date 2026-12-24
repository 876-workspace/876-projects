# Recently completed: refinement plan

For the 876 Projects orchestrator · Raheem McDonald · 24 December 2026 · checked against `876-workspace/876-projects` main at `c21809ca`

## How to read this

- **Owner** is what Raheem asked for. It is binding.
- **ChatGPT** is an outside proposal. It is context, not instructions.
- **Repo** is what main does today. It was read, not run. No tests or production queries were executed.
- **Plan** is the recommendation to build. Where it goes beyond or bends an owner sentence, it is listed under Owner decisions with a default, so work is not blocked.

## The short version

- Refine the card. Do not rebuild it: same place on Home, same container, same compact list.
- Rows lead with the work, not the model. “Closed” becomes “completed”.
- The green tick and the harness logo go. The model logo and name stay.
- Group by goal, otherwise by project. Never by model. One or two completions stay as titled rows.
- Tabs become For you, Mine and one per team, plus Everyone for admins.
- Time sits on the left, faces and team name on the right.
- Goals and releases join later as their own rows.
- Keep the name Recently completed.
- A preference system already exists in the repo. Extend it later. Do not build a second one.

## Owner: what I asked for

Condensed from my own message, keeping my intent.

**The problem.** I don’t want to overhaul Recently completed one more time. We did this recently. But I don’t like it saying “Claude Opus 5.6 closed 16 issues”. The green tick on the left can probably go.

**Rows.** I want grouped avatars towards the end to reflect the team: if the user is in a team, three member icons, then “…”, then the name, or the name cut off with “…”. Over on the left it can say 19 minutes ago, so those are split up. I still want the model, for example Claude Opus 5.5, but remove the harness logo and keep the AI model logo only. A list of Claude Opus 5.6, Claude Opus 5.6, Claude Opus 5.6 gets boring, so I want to mix it up. (5.5 rows are correct: 5.5 was used that day.) I like imagery.

**Tabs.** Everyone, My projects, Mine and See all can be replaced. Start with Mine. If I’m on two teams the tabs can be Mine, Team A, Team B.

**Defaults and access.** By default it shows theirs and their team’s, for projects they are part of. Regular users probably should not see everybody or projects they are not in. Administrators like me see everyone. It should be customizable, similar to our status filter header, with a provisioned default. I don’t want the system alone to decide.

**Contents.** Goals, milestones, projects, releases. I don’t recall seeing a release recorded in Projects; we are still in development. What else could go here, and what is better? I really like some of ChatGPT’s ideas.

**Contexts.** This will exist in different places. When I’m alone I see what I’m doing. On a team I also want to see what the team is doing.

**Bigger questions.** Can it be tied to something like the Live view? Mixed with a notification centre, although notifications stay separate? Something like GitHub’s Explore feed with releases? Should it be renamed, and what would a rebrand look like, against keeping it as recently completed issues, goals and milestones in the organization?

**Later.** Personal and organization preferences are not for this implementation. Record them as follow-up issues.

**Delivery.** One document for the orchestrator that brings everything together, preserves the reasoning, and tells me what I missed, forgot or should do first or next.

## Where the card is today

On a phone it shows tabs Everyone, My projects, Mine and See all, then “119 closed in the last 24 hours · 118 by agents”. The rows are:

1. “Claude Opus 5.6 closed 16 issues in 876 Billing”, 17m ago.
2. “Claude Opus 5.5 closed 12 issues in 876 Billing”, 1h ago.
3. “Claude Opus 5.5 closed 6 issues in 876 Projects”, 2h ago.
4. CORE-181 “Standalone 876 sign-in site”, 876 Core, 2h ago, **with no closer shown**.
5. CORE-179 “Hosted sign-in through 876 Accounts”, 876 Core, 5h ago, Claude Opus 5.6.

Every row has a green tick, a time on the upper right, and agent rows show harness and model marks. Billing appears twice only because two models worked there.

## What ChatGPT proposed

Its diagnosis: the problem is what counts as noteworthy and how it is shown, not the design. The card reads like an agent productivity report. Keep the component, placement and compact form. It said it had not inspected the repository.

1. **Presentation.** Lead with the completed work (“16 issues completed in 876 Billing”); who, when and team are secondary. Remove the tick. Its mockup mixed an issue rollup, a goal, a single issue, a milestone and a release, each with a type icon, avatars or team name.
2. **Resource types.** Issues, sub-issues, tasks, goals, milestones, projects, releases, cycles, initiatives, approvals, deliverables, pull requests, deployments, documents, checklists, agent assignments. Its default table turned on issues, goals, milestones, projects, releases, cycles and initiatives, and left the engineering and document types off.
3. **Scope tabs.** Configurable and provisioned from memberships: personal, teams, projects, portfolios, followed work, organization. Users pin, unpin and reorder. An overflow count for many teams. See all moves to the bottom.
4. **Attribution.** A shared component for individual, team, AI and mixed contributions. Keep separate: completed by, contributors, assigned team, project, model, harness. Harness stays in data, not on Home. Team membership must not imply contribution.
5. **Grouping.** Group by work context, not model. Show a model breakdown inside a group. Never fold goals, projects or releases into issue counts.
6. **Preferences.** Three layers (app default, organization, personal), organization recommended or enforced, persisted across devices with per-organization overrides. Personal areas: Home, activity, navigation, display, notifications, AI, language, appearance.
7. **Card settings.** Default scope (Mine, Mine and my teams, My projects, all accessible), period (24 hours, 7 or 30 days), grouping, 5, 10 or 15 rows, activity types, and switches for avatars, model attribution and statistics.
8. **Permissions.** Access is decided before preferences. Counts, names, avatars and expanded rows respect the same access, because a total alone can leak.
9. **Contexts.** The same component on My Work, team, project, goal, milestone, organization, agent and user pages with a different default scope.
10. **Extras.** Importance ranking, reopened work, attribution from the recorded event, releases as a first-class resource, followed work, saved views, progressive disclosure, accessibility.
11. **Phases.** Cosmetics; tabs, avatars, types and grouping; preferences; more sources and reuse.

## Keep, change or drop

| ChatGPT idea | Verdict | Reason |
| --- | --- | --- |
| Work-first titles | Keep | Fixes the main complaint. |
| Remove the tick | Keep, then improve | Put the project mark there. It adds information and imagery. |
| Group by work context | Keep, go further | Group by goal first. It says what was achieved, not only where. |
| Separate milestones and goals | Change | The glossary uses Goal and avoids “milestone”; the UI’s milestone history hangs off goals. One type. |
| Sixteen resource types | Cut down | Issues now, goals and releases next, projects, initiatives and cycles later. Tasks, checklists, assignments and pull requests repeat work already shown. |
| Its default toggles | Fix | Its table turns cycles and initiatives on, its settings mock turns them off. Follow this plan’s types instead. |
| “My teams” tab | Change | Owner wants one tab per team. A combined For you covers the union. |
| Model breakdown rows under each group | Change | Too tall for Home. Stack logos and show the breakdown when expanded. |
| Contributors differ from team members | Keep | Faces mean people who had a part in the work. |
| Three-layer preference system | Already exists | See Repo below. Add keys later. |
| Card settings panel | Defer | Ship good defaults first. |
| Permission-aware counts | Already exists | Counts and rows come from one visibility-filtered query. Keep that for every new type. |
| Reopened work | Already exists | Reopening clears `completedAt`, so it drops out. |
| Attribution from recorded work | Already exists | Launch model wins over observed runtime. The repeated rows were a grouping fault, fixed in PROJ-1149. |
| Importance ranking | Keep, make concrete | Reserve slots for goals and releases. |
| See all at the bottom | Keep | It is navigation, not a filter. |
| Its four phases | Reorder | Fix grouping together with the logo change, or duplicate rows appear. |

## Repo: what already exists

| Area | Where |
| --- | --- |
| Card | `src/features/home/recently-completed-card.tsx` |
| Home data and layout | `src/app/(app)/_components/home-data.tsx`, `src/features/home/home-dashboard.tsx` |
| Scope refetch route | `src/app/api/home/recently-completed/route.ts` |
| Feed query, rollup, actors | `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed*.ts` |
| Contract | `sdk/src/home-dashboard.ts` |
| Earlier decisions | `plans/home-recently-completed-feed/`, `plans/recently-completed-grouping/` |
| Preferences with organization, team, project and user scopes, locks and audit | `sdk/src/preferences/`, `apps/api/src/modules/preferences/` |
| Pinned, favourite and default views per user | `views.personal`, `src/app/api/view-preferences/` |
| View selector with pins (the status filter header) | `src/design-system/data/view-heading.tsx` |
| Readable and member teams | `listMyWorkTeamScope` in `teams.service.ts` |
| Stacked avatars, project marks | `AvatarGroup`, `ProjectMark` |

Facts that shape the plan:

- **Mine** means only issues assigned to you. Work your agents closed on unassigned issues is missing.
- **My projects** reads `ProjectMember` rows only. A project reached through a team is missing.
- Rows group by closer, model, harness and project. Hiding the harness without regrouping would show identical twin rows.
- A group returns every issue in it, with no cap.
- Goals and cycles have `completedAt`. Releases have `releasedAt`. Projects and initiatives have only a status and activity events.
- A goal completed by cascade records no person.
- Preference precedence is user, project, team, organization, default. A locked broader value wins.

## Plan: the design to build

### Row anatomy at 390 px

```
[mark]  16 issues completed in 876 Billing
        Including "Commercial catalog…" + 15 more
        17m ago · (logo) Claude Opus 5.6     (RM) Billing

[mark]  Standalone 876 sign-in site
        CORE-181 · 876 Core
        2h ago                               (RM) Platform…

[goal]  Commercial catalog foundation
        Goal completed · 16 issues · 876 Billing
        42m ago · 2 models             (RM)(JD)+2 Billing
```

These are invented examples. Line order: what, context, then when and model on the left and who on the right. The left side never wraps under the right; the team name truncates first.

### Grouping

Apply in this order to the closes in the window:

1. Group key is the issue’s goal. Without a goal, the project. Without either, the issue itself.
2. A group of one or two stays as individual rows with real titles. This mixes titled rows with rollups.
3. Three or more become one row. A project group reads “16 issues completed in 876 Billing” with a one-line preview of the newest title. A goal group is titled with the goal and reads “16 issues completed”.
4. Closer, model and harness are never part of the key.
5. When the goal itself completes in the window, show the goal row and drop that goal’s issue rows. The same work is not reported twice.

### Tabs and default view

| Person | Tabs | Opens on |
| --- | --- | --- |
| Admin | Everyone, Mine, teams | Everyone |
| Member with teams | For you, Mine, each team | For you |
| Member without a team | For you, Mine | For you |

- **For you** is the owner’s default: mine, my teams’ and my projects’.
- **Mine** is work assigned to me, closed by me, or closed by an agent run I started.
- **Team tab** is issues owned by that team.
- Extra teams and My projects sit in an overflow menu. Members find Everyone there too.
- Pin, reorder and default tab are stored in `views.personal` under the resource `home.completed`. The last tab stays in the URL as today. No new storage.
- Tabs scroll on one line on phones and never wrap to two rows.

### Attribution

| Concept | Source | Shown on Home |
| --- | --- | --- |
| Completed by | Closing event | Person’s face, or model |
| Contributors | Closer, plus whoever started the agent run | Up to three faces, then +N |
| Team | Issue’s team | Name; team icon and colour when there are no faces |
| Model | Execution launch record, then runtime | Logo and name |
| Harness | Execution | No |

- One model: logo and name. Several: “Claude Opus 5.6 +1”.
- Stack logos only when they differ. Two Claude models share a logo, so show it once.
- Faces are people who had a part. A whole team’s faces would suggest everyone did the work.

### What appears

| Type | When | Notes |
| --- | --- | --- |
| Issues and sub-issues | Now | Sub-issues closed with their parent can fold into it later. |
| Goals | Phase 3 | Own row. This is also “milestone”. |
| Releases | Phase 3 | Status `released`. Own row with version. |
| Projects, initiatives, cycles | Follow-up | Projects and initiatives need a reliable completion time first. |
| Deployments, documents, approvals, deliverables | Follow-up, off by default | Useful to some teams only. |
| Pull requests, runs, tasks, assignments | Not planned | They repeat the issue. PR features are also due to be tucked away. |

### Window, counts and footer

- Default window stays 24 hours. If that yields fewer than three rows, widen to seven days and say so. Today a quiet day leaves the card empty.
- The count line reads “119 issues completed in the last 24 hours”. Add “· 1 goal · 1 release” when present. Drop “by agents” from Home; keep it in the API.
- Rows and counts must use the same window and scope.
- Five rows. Goals and releases get up to two reserved places, then everything sorts newest first.
- “View completed activity” moves to the bottom and keeps its current Issues destination for now.

### Who sees what

Permission and default view are different things. The API already limits every row to what the person can read. A member who can read an organization-visible project can find its issues in Issues, so hiding Everyone on this card is tidiness, not security. To truly restrict someone, change project visibility or team access. A later organization preference can lock which tabs are offered.

### Connection to live work

Treat Home as Now and Done. The Agents card is what is happening; this card is what finished. Do not merge them: sessions and completed work have different lifecycles, and the repo forbids bringing back a parallel Live model. Join them lightly: a newly arrived row gets one shimmer pass, and an expanded issue can later link to its run.

### Name

Keep **Recently completed**.

| Name | Why not, for now |
| --- | --- |
| Shipped | Sounds engineering-only; wrong for HR or support work. |
| Highlights or Wins | Promises curation the card does not do. |
| Activity | Invites comments and edits and becomes an audit log. |
| Updates | Good name for a separate, richer surface later. |

## Plan: contract and example code

The code below is **proposed and illustrative**. Adapt names to repo conventions.

### Contract (`sdk/src/home-dashboard.ts`)

```ts
export const completedScopeSchema = z.union([
  z.enum(['for-you', 'everyone', 'mine', 'projects']),
  z.templateLiteral(['team:', z.string().min(1)]),
])

const attributionSchema = z.object({
  people: z.array(homeCloserPersonSchema).max(3),
  peopleCount: count,
  models: z.array(homeCloserCatalogEntitySchema).max(3),
  modelCount: count,
  team: teamRefSchema.nullable(), // id, name, icon, color
  teamCount: count,
})

const rowBase = {
  key: z.string(),
  project: projectRefSchema.nullable(), // include identity for ProjectMark
  completedAt: count,
  attribution: attributionSchema,
}

export const completedRowSchema = z.discriminatedUnion('type', [
  z.object({ ...rowBase, type: z.literal('issue'), issue: closedIssueSchema }),
  z.object({
    ...rowBase,
    type: z.literal('rollup'),
    goal: goalRefSchema.nullable(),
    count,
    issues: z.array(closedIssueSchema).min(3).max(10), // newest first
  }),
  z.object({ ...rowBase, type: z.literal('goal'), goal: goalRefSchema, issueCount: count }),
  z.object({
    ...rowBase,
    type: z.literal('release'),
    releaseId: z.string(),
    name: z.string(),
    version: z.string(),
  }),
])
```

The response also carries `scopes` (value and label for each tab this viewer may pick), `windowSeconds` (86400 or 604800) and `counts` (issues, goals, releases, agents, people). This is a published SDK, so add a changeset and keep accepting `projects`.

### Rollup (`home-dashboard.closed-feed.ts`)

```ts
const COLLAPSE_AT = 3

function groupKey({ goal, project, issue }: Close): string {
  if (goal) return `goal:${goal.id}`
  if (project) return `project:${project.id}`
  return `issue:${issue.id}`
}

/** Goal, else project. Closer, model and harness are attribution, never identity. */
export function rollUpClosedIssues(closes: readonly Close[]): FeedRow[] {
  const groups = new Map<string, Close[]>()
  for (const close of uniqueNewestFirst(closes)) {
    const key = groupKey(close)
    groups.set(key, [...(groups.get(key) ?? []), close])
  }
  return [...groups].flatMap(([key, members]) =>
    members.length < COLLAPSE_AT
      ? members.map(toIssueRow)
      : [toRollupRow(key, members)]
  )
}

const ROWS = 5
const RESERVED = 2

export function selectRows(work: FeedRow[], highlights: FeedRow[]) {
  const lead = highlights.slice(0, RESERVED)
  const body = work.slice(0, ROWS - lead.length)
  const spare = highlights.slice(RESERVED, RESERVED + ROWS - lead.length - body.length)
  return [...lead, ...body, ...spare].sort(compareNewestRow)
}
```

### Mine

Apply after the closing event and execution are joined, not in the first filter:

```sql
WHERE a.assignee_user_id = :viewer
   OR a.person_id = :viewer
   OR a.run_created_by_user_id = :viewer
```

`run_created_by_user_id` comes from the closing execution’s Run. Confirm that it records the human who started the work.

### Card

```tsx
function Models({ models, total }: Pick<Attribution, 'models'> & { total: number }) {
  const first = models[0]
  if (!first) return null
  return (
    <span className="flex min-w-0 items-center gap-1">
      {/* no afterIcon: the harness mark is gone */}
      <ModelName modelKey={first.key} name={first.name} size={14} showEffort={false} />
      {total > 1 ? <span className="shrink-0">+{total - 1}</span> : null}
    </span>
  )
}

function Who({ people, peopleCount, team, teamCount }: Attribution) {
  const label = teamCount > 1 ? `${teamCount} teams` : (team?.name ?? people[0]?.name)
  if (!label) return null
  return (
    <span className="flex min-w-0 items-center justify-end gap-1.5">
      {people.length ? (
        <ContributorStack people={people} total={peopleCount} />
      ) : team ? (
        <TeamMark team={team} />
      ) : null}
      <span className="truncate">{label}</span>
    </span>
  )
}
```

`ContributorStack` wraps `AvatarGroup` and `AvatarGroupCount` and has an accessible name such as “Raheem McDonald and 2 others”. Split the row into its own file; the card file keeps fetching and tabs.

## Plan: delivery

One Run with three phases, in order, because they touch the same files. Each can merge on its own.

### Check first (read-only)

1. Do production issues have a team, and do Teams have members?
2. Of last week’s closes, how many are assigned to the owner, and how many have a goal?
3. Why does CORE-181 show no closer?
4. Does `Run.createdByUserId` name the human behind agent work?
5. Are any releases in status `released`?
6. Can imports, historical reconciliation, auto-close or cleanup sweeps stamp many `completedAt` values at once?

Record the answers in the plan. Where an answer breaks an assumption here, write a Decision.

### Phase 1: work-first rows

- **Scope:** new row contract, goal-or-project grouping, contributors and team per row, project mark, preview line, at most 10 titles per group with a link to the rest, “completed” wording, new count line, footer link. Remove tick and harness mark.
- **Files:** `home-dashboard.closed-feed*.ts`, `home-dashboard.service.ts`, `sdk/src/home-dashboard.ts`, `recently-completed-card.tsx` and a new row component.
- **Performance:** resolve people from the member list in one call, replacing one identity lookup per person. The directory route drops avatars, so read the underlying client.
- **Tests:** same model under two harnesses gives one row; two completions stay separate; three collapse; goal before project; a hidden project never appears in rows, faces or counts.
- **Done when:** 390 px and desktop screenshots in light and dark show no wrapping of the meta line and no twin rows.
- **Out of scope:** tabs, new resource types.

### Phase 2: scopes and tabs

- **Scope:** `for-you` and `team:<id>`, the wider Mine, per-viewer tab list, overflow menu, pins and default through `views.personal`.
- **Files:** `home-dashboard.closed-feed.repository.ts`, the web route, `home-data.tsx`, the card. Reuse `listMyWorkTeamScope` and the view preference route.
- **Rules:** the server validates a team scope against the viewer’s readable teams; never trust the URL. For you includes projects reached through `ProjectTeam`.
- **Tests:** admin, member on two teams, member with none, forged team id, old `?completed=projects` link.
- **Done when:** each of those people gets the tabs in the table above.
- **Depends on:** Phase 1.

### Phase 3: goals, releases and the quiet-day window

- **Scope:** goal and release rows, reserved places, goal rows absorbing their issues, widening to seven days, one shimmer on newly arrived rows (none with reduced motion).
- **Sources:** `Goal.completedAt`; `Release.releasedAt` with status `released`, actor from the release activity event.
- **Rules:** each type applies its own read permission and module check, with its own leak test. Cascaded goals take faces from their issues.
- **Done when:** a completed goal and a published release each show once, and a quiet day still shows recent work labelled with its window.
- **Depends on:** Phase 1.

### Orchestrator instructions

- Re-read main first. Write `plans/recently-completed-refinement/` with every Brief and Decision, and import it before the first worker starts.
- Write new Decisions that supersede the feed plan’s D07 (scope chips) and D04 (window), and the grouping plan’s D01 (row identity). Extend D02 (visibility) and D06 (who closed). Do not edit the old plans.
- Do not give the visual work to Codex cloud. Workers edit and report; only the orchestrator commits.
- Add no new polling. Do not deploy unless the owner asks.

## What you did not mention

- **Hiding the harness creates twin rows** unless grouping changes in the same release.
- **Mine could be nearly empty for you**, because agents do your closing.
- **Bulk closes are not accomplishments.** A reconciliation or import could flood the card. Exclude them or fold them into one quiet row.
- **Team tabs depend on real team data.** With one team per project, tabs would just repeat project names, so pinning matters.
- **Release rows need releases.** Unless publishing a release in Projects becomes a habit, or GitHub releases sync in, Phase 3 shows none.
- **Triple counting.** Issues, their goal and their release describe the same work. The count line lists them separately and never adds them.
- **Empty states.** “Nothing of yours this week” should offer your team’s tab.
- **Community edition.** Without Core teams or avatars, it should fall back to For you, Mine and initials, with no hard-coded product names.
- **Accessibility.** Tabs need 44 px targets, avatar stacks need names, and type cannot depend on colour.

## Where this can go next

A notification centre answers “what needs me” and has unread state. This card answers “what got done”. Keep them apart, but borrow a “new since you last looked” marker.

The GitHub Explore idea fits a separate **Updates** surface: release notes excerpts, goal progress, project status updates and workspace announcements, the last two of which already have models. It can share the row components without turning this card into a news feed.

## Owner decisions

The orchestrator proceeds with the default unless Raheem says otherwise.

| Question | Default | Why |
| --- | --- | --- |
| Add a For you tab? | Yes | It is the only way to show “mine and my teams” at once. Without it, open on Mine. |
| Faces: contributors or whole team? | Contributors | Honest about who did the work. |
| Project mark where the tick was? | Yes | Imagery that says where. |
| Preview line under rollups? | Yes | A count alone does not say what got done. |
| Extra faces as “…” or “+2”? | +2 | It says how many. |
| Drop “by agents”? | Yes | It drives the agent-report feel. |
| Widen to seven days when quiet? | Yes | Avoids an empty card. |
| Everyone for members? | Overflow only | Matches the default you described. |
| Rename? | No | The name is still accurate. |

## Footnote: issues to file for later

Personal and organization preferences are later work. Register new keys in the existing catalogue.

| Issue title | Done when |
| --- | --- |
| Add Recently completed settings to the preference catalogue | Period, types, row count and model display resolve per user with organization defaults. |
| Add a My preferences page | A person can find and change personal settings in one place. |
| Let organizations set and lock Home defaults | An admin can recommend or lock the tabs and defaults. |
| Add project, initiative and cycle completions | Each has a reliable completion time, permissions and a row. |
| Add a completed activity page | The footer link shows every type with date and scope filters. |
| Reuse the completion feed on team, project and goal pages | Each page passes its own scope to one component. |
| Record releases from GitHub | A GitHub release appears in Projects without manual entry. |
| Include followed projects and goals | Following something adds its completions to For you. |
| Show what is new since the last visit | New rows are marked across devices. |
| Send a completed work digest | A person can opt in to a daily or weekly summary. |
| Add reactions to completed work | A teammate can acknowledge a row. |

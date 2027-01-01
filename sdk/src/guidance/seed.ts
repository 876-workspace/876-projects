import {
  AGENT_DEFAULTS_SLUG,
  AGENT_INSTRUCTIONS,
  MCP_CHARTER,
  ORCHESTRATOR_DEFAULTS_SLUG,
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_DEFAULTS_SLUG,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'
import {
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance.js'
import { DOCUMENT_TEMPLATES, renderTemplateBody } from './contracts.js'

export const deliveryLifecycleContract =
  'Record verification and results before ending a session. Finish with projects_session end, including outcome, summary and changedPaths.'
const guides = [
  {
    slug: 'projects-core',
    name: 'Agent sessions',
    summary: 'Track implementation with agent sessions and native todos.',
    body: MCP_CHARTER,
  },
  {
    slug: 'projects/workflows',
    name: 'Solo and delegated delivery',
    summary:
      'Solo, orchestrated and mixed delivery: what to organize in 876, how delegated work reports back, and who owns what.',
    changeSummary: 'Keep sessions without an Issue on the standing record',
    body: `Projects supports solo, orchestrated and mixed work across Claude Code, Codex, opencode, Cursor, Gemini, Antigravity, T3 Code and other harnesses or CLIs.

## Solo

Track code changes and release work in a session on a tracked project. Pass the Issue you work on when there is one. A session started with no Issue and no Goal stays on the Project's standing "Agent sessions without an Issue" record, so investigation and operational work add nothing to the backlog. When the work meets Issue eligibility (the guidance projects/work-management), find or create its Issue, then run projects_session start with that Issue to move the session onto it. Organize as you go: acceptance criteria on the Issue, a Goal when several Issues serve one result, a Plan for non-trivial work, Decisions for choices that matter. Send plan progress with projects_session update, verify the work, complete the Issue, when there is one, with projects_write resource issue action update, and finish with projects_session end. A separate report is optional unless requested. When you write a Plan and "plans in repo" allows it, write plans/<slug>/plan.md, its decisions and one report in the repository, then upload them with the plan.import workflow; see the guidance projects/planning-folder (projects_read resource guidance).

## Orchestrated

Organize the delivery first: Issues with acceptance criteria, a Goal that groups them, a Plan, Decisions, and a Run whose Steps are the phases. Give each worker a Brief. Delegate with the delegate.start workflow, or launch any agent yourself with the Brief id in its prompt; the guidance \`projects/delegation\` (projects_read resource guidance) explains both ways, how notices report child outcomes, how to wait without polling, and how to retry on the same Brief. Operating rules: the guidance \`projects/orchestrator-defaults\` (projects_read resource guidance). You own commits, branches, pushes and merges, and you review every diff before accepting it.

## Reports

Every delegated unit ends with a written Execution Report: work performed, results, verification evidence (each check as command, result, and observed, not-run or could-not-run-here), changed paths, docs impact, limitations and handoff needs, including failures. Workers submit it with the \`execution.report\` workflow (status \`final\`, or \`partial\` naming the blocker, plus \`result\`) before \`projects_session end\`; use a stable \`sourceRef\` when retrying a submission. A \`projects_session end\` summary alone is not the written report.

When a worker ends without a report, 876 files a recovery report for it: written by 876, labelled synthetic, listing the exit cause, changed paths and scope. It preserves the evidence; it never proves that a check passed.

## Workers and access

Workers with Projects access update, report and end their own Execution. A worker denied an Issue creates an access_request (\`projects_write resource access_request\`) with issue, capability and reason, and continues independent work while waiting. A worker without Projects access returns the complete written report in its reply; the orchestrator saves it against that child with the \`execution.report\` workflow and ends the child. Never share privileged credentials with another harness. Deeper delegation follows the same rules; each child's parent is the Execution that launched it, and its Run is its Brief's Run.

## Inspecting work

\`projects_read resource delegation\` shows your children with process status, work result and review state. \`projects_read resource session with root=<session id>, state="all"\` shows the whole tree. Read reports with \`projects_read resource execution_report with executionId\` and \`projects_read resource execution_report with report\`. Aggregate results on the main session: a requested release or orchestration report belongs there via the \`execution.report\` workflow, never in \`projects_write resource issue action create\`, \`issue_comment\` or Docs. Complete the assigned Issue only when its work is complete.

## Docs

Docs are part of implementation. Before changing code, run the \`docs.check\` workflow with your paths; in the same Run, draft every contract you add or change (endpoint, SDK method, public type, error code, event, configuration) with the \`docs.write\` workflow, following the template \`docs.check\` returns. \`docs.write\` provisions a missing publication. When \`docs.write\` fails, save the units under \`.876/docs-drafts/<runId>/\` and name that path in the report; \`eight76 run finalize\` retries them. Under a required or strict documentation policy, Issue completion waits until each required change has a draft, unless someone who maintains Docs records an exception; merged code stays merged. Keep documentation in 876 unless the project allows repository docs or the user asks for them; the three repository files owned in Git and synced one-way via \`eight76 knowledge sync\` are \`.agents/adr/\`, \`GLOSSARY.md\`, and \`GLOSSARY-MAP.md\`. Workers state their docs impact in the report; the orchestrator owns pages that span workers. Guide: the guidance \`projects/progressive-docs\` (projects_read resource guidance).

## Preferences

Project preferences from \`projects_context\` (kind preference; project scope overrides organization scope) override these defaults, for example phase naming. Mixed workflows follow these rules per unit; solo work needs no additional report.`,
  },
  {
    slug: 'projects/delegation',
    name: 'Delegating work',
    summary:
      'Two ways to delegate, how children identify themselves, how to watch them through notices, how to retry on the same Brief, and how to review the result.',
    changeSummary: 'Add the delegation guide',
    body: `# Delegating work

876 records every agent you hand work to, however you start it. You choose how to launch; 876 makes sure the work is tracked, watched, and never lost.

## Two ways to delegate

|                                             | the delegate.start workflow (876 launches)                                          | Native launch (you launch)                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Use when                                    | You want 876 to pick the model, start the worker and look after it | You prefer your harness's own subagents, another CLI, or T3 Code                                                       |
| How                                         | the \`delegate.start\` workflow with \`{ brief, type, target? }\` or \`{ task }\`       | Any command or tool: \`codex exec\`, \`claude -p\`, \`agy\`, \`opencode run\`, a Claude Code subagent, T3 Code \`delegate_task\` |
| Brief                                       | Reused, or created from \`task\`                                     | Create it first with \`projects_write resource brief action create\`; put \`876 brief: <id>\` in the prompt                                              |
| Identity                                    | Set by 876                                                         | Automatic from Claude Code; elsewhere set \`PROJECTS_BRIEF_ID\` and \`PROJECTS_PARENT_SESSION\`                            |
| Process watched                             | Yes, and stopped by the \`delegate.cancel\` workflow or \`maxRuntimeMs\`          | Yes when the 876 daemon runs; you stop it where it runs                                                                |
| Recovery report when the worker leaves none | Yes                                                                | Yes                                                                                                                    |

Both ways produce the same records: a Brief, a child Execution linked to you, its process status, its reports and notices to you.

## Organize first (encouraged, never required)

Delegated work is easiest to review when it sits in 876: Issues with acceptance criteria, a Goal that groups them, a Plan that says what changes and how it is proven, Decisions for binding choices, and a Run whose Steps are the phases. A good Brief states the objective, the Issues, code to reuse, binding Decisions, contracts, \`scopePaths\`, \`forbiddenPaths\`, steps, verification, and the docs the worker must publish. Workers receive only the Brief id; everything they need must be in the Brief or reachable from it.

## Delegating with the delegate.start workflow

\`\`\`
delegate.start({
  brief: "<Brief id>",          // or task: "<full description>" and 876 writes the Brief
  type: "implementer",          // researcher, reviewer, verifier, planner, documenter (writer), or a custom type
  target: { profile: "<name>" },// optional; or { harness, model, effort }
  cwd: "<working directory>",   // defaults to yours
  continuationNote: "<for a retry: done, left, avoid>",
  mode: "async"                 // or "wait" (timeoutMs, max 30 minutes; a timeout never cancels)
})
\`\`\`

Before any model runs, 876 checks that the harness is installed and logged in, the model id exists, the working directory exists and has its dependencies installed, and the 876 MCP server starts there. A failure comes back as an error naming what to fix; nothing was launched and no usage was spent.

Without a \`target\`, 876 takes the first healthy route in the organization's routing order for the role. A route (harness, account, model) that hit a quota or login failure is suspended until its reset time and skipped. With an explicit \`target\` on a suspended route you get \`projects/route-suspended\` with the reset time and the next healthy profile; 876 does not switch silently. If a worker without an explicit target fails on its route, 876 retries once on the next healthy route, on the same Brief.

The result has the same shape as T3 Code's \`delegate_task\`: \`taskId\` (the child Execution id), \`status\`, \`workState\`, \`summary\`, \`latestTerminal*\`, \`hasPendingQuestion\` and, in wait mode, \`waitTimedOut\`.

If the 876 daemon cannot be reached, nothing is launched; the result contains a ready-to-run command that carries the Brief, so you can start the worker yourself.

## Launching natively

1. Create or pick the Brief.
2. Put \`876 brief: <Brief id>\` in the prompt and tell the worker to call \`projects_context\` first and to finish with the \`execution.report\` workflow and \`projects_session end\`.
3. From Claude Code, nothing else is needed: every Bash command already carries your identity in \`PROJECTS_PARENT_SESSION\`. From other harnesses or scripts, set \`PROJECTS_BRIEF_ID=<Brief id>\` and \`PROJECTS_PARENT_SESSION=<your Execution id>\` in the worker's environment.
4. In T3 Code, use T3's own \`delegate_task\`; T3 owns the process, and the worker joins the Brief through \`projects_context\`.

A worker joins in this order: a launcher's identity, the inherited parent context, its process ancestry on the same machine, or the Brief it names in \`projects_context\`. One of these is enough.

## Watching children

Notices arrive without asking, in your next tool result and, in Claude Code, at the start and end of your turns:

| Notice                     | Meaning                                                        | What to do                                                     |
| -------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- |
| connected                  | The worker is running with 876                                 | Nothing                                                        |
| not connected              | The worker has not reached 876 after the startup window        | Check \`projects_read resource delegation\`; it may be working without 876 tools |
| finished / exited          | The process ended, with outcome and report                     | Review the report and the diff                                 |
| lost                       | No process heartbeat for 10 minutes                            | Inspect the tree; re-delegate the same Brief                   |
| report                     | The worker filed a report                                      | Review it                                                      |
| question                   | The worker requests access                                     | Grant with \`projects_write resource access_request action grant\` or decline                           |
| scope                      | The worker changed files outside its scope                     | Review those files before accepting; nothing was reverted      |
| route suspended / restored | A model route hit a quota or login failure, or is usable again | Do not use it before the reset; delegate without a target      |

Trust notices and \`projects_read resource delegation\` over your memory of what you launched. Before you say a worker is running, finished or failed, check. To wait, call the \`delegate.wait\` workflow (one child or any child) or run \`eight76 wait --any\` in the background so your harness wakes you when it exits. Never poll process lists, scrape \`ps\`/\`pgrep\`, or read worker logs.

## Three statuses

| Status      | Values                                                                | Written by                                                             |
| ----------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Process     | starting, connected, running, exited, startup_failed, lost, cancelled | Whoever owns the process (876 daemon, T3 Code, the worker's own hooks) |
| Work result | none, partial, final                                                  | The worker's report, or a recovery report                              |
| Review      | not reviewed, accepted, rejected                                      | You or the user                                                        |

A process that exited cleanly is not finished work, and a final report is not accepted work until you review it.

## Recovery reports

When a worker ends without a report, 876 writes one titled "Recovery report (synthetic)". It lists the exit cause, the changed paths compared with the tree before the worker started (earlier changes excluded), the scope check, the last activity and a suggested next action. It never claims a check passed. Use it to decide: accept the diff after your own verification, finish the work yourself, or re-delegate.

## Retrying

Retry on the same Brief: the \`delegate.start\` workflow with \`{ brief, continuationNote }\`, where the note says what is done, what is left and what to avoid. The new worker sees earlier attempts and their reports in \`projects_context\` and continues from the existing changes. Edit the Brief to create a new revision when the assignment changes; running workers keep their original revision and receive a change notice. Do not retry a route before its reset time, and do not repeat an identical launch after a non-transient failure; fix the cause first.

## Reviewing and accepting

Read the report, read the diff, and run the verification yourself. Out-of-scope changes need an explicit decision: keep, move into another Brief, or revert them yourself. Workers never commit; you own commits, branches, pushes and merges. Record Verification with each check as command, result, and observed, not-run or could-not-run-here. Never report a delegation done while a child is unfinished.

## Parallel work

Workers that share a working tree see each other's changes, so give them disjoint \`scopePaths\` or separate trees. 876 waits for free memory before starting a worker on a small machine and warns when several workers share a tree.

## Stopping a worker

the \`delegate.cancel\` workflow stops a worker that 876 launched. A worker you launched yourself, or one T3 Code runs, must be stopped where it runs; then check \`projects_read resource delegation\`.`,
  },
  {
    slug: 'projects/planning-exhibits',
    name: 'Visual Plan representation',
    summary: 'Choose representations that support the claims in a plan.',
    body: `Your planning rules decide what the plan contains and how it is organized. This guide only decides how information can be shown. Never drop, rename or reorder a required section to fit an exhibit, and never add content your rules forbid.

Harness plan mode is separate from a Projects Plan. Create a Projects Plan only when asked or when your rules say to. An interactive, visual or HTML plan means a Visual Plan unless a file is explicitly requested. Plain Markdown means no exhibits.

Choose the simplest representation that proves each claim:

| Claim | Representation |
| --- | --- |
| Prose is sufficient | Prose |
| Exact values across items | table or comparison |
| Magnitude or ranking | chart.bar |
| Change across ordered points | chart.line |
| Related headline values | metric.row |
| States and transitions | diagram.states |
| Proposed code changes | code.diff |
| Share of a whole | chart.pie |
| Steps, routing or dependencies | diagram.flow |
| Implementation surface | code.file-tree |
| Work items or issue status | work.issues |
| Work item dependencies or blocker relationships | work.dependencies |
| Pull request status, review and checks | pr.status |
| Delivery run progress, tasks and execution | run.progress |
| How authored choices change an outcome | model.scenarios |
| How a mechanism unfolds in stages | explainer.steps |
| How options compare across criteria | decision.tradeoffs |
| How actors exchange messages over time | diagram.sequence |
| How data models relate | data.schema |
| A choice | decision |
| Milestones | timeline |
| Components and relationships | architecture |
| Ordered implementation work | implementation-sequence |
| Risks or assumptions | risk or assumption |
| Acceptance or test evidence | acceptance-criteria or verification |
| What changed | change-summary or before-after |
| API example or exact code | api-sample or code |

Do not use a chart with fewer than three values or an exhibit that repeats adjacent prose. Mark invented numbers illustrative, distinguish current from proposed state, and omit empty sections instead of padding them. Exhibits are data rendered by 876.

Escalate to a sandboxed artifact only when no exhibit can show the mechanism and interaction changes understanding, with a user request or clear need. Put truth first: derive all numbers from one shared model. Stop motion offscreen and under reduced motion, support keyboard use, and provide meaningful fallback text. Capture and read desktop and 390px screenshots before finishing. Source is limited to 1 MiB; use projects_write resource plan_artifact action create, projects_write resource plan_artifact action upload and the plan_artifact.publish workflow.

Optional: use [Anatomy](https://skills.wheresryan.sh/anatomy) with its own kit only when an invented physical object helps explain the mechanism. It takes real time.

Optional recipes: an implementation plan may use milestones, flow and risks; an option comparison may show tradeoffs; a status refresh may report only newly gathered changes. These recipes never override planning rules.

If needed, become orchestrator with projects_session update. Read projects_read resource planning_capability, call projects_read resource plan_exhibit only for chosen IDs, inspect the repository, write with dryRun: true, fix all issues, then write and give the user the page URL.

Source is Markdown with JSON in typed fences, for example:

\`\`\`exhibit chart.pie
{ "segments": [{ "label": "A", "value": 1 }, { "label": "B", "value": 2 }, { "label": "C", "value": 3 }] }
\`\`\`
`,
  },
  {
    slug: 'projects/progressive-docs',
    name: 'Progressive Docs',
    changeSummary:
      'Add titles and menu labels, writing for readers, and where a page lives',
    summary:
      'How to document what you change: the docs.check workflow requirements, page kinds, tiers, who writes what, and the docs.init workflow.',
    body: `# Progressive Docs

Docs let a person understand the software without reading its code: what each application does, how its features work, which rules it applies, and what it depends on. You write them progressively: document the part you changed, when you change it. Never scan a whole repository to document it.

## The loop

1. Change code.
2. Call the \`docs.check\` workflow with every path you changed. It returns, per path, the entity that owns it, the pages that cover it, and the requirements the change creates, each with a compact template.
3. For each requirement, read only the code it names, then publish the page with the \`docs.write\` workflow (up to eight pages per call). Or, for a behaviour or informational requirement, record a specific no-impact reason with the \`docs.check\` workflow.
4. Call the \`docs.check\` workflow again. Finish when it reports no open contract or behaviour requirements.

A path with no page counts as impact. "Nothing was documented before" is never a no-impact reason.

## How much to write

The setting "docs depth" from projects_context says how much is required. the \`docs.check\` workflow already applies it: it lists only the pages your organization's depth requires, and for each page the fields that depth requires.

- **basic**: feature pages and overviews, in plain words.
- **standard**: basic, plus rules, workflows your change touches and every interface.
- **extensive**: standard, plus screens, permissions, quickstarts, runbooks, examples and diagrams, with every field filled.

Writing more than the depth requires is always allowed. A page that leaves out a required field does not close its requirement; the \`docs.write\` workflow tells you which fields are missing.

## Requirement tiers

| Tier | Created by | To resolve |
|---|---|---|
| contract | SDK exports, HTTP routes, data models, events, CLI commands, shared UI components, a new application or package | Publish the page. No-impact is not accepted. Blocks completion. |
| behaviour | Business rules, jobs, integrations, configuration, error codes, a delivered Feature Issue | Publish or update the page, or give a specific no-impact reason. |
| informational | Other source | Optional. Add to the owning page when responsibilities change. |

A no-impact reason says what changed and why the affected page stays accurate, for example "Renamed a local variable in createInvoice; the invoice-creation workflow and its rules are unchanged." Reasons like "minor", "refactor" or "n/a" are rejected.

## How to break software down

Pages hang on the Software map, which is also the Docs navigation. Ask five questions; each gives one layer.

- **What can someone do?** Application (the product), Product Area (a part an organization switches on or sees as a section, such as Invoicing), Software Feature (something a user or system can do, such as "Create an invoice"), UI Surface.
- **What owns rules, data and code?** Subsystem (owns rules or data behind a stable interface, such as Payments or a ranking algorithm), Code Module, Component.
- **What runs?** Service (deployed and fails on its own), Worker or Job.
- **What is promised to others?** API Resource (endpoint, sdk-resource and sdk-method pages), Data Model, External Integration, Package, events and CLI commands.
- **What happens, and by which rules?** Workflow (the steps, in order, with failure paths) and Business Rule (a policy or calculation, such as how late fees are calculated).

An algorithm is a Subsystem with one Workflow page for its steps and one Business Rule page for each formula. The features that show its results are separate.

Mark each Business Rule \`specified\` when a person stated it, \`observed\` when you only read it from code, \`undefined\` when the code makes a choice nobody decided. A \`specified\` rule names the Decision that stated it. List each undecided choice under open questions.

Module means a code boundary. A product module that the application declares in a catalog is a Product Area; pass the catalog to the \`docs.init\` workflow and do not invent other areas.

Document capabilities and contracts, not files. One page per source file is wrong. A function gets its own page only when it is public API. A Project, Goal, Issue or Plan is work and never gets a page on the Software map.

## What counts as a feature

A Software Feature is something a person would name and can start. It passes three tests:

1. **Name.** People who use the product have a word for it: Copy, Crop, Create an invoice.
2. **Entry point.** There is at least one way to start it: a screen, a menu item, a shortcut, an endpoint, a command.
3. **Result.** Something observable is different afterwards.

Then place what you found:

- A choice inside it (a crop ratio, "delete cropped pixels") is an **option** on the feature page.
- A named variation (Copy formatting, Copy as picture) is a **variant** on the feature page. It becomes its own feature only when it has its own entry point and its own rules.
- The machinery behind it (the clipboard, the canvas engine, the ranking algorithm) is a **Subsystem**. Several features rely on one subsystem; the feature page links to it and does not explain it.
- The sequence it runs is a **Workflow** page when the steps cross more than one part.
- A policy it applies (what is copied when nothing is selected, the smallest allowed crop) is a **Business Rule** page.
- The screen it lives on is a **UI Surface** page.

One page per feature. Never one page per function, per file or per button.

## Titles and menu labels

Write titles the way Stripe does. A reader scans the menu to find a task or a thing, never a file.

- Guides start with a verb, in sentence case: "Send invoice reminders", "Connect your Google account", "Add your logo to invoices".
- A page that explains how something behaves is "How <things> work" or a plain noun: "How invoice reminders work", "Execution rules".
- An API or SDK object is "The <Name> object": "The Invoice object".
- An API operation is "<Verb> a/an <noun>": "Create an invoice", "Retrieve an invoice", "List all invoices", "Send an invoice", "Void an invoice".
- An SDK method is "<Verb> <what>": "Create a client", "Update the customer's email address". Put the code name on the page, not in the title.
- Never put these in a title: an HTTP method (GET, POST), a path (/v1/…), a file or folder name, a code identifier, a word in capitals, or the words endpoint, route, router, controller, handler, service, evaluator, BFF, module or helper.
- Keep titles under 65 characters. If the title is longer than four words, also set sidebarLabel: 1 to 4 words, at most 35 characters ("API quickstart" for "Create and send your first invoice").
- One page per operation. If a page would cover several operations, write one page for each.

Examples:
  Wrong: "GET /api/delivery/fleet"              Right: "Retrieve fleet status"
  Wrong: "Execution rule evaluator"             Right: "How execution rules work"
  Wrong: "Sign-in methods and OIDC endpoints"   Right: "List sign-in methods", "Start an OIDC sign-in"
  Wrong: "Invoice reminder service"             Right: "Send invoice reminders" (guide), "How invoice reminders work" (rule)

## Writing for readers

The reader may not read code. Write so they understand what the software does without opening it.

- Start every page with one sentence that says what it does or what the reader will do. Put it in summary. Do not repeat it in the body.
- Explain a term the first time you use it, in plain words.
- Say what happens, then why, then how. How it is built goes last, in the How it's built fields.
- Use present tense and "you". Describe the software as it is now, never what changed or which task changed it.
- Use real-looking values in examples: an invoice for JMD 25,000 due 1 March, not "amount: number".
- File paths, function names, schema code and permission keys go only in How it's built fields (sources, enforcedAt, thrownBy, formula, permission keys). Never put them in title, summary, purpose, rule or steps.
- Say which countries a rule applies to when it does not apply everywhere (regions).
- Never write a secret, token, password, real customer value or identifier. Use <YOUR_API_KEY> and example.com.
- If the code does something nobody decided, describe what it does and add an open question. Do not invent a reason.

## Where a page lives

A page lives in the Project whose repository holds its code.
- An app, service or library that deploys or publishes on its own has its own Project. An SDK lives in the Project of the service it calls.
- A feature, screen, email, reminder or rule is a page in its owner's Project, never a new Project.
- Sending email and SMS belongs to 876 Communications; generating PDFs to 876 Documents; files and logos to 876 Storage. 876 Invoice's pages link to those pages instead of explaining them again.
- Work that spans several Projects is one Goal with an Issue in each Project.
- Never create a Project. If you find a new app or service that ships on its own, say so in your report.

An API reference lists only what callers outside the app can call. Routes that only the app's own pages call are documented under For maintainers, with audience: internal.

## What it does, the rules it follows, how it is built

Keep three kinds of statement apart. Each has one home.

- **What it does** is functionality: what someone can do and what happens when they do. It goes on the feature page (and the screen's page). Test: a user can see it without knowing a rule exists.
- **The rules it follows** is business logic: what decides the outcome, that a person could have decided differently. Each rule gets its own Business Rule page. Test: change the rule and the feature still exists, but its outcome differs. Product rules count: "what happens when part of the selection is already bold" is a rule just as "how a late fee is calculated" is.
- **How it is built** is mechanism: the subsystem, the workflow, the data and the interfaces. Test: replace it and neither the feature nor the rule changes.

A feature page states what it does, names each rule in one sentence with a link, and names the mechanism with a link. It never contains a rule's formula or a mechanism's steps. Features that share a mechanism each get their own short page and link to the same subsystem; the mechanism is written once.

## Interfaces by kind of software

Features, rules, workflows, subsystems and data models are documented the same way in every technology. Only the interface pages differ.

| Kind of software | Interface pages |
|---|---|
| Web or mobile application | ui-surface for each screen; endpoint for its own routes |
| Service or API | endpoint, event |
| SDK with resources and methods | sdk-resource, sdk-method |
| Library of plain functions, such as C headers | symbol, one per public function or type |
| UI kit | component |
| Command-line tool | cli-command |
| Firmware, embedded or game engine | symbol for the public interface; integration for each hardware or engine boundary; config |
| Data pipeline | job, data-model |

A register map or a memory layout is a Data Model. A hardware peripheral is an External Integration. An interrupt handler is a Worker or Job.

## Writing a page

- Start every feature, workflow, business rule and overview with its purpose in plain words: two to five sentences that a person who does not read code can follow. No file names, function names or jargon. The technical detail comes after.
- Fill every field your depth requires. Structured fields are what the reader turns into tables, badges and diagrams, so they matter more than prose.
- Write what the code does today. Mark anything you could not confirm with \`confidence: "inferred"\` and say what is unknown. Never fill a field with a guess that reads like a fact.
- When the code makes a choice nobody decided, say so: mark the rule \`undefined\` and list the question. Those questions go to a person as proposed Decisions.
- Anchor every page to the source paths (and symbols) it describes.
- Keep sections short. Use tables for lists of fields, parameters or cases.
- Never include secrets, environment values, tokens or customer data.

## Exhibits (optional)

Pages may include typed exhibits in fenced blocks, the same catalog Plans use. Each template lists the ones that suit it, such as \`diagram.sequence\` for workflows and \`data.schema\` for SDK objects. Exhibits are optional. A page with correct fields is complete without them, and an invalid exhibit is dropped with a warning instead of rejecting the page. Do not draw diagrams the reader can generate from the Software map, such as dependency graphs.

## Where the reasons come from

A reader should be able to ask why the software is the way it is. Three records answer that, and you link them instead of retelling them.

- **Decisions.** Link each Decision to the entity it governs with \`projects_write resource decision_reference action update\` (relation \`governs\`). The page then shows it. When a Decision is superseded, its pages are marked stale. Lasting architectural choices live in Git under \`.agents/adr/NNNN-slug.md\` (short format: a title and one short paragraph of one to three sentences; optional \`Considered options\` and \`Consequences\`), while domain vocabulary lives in \`GLOSSARY.md\` and \`GLOSSARY-MAP.md\`. Those three paths are the only repository exceptions to keeping documentation in 876 Projects, and sync one-way through \`eight76 knowledge sync\`.
- **Reports.** Your Execution Report has a section "How it works now". Write it for someone who will not read the code. the \`docs.draft\` workflow gives it back to whoever writes the feature, workflow and subsystem pages.
- **Research.** A Decision cites the research file it relies on. Do not copy research into a page; the page shows it as background through the Decision.

## Who writes what

- **Solo agent**: everything its change requires.
- **Worker**: the pages for what it changed. List the published unit keys and no-impact reasons in the Execution Report.
- **Orchestrator**: pages that span workers (features, workflows, subsystems, overviews), Decisions that change documented behaviour and their links to the entities they govern, a concept page for each term the delivery defines, and a how-to page for each manual check that will be repeated. It checks the phase's paths with the \`docs.check\` workflow before ending the phase.
- Every the \`docs.write\` workflow publishes a draft. Merge reconciliation verifies drafts against the merged code.

## Starting on a repository: the first map

When the \`docs.check\` workflow reports no profile or an empty map, the orchestrator or solo agent makes the first map once. It is the same five steps for every repository:

1. **Detect.** The profile lists the applications, services and packages from manifests.
2. **Map.** Run the \`docs.init\` workflow. Pass the product modules the application declares in a catalog as \`modules\`. It creates the entities and stub pages.
3. **Generate.** Run the \`docs.collect_reference\` workflow for every generator the repository can feed: openapi, schema, typedoc, error-catalog, statistics. Reference pages fill in without anyone writing them.
4. **Outline.** Write the overview page of each application, service and package from its manifest, its README, its route list and its navigation. Read no other source. This is the only prose of the first map.
5. **Report.** Call \`projects_read resource docs_gap\` for the Project and put its totals in your report: what is mapped, what is outlined, what is still a stub.

Do not document features, workflows or rules during the first map. They are written when their code changes, or in a documentation Run.

## Documentation Runs

A person can ask for an area to be documented without changing its code. That is a documentation Run: one Software Entity and what is under it, to the organization's depth.

1. Call \`projects_read resource docs_gap\` with the entity. It lists the pages that are missing, stubs, stale or incomplete, each with its template and the source paths it is bound to.
2. Read only those paths. Publish the pages with the \`docs.write\` workflow, at most eight per call.
3. Call \`projects_read resource docs_gap\` again. Finish when it lists nothing for that entity, or when what is left needs a person: list each such question.

A documentation Run changes no code. Split it by entity: one Brief per product area or subsystem.

## Generated reference

Do not hand-write what a parser can extract. Endpoint pages come from OpenAPI, data models from schemas, error codes from registries (the \`docs.collect_reference\` workflow). Spend your effort on what code cannot say: purpose, behaviour, rules, failure paths and examples.`,
  },
  {
    slug: 'projects/planning-folder',
    name: 'Planning folder',
    summary:
      'What to write in plans/<slug>/, when each file is needed, and when to upload it to 876.',
    changeSummary: 'Explain the phases and status words of a Decision file',
    body: `# Planning folder

This layout is the plan convention in every repository, unless the user says otherwise. Each run writes a new folder on its feature branch and uploads it to 876 as it goes. The folder is where you work; 876 is where the records live afterwards. Never extend an earlier run's plan: write a new one and link the earlier Plan. Repository docs/ folders and old plan folders are not a convention to copy.

    plans/<slug>/                 slug: the outcome in kebab-case, for example sign-in-sessions-and-location
    ├── plan.md                   timeless design: summary, verified evidence, architecture, contracts, decisions index, phases table, risks, verification
    ├── decisions/                Dnn-slug.md, one decision per file
    ├── reports/                  <brief file stem>-report.md; the reviewer appends the review
    ├── briefs/                   delegated work only
    │   ├── 00-shared-rules.md    rules every worker reads first (workspace, git rules, host limits, test and report rules)
    │   ├── NN-slug.md            one detailed code-level Brief per phase, or an index when split
    │   ├── NN-slug.notes.md      dated revision/continuation/blocker notes for NN-slug.md; read NN-slug.md first
    │   └── NNa-slug.md           child brief of phase NN, with code skeletons and proving commands
    ├── runbook.md                delegated work only: owner approvals, branch/worktree paths, workers, models, order, host limits, retries, status
    ├── guidance/                 when needed
    ├── research/                 when needed
    ├── verification/             when needed
    ├── references/               when needed
    └── tools/                    when needed; never uploaded

## What to write

Always, for work that has a Plan: plan.md, decisions/ and reports/. A solo agent writes one report, named after the plan. Keep \`plan.md\` timeless engineering truth: put owner chat quotes, branches, worktrees, machine limits, model fallbacks and retries in \`runbook.md\`, never in \`plan.md\`.

When you delegate: add briefs/ and runbook.md; the runbook's status table is the checklist. Every implementation Brief carries full code-level guidance (current code with \`path:line\`, target design, behaviour tables, patterns to copy, steps, named tests, constraints, verification). Size Briefs to the model: Claude and Codex get one full Brief per phase; Gemini, Hydrogen and free models get a phase index with small child briefs, each step carrying a code skeleton, file/function name and proving command. Write the implementation detail once, in the child briefs. Put shared-tree git warnings once in \`00-shared-rules.md\` instead of repeating them in every Brief.

Add another folder only when its condition is true:

| Folder | Write it when | It contains |
|---|---|---|
| guidance/ | the work adds or changes text that an agent or a user reads word for word: tool descriptions, error messages, prompts, interface copy, rule text | that text, exactly as it must be installed |
| research/ | a Decision relies on something that is not in the repository: how another product behaves, external documentation, a measurement, a spike, a production query | one file per question, with sources and what remains uncertain |
| verification/ | a check cannot be run by a command: a manual test, a device test, a release gate | the steps, the expected result, and a place to record the outcome |
| references/ | the work is easier to judge with a picture: a screenshot, a mock-up, a diagram, third-party material | the files, each named for what it shows |
| tools/ | you need a script to run the delivery | scripts only |

Do not create an empty folder. Do not put the same content in two files.

## Decision files

A Decision file can name the phases it applies to, and states its status. For example, \`decisions/D02-upload-limit.md\`:

    ---
    phases: [2, 5]
    ---
    # Upload limit

    Status: agreed

    ## Decision

    An upload is at most 25 MB.

\`phases\` takes one phase number, a list, or \`all\`. Without it, the Decision belongs to each phase whose Brief names it by its file or its number (\`D02\`), and to the whole plan when no Brief does. A list in the file is the only list that counts.

The first word of the status decides:

| Word | Meaning |
|---|---|
| proposed, agreed | agreed, and waiting for approval |
| open | an open question; only its phases wait |
| accepted, rejected, superseded | as written; an import cannot accept or reject for an agent |

Text after the word that contains \`open\`, such as \`accepted as the default, open to the owner\`, also makes it an open question. Any other word is reported, and the Decision is imported as proposed.

## What workers read

A worker reads the shared rules and its own Brief first, then any companion \`NN-slug.notes.md\` notes for that Brief. A Brief quotes the Decision sentences and the guidance text it needs. Never tell a worker to read research/, references/ or another Brief; if a worker needs a fact from them, write the fact into its Brief.

## Uploading

Use plain words in the Issue description to explain the work. Put Brief paths, phase numbers, model choices and unit names in the Run and Brief.

Upload with the plan.import workflow (or eight76 plans import with \`--issue\` and \`--goal\` for the existing Issue and the Goal) at three moments: when the plan and decisions are written, each time a phase is accepted, and when the delivery is complete. Importing again updates what changed and never duplicates. Every file except tools/ is stored in 876: plan, decisions, briefs and reports as records, and runbook, guidance, research, verification and references as documents of the Plan.

When the delivery is merged, run eight76 run finalize: it completes the Run, imports the folder a final time and cleans up. After a delivery, run the plan.reconcile workflow (dryRun) or eight76 plans reconcile and see nothing left before removing the plan folder. Delete the folder in the same pull request once the final import and reconcile dryRun report no remaining changes or problems.

## After the delivery

Documentation is part of implementation, not a last phase. Each worker drafts the docs for the contracts it adds or changes in the same Run, with the docs.check and docs.write workflows; drafts publish after merge. A dedicated docs worker is only for a backfill of pages that existed before the delivery. Docs never go into the repository, except for the three Git-owned knowledge paths synced one-way via \`eight76 knowledge sync\`: \`.agents/adr/\` (short Decisions that pass the three tests: hard to reverse, surprising without context, real trade-off), \`GLOSSARY.md\`, and \`GLOSSARY-MAP.md\`.

Promote lasting choices from \`plans/<slug>/decisions/\` into \`.agents/adr/NNNN-slug.md\` (a title plus one short paragraph of one to three sentences, with optional \`Considered options\` and \`Consequences\`) and leave routine delivery choices in the Plan. Decisions stay linked to the software they govern. Research a Decision cites is shown as its background. Publish a concept page for each term defined in guidance/, and a how-to page for each manual check in verification/ that will be repeated.`,
  },
  {
    slug: 'projects/process',
    name: 'A common shape for a delivery',
    summary:
      'Where each record goes when a delivery makes one, for one agent or an orchestrator with workers, and how documentation fits in.',
    changeSummary: 'Add planning the pages in a Documentation section',
    body: `# A common shape for a delivery

876 records the work; it does not prescribe how to do it. Follow the user's instructions and the repository's own process first. Use this shape when they give none, and use it to find where a record goes when you make one. Every record here is optional.

| Stage | One agent | Orchestrator with workers | Record, if you make one |
|---|---|---|---|
| 1. Start | Use the session you were given, or projects_session start once. | Same. | Session, Issue |
| 2. Understand | projects_context for the paths or the concept you will touch. | Same, before you plan. | none |
| 3. Plan | For non-trivial work: a Plan, and a Decision for each choice. | A Plan, Decisions, and a Run whose Steps are the phases. | Plan, Decisions |
| 4. Assign | Skip. | One Brief per worker. | Briefs |
| 5. Build | Change the code. | Workers do this for their Brief. | Changes |
| 6. Report | A report when asked. | Each worker reports before it stops. | Reports |
| 7. Review | Run your checks. | Read the report and the diff, run the checks. | Review, Verification |
| 8. Close | Complete the Issue, then projects_session end. | Same. | none |

A typo or a one-line fix is stages 1, 5 and 8. A team that plans in its own tool, or not at all, skips stage 3 here. Nothing in this table blocks work.

## Documentation

Decide the pages before the code. In the plan's Documentation section, list each page the work will add or change:

| Page title | Kind | Menu label | Doc set | Group | New or update |

Use "Titles and menu labels" for the title. Put each page in the Project whose code it describes, and link to pages in other Projects instead of copying them. Copy the rows a worker owns into its Brief. The worker writes those pages after its code works, then runs the docs.check workflow.

Authentication, permissions, secrets, money, customer emails and messages, and connections to other services: the orchestrator writes or reviews the "How it works", rule and integration pages for these after reading the code.

## Documentation, when it is on: read, write, check

Documentation is the one part 876 computes for you. It works out what is owed from the code you change, whatever process you follow.

**Read.** Before you plan or change anything, read what is already known. projects_context returns the entities that own your paths, their pages, the Decisions that govern them and the questions nobody decided. Read the pages before the code: they are shorter and they say why.

**Write.** After you change code: the docs.check workflow with the changed paths, the docs.write workflow for each page it lists, the docs.check workflow again. If you write a report, explain how the result works in plain words under "How it works now"; 876 adds the list of pages you published.

**Check.** Before you finish, the docs.check workflow until nothing is open. If you review someone else's work, read their pages with the diff: a page that restates the code, states a guess as a fact, or does not start in plain words needs fixing.

If you write a Plan, say in it which pages each phase will create or update and which undecided questions it settles. If you write Briefs, projects_context already lists the pages each worker owes.

## What 876 tells you

You do not need to remember this. 876 returns what is still open and the next call to make: in projects_context when you start, in the docs.check workflow and the docs.write workflow while you build, and in the execution.report workflow and projects_session end when you finish. Follow the line that starts with "Next:".

## When Documentation is off

Skip every documentation step.`,
  },
]
const defaults = [
  {
    slug: AGENT_DEFAULTS_SLUG,
    name: 'Agent defaults',
    summary: 'Default operating rules for an agent working with Projects.',
    kind: 'core' as const,
    body: AGENT_INSTRUCTIONS,
  },
  {
    slug: WORKER_DEFAULTS_SLUG,
    name: 'Worker defaults',
    summary: 'Default operating rules for a delegated worker.',
    kind: 'rule' as const,
    body: WORKER_INSTRUCTIONS,
  },
  {
    slug: ORCHESTRATOR_DEFAULTS_SLUG,
    name: 'Orchestrator defaults',
    summary: 'Default operating rules for an orchestrator.',
    kind: 'rule' as const,
    body: ORCHESTRATOR_INSTRUCTIONS,
  },
]
const cards = [
  {
    slug: 'projects/cards/where-work-goes',
    name: 'Where work goes',
    summary: 'Put work in the right place.',
    rules: [
      'Create an Issue only for owned work with its own deliverable and acceptance criteria that needs a durable change.',
      'Under the current parent: sub-issue. Confirmed defect outside your scope: separate issue and related link.',
      'Host, quota, network, install or merge failures, unexplained test failures, own mistakes: Execution Report or Run blocker, never an issue.',
      'Questions and decisions a person must answer: comments. Findings and verification: Execution Report. PR, branch and state: development links and Run fields.',
      'Several issues toward one result: goal.',
      'Worker assignments: Briefs. Retries reuse the Brief.',
      'Time-boxed scheduling: cycle, when enabled. Plan progress: projects_session update.',
      'Blocked by other work: dependency. Same work: duplicate.',
    ],
  },
  {
    slug: 'projects/cards/delegation',
    name: 'Delegation',
    summary:
      'Delegate with the delegate.start workflow (a Brief or a task), or launch any agent with "876 brief: <id>" in its prompt. Trust notices and projects_read resource delegation, not memory.',
    rules: [
      'Workers start with projects_context and end with a report; you own git and review the diff before accepting.',
      'Wait with the delegate.wait workflow or eight76 wait --any in the background; never poll processes or read worker logs.',
      'Retry on the same Brief with a continuationNote; edit the Brief to create a new revision when the assignment changes.',
      'Suspended routes stay unused until their reset; delegate without a target to get a healthy one.',
      'Guide: the guidance projects/delegation (projects_read resource guidance).',
    ],
  },
  {
    slug: 'projects/cards/finish',
    name: 'Finish',
    summary: 'Submit an Execution Report before ending the session.',
    rules: [
      'Statuses of Briefs, phases, Runs, Issues, Plans and Goals follow from final reports and Run completion on their own.',
      'Issues move forward live: In progress when work starts, In review when the PR opens, Done when it merges.',
      'List each check as command, result, and observed, not-run or could-not-run-here.',
      'Run the docs.check workflow on your changed paths first.',
      'After a delivery, run plan.reconcile (dryRun) and see nothing left before removing a plan folder.',
      'An orchestrator ends only after every child has finished, or after acknowledging each unfinished child with a reason.',
    ],
  },
  {
    slug: 'projects/cards/planning',
    name: 'Planning',
    summary:
      'Several Issues toward one result belong under a Goal; create one when none fits.',
    rules: [
      'Write a Plan for non-trivial work and record binding choices as Decisions.',
      'An approval or a delivered phase accepts agreed Decisions; the start of work alone accepts nothing; an open Decision blocks only its own part, so propose a default and keep going elsewhere.',
      'Record an approval with plan.approve in the same turn, with the exact words; otherwise ask.',
      'To mark a Decision open, create it with kind: "open-question" (or a title starting with OPEN:) and put the recommended default in the decision text.',
      'Import plan folders with the existing Issue and Goal (--issue, --goal).',
      'For Visual Plan representation, see projects/planning-exhibits.',
    ],
  },
  {
    slug: 'projects/cards/docs-loop',
    name: 'Docs: read, write, check',
    summary:
      'Read what is known before you start, document what you change, check before you finish.',
    rules: [
      'Before you plan or change code, call projects_context for your paths and read the pages it lists.',
      'Call the docs.check workflow with your paths; draft each contract you change with the docs.write workflow in the same Run.',
      'Report drafted pages and unresolved required changes.',
      'Start every feature, workflow, rule and overview page in plain words.',
      'Mark what you could not confirm as inferred. Never state a guess as a fact.',
      'Before you finish, call the docs.check workflow again until nothing is open.',
      'Guide: the guidance projects/process (projects_read resource guidance).',
    ],
  },
]

const troubleshooting = [
  {
    slug: 'projects/troubleshooting/delegate-environment',
    name: 'Worker environment not ready',
    summary:
      "The worker's environment is not ready. Nothing was launched and no model was called.",
    tools: ['delegate.start'],
    errorCodes: [
      'projects/workspace-missing',
      'projects/workspace-not-installed',
      'projects/mcp-unavailable',
    ],
    rules: [
      "workspace-not-installed: run the project's install command in that directory, or delegate again with install: true.",
      'mcp-unavailable: run eight76 doctor and fix what it reports; never rebuild 876 tools from inside a worker.',
      'workspace-missing: pass an existing cwd.',
    ],
  },
  {
    slug: 'projects/troubleshooting/delegate-harness',
    name: 'Harness, model or access mode unavailable',
    summary:
      'The chosen harness, model or access mode cannot run here. Nothing was launched.',
    tools: ['delegate.start'],
    errorCodes: [
      'projects/invalid-model',
      'projects/harness-unavailable',
      'projects/auth-required',
      'projects/account-config-required',
      'projects/access-unsupported',
    ],
    rules: [
      'invalid-model: choose one of the listed model ids; never guess model names.',
      'auth-required: ask the user to log that harness in; never read or copy credentials.',
      'account-config-required: pin the profile to its login with CLAUDE_CONFIG_DIR, HOME for agy, or CODEX_HOME.',
      'harness-unavailable or access-unsupported: choose another profile, or delegate without a target.',
    ],
  },
  {
    slug: 'projects/troubleshooting/route-suspended',
    name: 'Model route suspended',
    summary:
      'This model route hit a quota or login failure and is suspended until its reset time.',
    tools: ['delegate.start'],
    errorCodes: ['projects/route-suspended'],
    rules: [
      'Delegate without a target to use the next healthy route, or wait for the reset.',
      'Tell the user which route is suspended and until when.',
      'Do not retry the same route before the reset.',
    ],
  },
  {
    slug: 'projects/troubleshooting/brief-attempts',
    name: 'Brief attempts',
    summary:
      'A Brief can have many attempts, but each worker works on one Brief.',
    tools: ['context.assignment', 'delegate.start'],
    errorCodes: [
      'projects/brief-attempt-conflict',
      'projects/brief-closed',
      'projects/execution-brief-run-mismatch',
    ],
    rules: [
      'brief-attempt-conflict: finish the current Brief first, or start a separate worker for the other one.',
      'brief-closed: ask the orchestrator to reopen the Brief and update it to a new revision if the assignment changed.',
      'execution-brief-run-mismatch: omit runId; the Brief decides the Run.',
    ],
  },
  {
    slug: 'projects/troubleshooting/process-ownership',
    name: 'Stopping workers',
    summary:
      '876 stops only workers it started, and a worker that ended stays ended.',
    tools: ['delegate.cancel'],
    errorCodes: [
      'projects/not-process-owner',
      'projects/runtime-status-terminal',
    ],
    rules: [
      'not-process-owner: stop the worker where it runs (its terminal, T3 Code or its harness), then check projects_read resource delegation.',
      'runtime-status-terminal: the worker already ended; read its report and re-delegate the same Brief if work remains.',
    ],
  },
]

const preferences = [
  {
    slug: 'preferences/phase-naming',
    name: 'Phase naming',
    summary:
      'Name plan phases "Phase 1", "Phase 2", and so on; child Briefs of a phase are "Phase 1a", "Phase 1b".',
    rules: [
      'Display names for phases are "Phase 1", "Phase 2", …; child Briefs add a letter: "Phase 1a".',
      'Never use M1, A1, AA1, MA1 or similar identifiers as display names.',
      'In a planning folder, phase files are NN-slug.md (two digits), child Brief files NNa-slug.md, reports <brief file name>-report.md and decisions Dnn-slug.md.',
    ],
  },
  {
    slug: 'preferences/titles',
    name: 'Titles',
    summary:
      'Titles name the thing in plain sentence case, about 80 characters at most, never cut mid-word, with no keys or prefixes.',
    rules: [
      'Name the thing, not an outcome: a bug is the component plus the wrong behaviour ("Completed workers keep stalled status"), a feature the capability, a task a verb plus the deliverable. Outcomes go under Acceptance criteria.',
      'No trailing period, issue keys, phase numbers, model names, type prefixes or tags.',
      'Name Runs after their work, never "Run 1".',
      'Full rules: .agents/rules/projects/titles.md, writing.md and templates.md.',
    ],
  },
  {
    slug: 'preferences/writing-style',
    name: 'Writing style',
    summary:
      'Write plainly and precisely: short sentences, concrete names, no filler. The reader may be a person or a less capable model.',
    rules: [
      'Prefer exact names (files, functions, fields, commands) over descriptions of them.',
      'State each fact once, where it belongs, and link to it elsewhere.',
      'Mark anything not verified as unverified.',
      'Omit sections that do not apply instead of filling them.',
      'Use the canonical headings (Changed files, Verification, Acceptance criteria, Requirements, Known limitations, Follow-up actions).',
    ],
  },
  {
    slug: 'preferences/brief-detail',
    name: 'Plan and Brief detail',
    summary:
      'Plans and Briefs carry every design choice, contract, decision and answered question, so a worker never has to rediscover or guess them.',
    rules: [
      'A Plan lets someone with none of your context carry out the delivery.',
      'Record each choice as a Decision and cite it in every Brief it binds.',
      'Small Briefs are for less capable models: name every file and function, give exact code shapes and text, and end every step with a command that proves it done.',
      'Never leave a design question open in a Brief; answer it or move it out of the Brief.',
    ],
  },
]

const harnessGuides = [
  {
    slug: 'harnesses/codex/goal',
    name: 'Codex goal for every Brief',
    summary:
      "When Codex works on a Brief, it first creates a Codex goal for the Brief's objective, so it keeps working until the objective is met or truly blocked.",
    rules: [
      'Orchestrators: give every Brief for Codex a one-sentence objective under the heading Goal, and start the worker prompt with the Codex goal line.',
      "Codex workers: before any other work, call create_goal with the Brief's objective as the goal objective.",
      'Do not create a goal for planning-only work, and do not run Codex with --ephemeral when it must keep a goal.',
      'When the objective is met, mark the goal complete with update_goal; mark it blocked only after the blocker repeats.',
    ],
    harnesses: ['codex'],
    workIntents: ['implementation', 'verification', 'review', 'documentation'],
  },
]

const rules: Array<{
  slug: string
  name: string
  summary: string
  enforcement: 'mandatory' | 'recommended' | 'optional'
  scopeType?: 'system' | 'organization'
  workIntents: string[]
  changeSummary: string
  body: string
}> = [
  {
    slug: 'projects/release-notes',
    name: 'Writing release notes',
    summary:
      'Draft release notes from projects_read resource release_notes only, matching views, audiences, store limits, and evidence.',
    enforcement: 'recommended',
    workIntents: ['release'],
    changeSummary: 'Publish release notes rule',
    body: `# Writing release notes

Applies when drafting any note view of a Release (\`projects_read resource release_notes\`, \`projects_write resource release_notes action update\`).

## Inputs

Use only what \`projects_read resource release_notes\` returns: the change entries of this release, their linked Issues, Reports and
Decisions, the bill of materials diff, verification records, the unit's previous notes and the organization's note
settings (style, locales, approval). If something you would like to say is not in the inputs, leave it out.

## Never

- Never describe a fix or feature that has no change entry.
- Never claim a performance, security or reliability improvement unless an entry says so and cites evidence.
- Never write "released", "live" or "shipped" in a note while the release has no succeeded production deployment; use
  "in this release".
- Never put Issue keys, file paths, internal service names, customer names, secrets or vulnerability details in public,
  upgrade or store text.
- Never write a security advisory. Say in your report that one is needed.

## Views

**Changelog** (developers). Keep a Changelog sections in this order, omitting empty ones: Added, Changed, Deprecated,
Removed, Fixed, Security. One bullet per entry, past tense not required, start with the user-visible effect. Breaking
entries start with **Breaking:** and end with the migration step. Link the pull request.

**Internal release log** (the team). Sections: Summary (two sentences), Changes (each entry with its Issue key and PR),
Why (linked Decisions), Verification (what was observed, from verification records only, with result), Dependencies
(bill of materials changes), Risks and rollback, Known issues.

**Public release notes** (users). A headline of at most ten words naming the most valuable change. Then Highlights (at
most three, each with the benefit to the user), New, Improved, Fixed, Known issues, Action required. Plain words a
customer uses. Only entries marked user-visible.

**Upgrade notes** (integrators and self-hosters). Only breaking entries and required actions, in the order to perform
them: what changed, what to do, how to check it worked.

**Store text** (app stores). Two to four bullets of what a user will notice, most valuable first. Apple: at most 4,000
characters per locale. Google Play: at most 500 characters per language. If no entry is user-visible, use the
organization's generic line and set \`genericStoreText: true\`.

**Initial release** (\`0.1.0\`). Group entries by capability, not by date. Describe what the product does now, not the
history of how it got there.

## Style

Follow \`releases.notes.style\`: \`plain\` (short sentences, no jargon), \`detailed\` (one more sentence of context per
item), \`technical\` (names APIs and options; still no internal paths). Write each locale in \`releases.notes.locales\`;
translate meaning, not word order.`,
  },
  {
    slug: 'projects/delivery-lifecycle',
    name: 'Delivery lifecycle',
    summary:
      'Write the whole plan (every Brief and Decision) and import it before the first worker; import plans with the existing Issue and Goal; merging is acceptance, so run eight76 run finalize with --pr right after merge and close by hand what it cannot; an approval or a delivered phase accepts agreed Decisions, and the start of work alone accepts nothing; record a chat approval with plan.approve in the same turn; open Decisions block only their own part (propose a default, keep going); run plan.reconcile before removing a plan folder.',
    enforcement: 'mandatory',
    scopeType: 'organization',
    workIntents: [],
    changeSummary: 'Publish shared delivery lifecycle rule',
    body: `# Delivery lifecycle

**Read when:** planning, importing, implementing, delegating, reconciling, or closing work tracked in 876 Projects.

**Skip when:** making a small untracked edit with no plan, Run, Decision, or 876 Projects lifecycle step.

- **Describe the work in plain words.** Put Brief paths, phase numbers, model choices and unit names in the Run and Brief.
- **Write the whole plan before the first worker.** Create the Goal and Issue in 876 Projects first. Then write \`plan.md\`, every phase's full Brief and every Decision, and import them before any worker starts. Never hold later Briefs back until an inventory, research or review is done. When reports change the plan, update the files and re-import so 876 Projects always holds the current plan.
- **Import plans with the existing Issue and Goal.** Pass \`--issue\` and \`--goal\` (or set \`Goal:\` in \`plan.md\` / \`goal\` in \`manifest.json\`) when running \`plan.import\` or \`eight76 plans import\`, so the Plan, existing Issue, and Goal link together instead of creating duplicates.
- **Merging is acceptance.** The orchestrator verifies the work before merge. Right after merging, the orchestrator runs \`eight76 run finalize --run <id> --pr <url>\`, which closes the Run Issue, phase Issues and every Issue the pull request delivers (an Issue it names as remaining, deferred, follow-up, related or out of scope stays open), completes the Goal when its Issues are closed, removes worktrees and ends sessions.
- **In review means a pull request is open.** Never leave an Issue In review as "waiting for the owner". If finalize cannot close an Issue, the orchestrator closes it and its Goal by hand before ending its session.
- **An approval or a delivered phase accepts agreed Decisions; the start of work alone accepts nothing.** The start of a Run makes its Plan active and changes no Decision. A person approves a Plan or a Goal on its page in the web app, or, for the Decisions of one Plan, in the chat with their orchestrator. A delivered phase (all its Issues closed, at least one done) accepts its agreed Decisions. In a project whose \`decisionApproval\` is \`human\`, only the button counts.
- **Record a chat approval in the same turn.** The orchestrator records it with \`plan.approve\` (or \`eight76 plans approve\`) after the last import, with the exact words of the person. A question, praise or "continue" is no approval: then it asks. Workers and sub-agents cannot record one.
- **An open Decision blocks only its own part.** Mark unresolved Decisions open (\`kind: "open-question"\` or a title starting with \`OPEN:\`) and propose a recommended default in the decision text. Only the Briefs or phases referencing that open Decision wait; keep going on every unblocked part. Launching a worker on a blocked Brief is refused with \`projects/brief-blocked-by-decision\` unless \`--allow-open-decisions\` (or \`allowOpenDecisions: true\`) is passed on purpose.
- **Run \`plan.reconcile\` before removing a plan folder.** After merging, run \`eight76 run finalize\` and run the \`plan.reconcile\` workflow (\`dryRun\`) or \`eight76 plans reconcile\` until nothing remains, then delete \`plans/<slug>/\` in the same pull request.
`,
  },
  {
    slug: 'projects/index',
    name: 'Engineering handbook index',
    summary:
      'Routes to the 876 engineering handbook file for the task: lifecycle, titles, writing, templates, work management, Git and releases.',
    enforcement: 'optional',
    scopeType: 'organization',
    workIntents: [],
    changeSummary: 'Publish the 876 engineering handbook as a shared rule',
    body: `# 876 engineering handbook

Read only the row matching the task. Skip this index when none matches.
Paths below are relative to this index. A companion reference is not a preload list.

| Read when                                                                                                  | Rule                                           |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| planning, importing, implementing, delegating, reconciling, or closing work in 876 Projects                | [delivery-lifecycle.md](delivery-lifecycle.md) |
| titling any Goal, milestone, Issue, Plan, Decision, Brief, Report or research item                         | [titles.md](titles.md)                         |
| writing the body of any record, comment, report or handoff: style, Markdown and AI-specific rules          | [writing.md](writing.md)                       |
| creating an Issue, Goal, milestone, Plan, phase, Brief, Report, Decision, handoff, update, audit, research item, UI specification or pull request description | [templates.md](templates.md) |
| deciding whether work needs an Issue or Plan, setting priority, searching for duplicates, or commenting    | [work-management.md](work-management.md)       |
| committing, naming a branch or pull request, or writing release notes                                      | [git-and-releases.md](git-and-releases.md)     |
`,
  },
  {
    slug: 'projects/titles',
    name: 'Titles for records',
    summary:
      'Title every record by type: name the thing in plain sentence case, about 80 characters, never cut mid-word, no keys, labels or outcome claims.',
    enforcement: 'optional',
    scopeType: 'organization',
    workIntents: [],
    changeSummary: 'Publish the 876 engineering handbook as a shared rule',
    body: `# Titles for 876 Projects records

**Read when:** writing or importing a title for a Goal, milestone, Issue, Plan, Decision, Brief, Report, Run or research item, in 876 Projects or in a \`plans/<slug>/\` folder.

**Skip when:** naming code, branches or commits; see [git-and-releases.md](git-and-releases.md) for those.

This mirrors the 876 Projects title guidance so it applies when 876 Projects is unreachable. Body structure is in [writing.md](writing.md) and [templates.md](templates.md).

## Rules for every title

- Sentence case, no trailing full stop, about 80 characters at most. Shorten the wording; never truncate mid-word.
- Name the thing, in plain words a new reader understands. Avoid jargon, internal nicknames and acronyms nobody outside the work would know.
- Outcome statements ("X works", "Y is complete", "tests pass") do not belong in a title. Put them under Acceptance criteria.
- No labels or codes: \`M1\`, \`G3\`, \`P4\`, \`R-A\`, \`Wave 1\`, \`Milestone 3\`, \`v1\`-style shorthand, ticket keys (\`PROJ-123\`), bracketed tags, model or harness names. 876 Projects shows keys, order and tags separately.
- No type prefixes ("Audit:", "Gap:", "Research:", "Feature:"). Use the record type. The one exception is \`OPEN:\` for an open Decision (see [delivery-lifecycle.md](delivery-lifecycle.md)).
- Only plan phases are numbered: "Phase 1", and child Briefs "Phase 1a". Files follow \`NN-slug.md\`, \`NNa-slug.md\`, \`Dnn-slug.md\`.
- A heading in a planning folder that will become a record is written as its final title.

## By record type

| Type          | Title is                                          | Example                                           |
| ------------- | ------------------------------------------------- | ------------------------------------------------- |
| Goal          | A short noun phrase for the result                | Per-app sign-in rules                             |
| Milestone     | A delivery checkpoint, named by what is delivered | Console security screens                          |
| Phase         | "Phase N" is a field; the name is the workstream  | Sign-in policy settings                           |
| Bug           | The component plus the wrong behaviour            | Completed workers keep stalled status             |
| Feature       | The capability                                    | Invoice payment reminders                         |
| Enhancement   | The existing capability plus the change           | Customer list filters by balance                  |
| Refactor      | The code area plus what changes shape             | Billing client split into typed modules           |
| Research      | The question investigated                         | How other invoicing apps handle recurring billing |
| Documentation | The page or topic written                         | Webhook signing guide                             |
| Testing       | The behaviour covered                             | Journeys for app sign-in policies                 |
| Task          | A verb plus the deliverable                       | Rotate the Resend API key                         |
| Run           | Deliverable noun phrase, never "Plan" or "Orchestrate" | Client projects and time tracking in 876 Invoice |
| Brief         | The assignment, never prompt text                 | Write the engineering writing standards           |
| Report        | The work done                                     | Engineering writing standards written             |
| Decision      | The subject decided; \`OPEN:\` while unresolved     | Where record templates live                       |
| Behaviour change | Plain user-visible change, no internal paths   | Unbilled time returns when an invoice is voided   |

## Wrong and right

| Wrong                                       | Right                                     | Why                                    |
| ------------------------------------------- | ----------------------------------------- | -------------------------------------- |
| M1 CRUD completeness                        | Resource create, edit and delete coverage | Label removed; names the work          |
| Audit: customers CRUD                       | Customer create, edit and archive         | No prefix; names the capability        |
| Invoice v1                                  | 876 Invoice first release                 | No version shorthand                   |
| Requests are complete                       | Remaining Requests module work            | Names the work, not a completion claim |
| Portal post pages tests pass                | Failing portal post page tests            | Names the failure, not the result      |
| Document templates and personalization work | Document templates and personalization    | Drops the outcome word                 |
| Fix the thing where workers stay stalled    | Completed workers keep stalled status     | Component plus wrong behaviour         |
| Orchestrate client billing and time tracking | Client billing and time tracking         | Run names the deliverable, not the activity |
| Add saved personal and shared list views    | Saved personal and shared list views      | Feature names the capability, not a task verb |
`,
  },
  {
    slug: 'projects/writing',
    name: 'Writing in records',
    summary:
      'Plain, exact writing for surface fields (titles, summaries, release notes) and detailed, non-repetitive engineering specs (Plans, Briefs, Reports).',
    enforcement: 'optional',
    scopeType: 'organization',
    workIntents: [],
    changeSummary:
      'Unify two-layer writing style across surface fields, Issue summaries, Plans, Briefs, Reports and Runs',
    body: `# Writing in 876 records

**Read when:** writing the body or summary of an Issue, Goal, milestone, Plan, phase, Brief, Report, Run, Decision, Behaviour change, comment, handoff or pull request, in 876 Projects, GitHub or a \`plans/<slug>/\` folder.

**Skip when:** writing code comments or product UI copy.

Titles are in [titles.md](titles.md). Section layouts per record type are in [templates.md](templates.md).

## Two layers: surface fields vs engineering specs

Keep the two writing layers strictly apart:

- **Surface fields** (titles, Issue summaries, Goal summaries, Run completion summaries, Behaviour changes, Release notes, Software Entity summaries) are read by people scanning cards, lists and mobile views. Write short, plain English with zero file paths, code identifiers, backticks, host names or execution IDs.
- **Engineering specs** (Plans, Phases, Briefs, Reports) capture the entire implementation in exact detail (\`file:line\`, schemas, types, behaviour tables, patterns to copy, verification commands), stating each fact once in its own section with no repetition.

## Issue summaries

- One sentence, 60 to 120 characters (at most ~140 characters), in plain words so it fits cleanly on one-line cards.
- Say what is wrong or what is added: for a bug, "X does Y instead of Z"; for a feature, "Adds X so Y".
- Never repeat or lightly reword the Issue title, and never write a pointer like "Phase 12 of plans/...".
- No dates, keys, file paths, model names or evidence; those go in the description.
- No backticks, route paths, JSX tags or JSON snippets; keep summaries readable on a single line.

| Wrong | Right | Why |
| ----- | ----- | --- |
| 2026-12-07 PROJ-412: \`apps/api/src/invoices.ts\` fails on Claude Sonnet when tax is zero (3 vitest failures). | Invoice totals drop the shipping line instead of adding it when tax is zero. | Drops date, key, path, model name and evidence; states what is wrong |
| Implement PROJ-518 in \`src/features/customers/filter.tsx\` with new balance query param. | Adds a balance filter to the customer list so finance can find overdue accounts. | Plain words stating what is added and why, without keys or file paths |
| 25+ routes under \`/api/products\` and \`/api/modules\` return \`{ error: string }\` instead of \`{ data: null, error }\`. | Over 25 API routes return a plain error string instead of the standard error object. | Plain words for a one-line card; raw routes and JSON stay in the description |
| Adds AI cost totals per Issue, Goal and Project. (when the title is "AI cost totals per Issue, Goal and Project") | Rolls up agent token spend and API-equivalent cost onto each Issue, Goal and Project. | Adds meaning instead of repeating the title |
| Phase 12 of plans/billing-docs. | Publishes reference guides and release evidence for every active billing module. | Replaces an internal pointer with the real deliverable |

## Common gaps: wrong and right

These examples show the recurring problems seen across Issues, Plans, Briefs, Reports, Runs and Software Entities, and how to write each cleanly.

| Record | Wrong | Right | Why |
| --- | --- | --- | --- |
| Simple Issue body | Three H2 headings wrapping 20 words (\`## Problem / No search. ## Proposed capability / - Add search. ## Context / Survey.\`) | Two plain sentences with no headings explaining the user gap and desired search scope. | Headings are optional; simple Issues stay plain prose |
| Detailed Plan (\`plan.md\`) | Pasting raw owner chat approvals, worktree paths, machine RAM shortages and model retry history (*"Model A stopped early, moved to Model B"*) into \`plan.md\` | Keep verified \`file:line\` evidence, target architecture, contracts, decisions, phases table and verification in \`plan.md\`; put approvals, branches, machine limits and model routing in \`runbook.md\` | Keeps the Plan timeless engineering truth and isolates runtime ops in the runbook |
| Implementation Brief | Vague requirements (*"Fix time invoicing and add tests"*), copy-pasted shared-tree git warnings in every Brief, and \`## Done when\` | Exact \`Current code\` (\`path:line\`), \`Target design\` (types, error codes, behaviour tables), \`Patterns to copy\`, named \`Tests to write\`, \`Acceptance criteria\` and \`Verification\`; shared git rules once in \`00-shared-rules.md\` | Eliminates guesswork without pasting whole implementations or repeating boilerplate |
| Execution Report | Repeating the same edit four times across a 250-char top summary, \`Outcome\`, \`Work performed\`, \`Changes\` and \`How it works now\`, plus raw HTML dumps | 1–2 sentence \`Summary\` (result + check status), one bullet per file under \`Changed files\`, plain-English \`How it works now\`, and a \`Verification\` table | States each fact once so reviewers and \`docs.draft\` can scan it fast |
| Run completion summary | \`Completed on merged PR #61.\` | \`Shipped shared subscription plans, bundled logos and release-time catalog seeding in PR #61. Live tab check pending deploy.\` | Gives a human-readable outcome alongside the PR link |
| Software Entity | Name \`Catalog Internal Routes Routes\`, summary \`1 Next.js route.\` or \`Structural seed of the sdk root cli.\` | Name \`Catalog Internal API\`, summary \`HTTP API for Catalog Internal (3 endpoints).\` or \`CLI command-line tool.\` | Plain-English catalog labels with proper acronym casing and no technical filler |

## Run completion summaries and behaviour changes

- **Run completion summary:** one plain sentence stating what shipped plus the pull request link and any deferred follow-up — never bare boilerplate like "Completed on merged PR #61" when a real outcome can be stated.
- **Behaviour change:** one plain user-visible statement of what changed (added, changed, fixed or removed) without file paths or internal keys, so release notes can build from it directly.

## Plan vs Runbook boundary

- **\`plan.md\` is timeless engineering truth:** summary, verified current evidence, target architecture, contracts, decisions, phases table, risks, out of scope and verification.
- **\`runbook.md\` holds ephemeral execution state:** owner chat approvals, branch and worktree paths, machine limits, worker/model routing, retries and wave status. Never paste raw chat transcripts or machine slot shortages into \`plan.md\`.

## Conventions

- Write plain, direct English. Short sentences, concrete names, no filler.
- Use sentence-case headings, H2 and H3 only.
- Write for a reader who never saw the conversation. Name the file, command, field or record instead of "the above" or "as discussed".
- Do not repeat the title, status or other metadata in the body. Never add a "Description" heading inside a description field.
- No empty sections. Omit a heading that has nothing under it. Simple Issues need no headings at all.
- State each fact once. In Reports, do not restate the same edits across Summary, Work performed, Changes and How it works now.
- Keep facts apart from assumptions. Label an assumption as one.
- Machine, account and owner-feedback details go in evidence, runbook or run settings, not in requirements.
- Never claim verification that was not run. Report a check as not run, with the reason.
- Module documentation lives in 876 Projects docs: update the existing page; don't create a new one.

## Canonical headings

Use the left-hand heading. Replace the synonyms on the right.

| Use                              | Instead of                                   |
| -------------------------------- | -------------------------------------------- |
| Changed files                    | Files touched, Work performed, What changed  |
| Verification                     | Proof, Checks                                |
| Acceptance criteria              | Done when                                    |
| Target design                    | What to build, Wanted, Target shape          |
| Deviations and known limitations | Caveats, Out-of-scope edits                  |
| Follow-up actions                | Next actions, Not done, Notes for orchestrator |

## Style

- Cut filler and intensifiers: successfully, comprehensive, robust, seamlessly, leveraged, utilized. Say what happened.
- Give exact counts and names. Write "Passed 143 unit tests; integration tests not run", not "all tests pass".
- Lead with the result, then the detail.

## Markdown

- Sentence-case headings. Bold sparingly, for a term or warning, not for emphasis on whole sentences.
- Inline code for identifiers, paths, commands and field names. Put a language on every code block.
- Tables for comparisons and checks. Checklists for acceptance criteria.
- Dates in ISO 8601 (\`2026-11-29\`).
- No emojis. Few dividers. Link text describes the target ("the delivery lifecycle rule"), never "here".

## Rules for agents

- Never invent evidence: no made-up output, file paths, line numbers, counts or links. Cite what you observed.
- Do not state an assumption as a fact. Say "assumed" or "unverified".
- Do not narrate tool calls ("I will now run..."). Report results.
- Keep private infrastructure (hosts, internal URLs, account names, keys) out of public records.
- Do not widen scope silently. Name what you changed beyond the request, or leave it out.
- Do not invent terms. Use the words the code and existing records use.
- Update an existing record before creating a new one.
- Disclose every skipped check, with the reason.
`,
  },
  {
    slug: 'projects/templates',
    name: 'Templates for records',
    summary:
      'Unified section layouts for Issues, Goals, milestones, detailed Plans, code-level Briefs, non-repetitive Reports, Runs, Decisions, Behaviour changes, pull requests and handoffs.',
    enforcement: 'optional',
    scopeType: 'organization',
    workIntents: [],
    changeSummary: 'Name the status and phases of a Decision file',
    body: `# Templates for 876 Projects records

**Read when:** creating a record, planning-folder file or pull request description: Issue, Goal, milestone, Plan, phase, Brief, Report, Run, Decision, Behaviour change, handoff, update, research item, audit or UI specification.

**Skip when:** the record already exists and you are only changing its status.

Headings are available sections, not boilerplate. Include a section only when it has content. Conventions are in [writing.md](writing.md); titles are in [titles.md](titles.md).

## Issues

A simple Issue is a sentence or two with no headings. Add sections only as needed.

Two things are required when you create an Issue:

- A \`summary\` in plain language.
- A \`goal\`, when the description is over 300 characters. Without a Goal, add a line \`No Goal: <reason>\` of at least three words.

| Type          | Available sections                                                                        |
| ------------- | ----------------------------------------------------------------------------------------- |
| Bug           | Summary, Steps to reproduce, Expected behaviour, Actual behaviour, Impact, Environment, Screenshots (UI bugs) |
| Feature       | Problem or use case, Proposed capability, Alternatives considered, Context                |
| Enhancement   | Current behaviour, Proposed change, Context                                               |
| Refactor      | Current structure, Target structure, Constraints                                          |
| Research      | Question, Scope, Output expected                                                          |
| Documentation | Topic, Audience, Sources                                                                  |
| Testing       | Behaviour to cover, Gaps today                                                            |
| Task          | Objective, Requirements                                                                   |

Any Issue may add Acceptance criteria (checkbox list of outcomes) and Out of scope.

## Goal

Summary (one paragraph: the result and who it is for), Success measures, Out of scope.

## Milestone

What is delivered, Acceptance criteria.

## Plan

Plans capture the entire implementation in timeless engineering terms. Put owner chat quotes, branch/worktree paths, machine limits, worker/model routing and retries in \`runbook.md\`, not in \`plan.md\`.

Sections: Summary, Current evidence (verified \`file:line\` audit), Target architecture, Contracts and data model, Decisions (one-line index), Phases (Markdown table: \`Phase | Workstream | Issue | Brief | Depends on\`), Documentation (pages table), Failure handling, Editions, Out of scope, Risks and open questions, Verification (checks plus end-to-end scenario), Resume guide.

## Phase

Workstream (short noun phrase, distinct from the Brief's verb-led title), Scope, Dependencies, Acceptance criteria.

## Brief (code-level guidance standard)

Every implementation Brief gives code-level guidance so the worker does not guess how to build it, without pasting whole implementations:

- **Objective** (1–2 sentences: end state and how completion is proven).
- **Scope** (files/paths owned and rules to read first; keep shared-tree git warnings in \`00-shared-rules.md\`).
- **Current code** (verified \`path:line\` facts the worker builds on).
- **Decisions that apply** (binding Decision IDs with the binding sentence quoted).
- **Target design** (exact fields, types, signatures, routes, SDK names, error codes, permission keys and behaviour tables — debit/credit lines, state transitions, setting defaults).
- **Data and migrations** (exact schema changes, migration order, backfill and safety rules, when persistence changes).
- **Patterns to copy** (\`path:line\` pointers to existing helpers, modules or tests to match).
- **Steps** (ordered implementation steps, including deletions).
- **Tests to write** (named test files, case names, fixtures and expected values).
- **Constraints** (what not to touch and what stays out of scope).
- **Acceptance criteria** (checkable conditions proving the Brief complete).
- **Pages you write** (owned rows from the Plan's Documentation table, when docs apply).
- **Verification** (exact commands to run; separate worker checks from heavy orchestrator-only checks).
- **Report** (report path and expected template).

Detail scales with the worker: Gemini, Hydrogen and free models also receive a code skeleton per new function and one child Brief per step (\`NNa-slug.md\`); money posting, balances, migrations and backfills always include skeletons and worked examples whatever the worker. Orchestrators review each diff against Target design.

When an assignment changes mid-flight, edit the existing Brief (creating a new revision) and add a short dated delta in \`NN-slug.notes.md\` instead of spawning replacement Briefs.

## Report

Record each fact once — never repeat the same edits across Summary, Work performed, Changes and How it works now.

Sections: Summary (1–2 sentences: outcome and verification status, no file list), Changed files (one bullet per path stating what changed), How it works now (plain-English walkthrough for readers and \`docs.draft\`), Contracts added or changed (when interfaces/schema change), Verification (table), Deviations and known limitations (including out-of-scope edits and pre-existing failures, omit when none), Follow-up actions (remaining work and orchestrator handoff, or "none"). Omit a manual Documentation section when 876 appends it automatically.

Verification is a table:

| Check                     | Result                    | Observation |
| ------------------------- | ------------------------- | ----------- |
| \`pnpm check:instructions\` | Passed                    | Observed    |
| \`pnpm test\` (scoped)      | Not run: needs a database | Not run     |

Variants:

- **Fix report:** Summary, Cause, Changed files, Verification, Deviations and known limitations, Follow-up actions.
- **Review report:** Summary, Findings (severity, file, issue, fix), Verification, Follow-up actions.
- **Research report:** Summary, Findings, Sources, Uncertainty, Recommendation.
- **Interrupted report:** Summary, Changed files so far, Verification, Follow-up actions.

## Run

Title names the deliverable (never "Plan..." or "Orchestrate..."). On completion, \`completionSummary\` gives one plain sentence of what shipped plus the pull request link and any deferred follow-up.

## Decision

Title and one short paragraph of one to three sentences (context, choice, why). Add Considered options or Consequences only when a close option or concrete cost would not be obvious.

A Decision file in a planning folder also states its status, and its phases when not every Brief that needs it names it. The planning folder standard has the words and an example.

## Behaviour change

Category (\`added\`, \`changed\`, \`fixed\`, \`removed\`) plus one plain user-visible sentence without file paths or internal keys.

## Pull request

Summary (what changed and why, in a few sentences), Verification (table of checks and results), Notes (known limitations, follow-up actions, screenshots for UI changes). Delete Notes when empty. Title rules are in [git-and-releases.md](git-and-releases.md).

## Handoff

Current state, Completed, Outstanding, Active executions, Verification, Blockers, References, Resume steps. Resume steps are commands or actions a new owner can run without asking.

## Project or Goal update

Health (on track, at risk or off track), Progress, Risks and blockers, Next steps.

## Research

Objective, Questions, Sources, Findings, Recommendations, Limitations.

## Audit

Scope, Method, Findings, Evidence, Remediation. Give every finding a severity and one label: confirmed, suspected or unverified. Back each with \`file:line\` or other evidence. Mark a finding unverified when you did not reproduce it.

## UI specification

Overview, User flow, Layout, States, Interactions, Responsive, Accessibility, References, Acceptance criteria.
`,
  },
  {
    slug: 'projects/work-management',
    name: 'Managing work',
    summary:
      'Match the record to the size of the work, define priorities, search before creating, and comment only on findings, decisions, blockers, scope changes and outcomes.',
    enforcement: 'optional',
    scopeType: 'organization',
    workIntents: [],
    changeSummary:
      'Require an Issue summary, and a Goal for a long description',
    body: `# Managing work in 876 Projects

**Read when:** deciding whether work needs an Issue or Plan, setting priority, creating or closing Issues, or commenting on a record.

**Skip when:** the task is already tracked and you only need its status to change.

## Proportionality

Match the record to the size of the work.

| Work                  | Record                                  |
| --------------------- | --------------------------------------- |
| Typo or one-line fix  | An Issue reference in the commit        |
| Confirmed defect      | Issue, evidence, verification           |
| Complex feature       | Plan and Issues                         |
| Multi-agent delivery  | Plan, Briefs and Reports                |

## Issue eligibility

Create an Issue only when the work passes all four tests:

- It has a deliverable that means something on its own.
- The Project owns the code or product it changes.
- It needs a durable change or separately planned work.
- You can state its acceptance criteria.

Importance is not a test. An urgent finding can still belong somewhere other than the backlog.

| Finding                                                                 | Record it in                                  |
| ----------------------------------------------------------------------- | --------------------------------------------- |
| Confirmed defect in software the Project owns                           | An Issue                                      |
| Missing capability in a service another Project owns                    | An Issue in that Project                      |
| Requested feature                                                       | An Issue                                      |
| Host configuration or permissions, low memory or disk                   | The Execution Report of the affected Run      |
| Quota or usage running out, provider outage, lost connection            | The Execution Report; fleet status shows it   |
| Failed dependency install, merge conflict, blocked step                 | A blocker or task on the current Run          |
| Failed check or test with an unknown cause                              | The Execution Report, until the cause is known |
| Your own mistake, or something noticed in passing                       | The Execution Report, or nowhere              |

A defect in the software that should handle one of these still qualifies. A worker running out of quota is not an Issue; 876 Projects showing that worker as running is.

Sorting a finding never stops your assigned work. When you cannot confirm a cause, record the evidence in the Execution Report and continue.

## Priority

| Priority | Use for                                                      |
| -------- | ------------------------------------------------------------ |
| Urgent   | Security, outage, data integrity or a hard blocker           |
| High     | Important to the current delivery; blocks other planned work |
| Medium   | Planned work with no deadline pressure                       |
| Low      | Useful, not needed soon                                      |
| None     | Not triaged                                                  |

Agents never mark something urgent just because they found it. Set a priority only when the evidence meets its definition.

## Backlog hygiene

- Search before creating. Update or link an existing Issue instead of adding a duplicate.
- Give every new Issue a \`summary\`. Link it to its Goal (\`goal\`) when the description is over 300 characters, or add a line \`No Goal: <reason>\` of at least three words.
- Link duplicates, blocking and related Issues.
- Cancel with a reason.
- Not every observation becomes an Issue. Record what someone needs to act on.

## Ready and done

These are guidance, not gates.

- **Ready:** the problem is clear, the scope is bounded, and a worker could start without asking.
- **Done:** the Acceptance criteria are met and Verification is recorded.

## Comments

Comment only to record a finding, decision, blocker, scope change or outcome. Never post "still working" or progress without news.
`,
  },
  {
    slug: 'projects/git-and-releases',
    name: 'Git and release conventions',
    summary:
      'Commit, branch and pull request naming, and how to write user-facing release notes apart from technical changes.',
    enforcement: 'optional',
    scopeType: 'organization',
    workIntents: [],
    changeSummary: 'Publish the 876 engineering handbook as a shared rule',
    body: `# Git and release conventions

**Read when:** committing, naming a branch or pull request, or writing release notes.

**Skip when:** the task needs no Git operation. Authorization to commit, push or merge is covered by the repository's git-workflow skill, not here.

## Commits

- Format: \`type(scope): summary\`. Types: \`feat\`, \`fix\`, \`docs\`, \`style\`, \`refactor\`, \`perf\`, \`test\`, \`chore\`, \`revert\`, \`build\`, \`ci\`.
- The summary is imperative, specific and says what changed. Add the issue key or pull request number at the end when there is one: \`fix(auth): resolve login timeout (#123)\`.
- One logical change per commit.

## Branches

Prefix with the commit type: \`feat/\`, \`fix/\`, \`chore/\`, \`docs/\`, \`refactor/\`, \`test/\`. Follow the repository's existing prefixes (for example \`feature/\`) when it has them. Use lowercase words separated by hyphens.

## Pull requests

- The title names the change, in the commit format. Never "Phase 4 complete" or a model name.
- Keep the description light: Summary, Verification and Notes, as in [templates.md](templates.md).

## Release notes

Write user-facing notes separately from technical changes. User-facing notes say what a customer can now do, in plain words, without internal paths or issue keys. Technical changes list contracts, migrations and required actions for integrators. Follow the 876 Projects release-notes guidance when drafting from records.
`,
  },
]

export const ORGANIZATION_REQUIRED_GUIDES: ReadonlySet<string> = new Set([
  'projects/planning-folder',
  'projects/progressive-docs',
])

export const ORGANIZATION_SHARED_RULES: ReadonlySet<string> = new Set([
  'projects/delivery-lifecycle',
  'projects/index',
  'projects/titles',
  'projects/writing',
  'projects/templates',
  'projects/work-management',
  'projects/git-and-releases',
])

export const systemGuidanceSeed = [
  ...guides.map((guide) => {
    const orgRequired = ORGANIZATION_REQUIRED_GUIDES.has(guide.slug)
    return {
      artifact: guidanceArtifactInputSchema.parse({
        slug: guide.slug,
        name: guide.name,
        description: guide.summary,
        kind: 'guide',
        ...(orgRequired ? { scopeType: 'organization' as const } : {}),
        protected: guide.slug === 'projects-core',
      }),
      revision: guidanceRevisionInputSchema.parse({
        bodyMarkdown: guide.body,
        card: { summary: guide.summary, rules: [] },
        enforcement: orgRequired ? 'mandatory' : 'optional',
        applicability: guidanceApplicabilitySchema.parse({}),
        changeSummary:
          guide.changeSummary ??
          'Explain solo and delegated delivery across harnesses with Execution Reports attached to sessions and Runs',
      }),
    }
  }),
  ...defaults.map((entry) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: entry.slug,
      name: entry.name,
      description: entry.summary,
      kind: entry.kind,
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: entry.body,
      card: { summary: entry.summary, rules: [] },
      enforcement: 'optional',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Move MCP operating instructions into server guidance',
    }),
  })),
  ...cards.map((card) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: card.slug,
      name: card.name,
      description: card.summary,
      kind: 'guide',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [card.summary, ...card.rules].join('\n\n'),
      card: { summary: card.summary, rules: card.rules },
      enforcement: 'optional',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Publish contextual guidance card',
    }),
  })),
  ...troubleshooting.map((entry) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: entry.slug,
      name: entry.name,
      description: entry.summary,
      kind: 'troubleshooting',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [entry.summary, ...entry.rules].join('\n\n'),
      card: { summary: entry.summary, rules: entry.rules },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({
        tools: entry.tools,
        errorCodes: entry.errorCodes,
      }),
      changeSummary: 'Add delegation troubleshooting',
    }),
  })),
  ...preferences.map((preference) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: preference.slug,
      name: preference.name,
      description: preference.summary,
      kind: 'preference',
      scopeType: 'organization',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [preference.summary, ...preference.rules].join('\n\n'),
      card: { summary: preference.summary, rules: preference.rules },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Publish organization default preference',
    }),
  })),
  ...harnessGuides.map((guide) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: guide.slug,
      name: guide.name,
      description: guide.summary,
      kind: 'harness-guide',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [guide.summary, ...guide.rules].join('\n\n'),
      card: { summary: guide.summary, rules: guide.rules },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({
        harnesses: guide.harnesses,
        workIntents: guide.workIntents,
      }),
      changeSummary: 'Publish the Codex goal harness guide',
    }),
  })),
  ...DOCUMENT_TEMPLATES.map((template) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: `templates/${template.key}`,
      name: template.name,
      description: template.summary,
      kind: 'template',
      scopeType: 'organization',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: renderTemplateBody(template),
      card: { summary: template.summary, rules: [] },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Publish document template',
    }),
  })),
  ...rules.map((rule) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: rule.slug,
      name: rule.name,
      description: rule.summary,
      kind: 'rule',
      ...(rule.scopeType ? { scopeType: rule.scopeType } : {}),
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: rule.body,
      card: { summary: rule.summary, rules: [] },
      enforcement: rule.enforcement,
      applicability: guidanceApplicabilitySchema.parse({
        workIntents: rule.workIntents,
      }),
      changeSummary: rule.changeSummary,
    }),
  })),
]

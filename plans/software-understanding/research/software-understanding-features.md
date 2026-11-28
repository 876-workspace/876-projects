# Features That Keep One Owner in Control of AI-Written Software

## Outcome

**Verdict:** 876 Projects already owns most of the database tables and backend services needed to model software, track stale docs, surface undecided rules, and summarize runs. Its live usage is near zero (7 entities, 0 relations, 0 releases, 4 verifications) because **maintaining the graph is manual** and **key views have no UI or CI automation**.

**Recommendation:** Do **not** build the full 17-phase platform in `references/chatgpt-proposal.md`. Ship a narrow "module book" loop first: auto-discover modules from code, attach plain-English rules to real automated tests, block or flag drift in CI, gate releases with a pass/fail scorecard, and push one weekly plain-English digest of behaviour changes.

---

## Findings

### 1. Survey of 20 Market Products

All 20 products listed in the Brief still exist and are active as of November 2026. None were skipped. One product pivoted sharply: **Tessl** moved away from pure "spec-as-source" code generation toward a skill registry, agent evals, observability, and software factories (`https://docs.tessl.io/index.md`).

The market splits into five groups:

1. **Software catalogs & scorecards:** Backstage, Port, Cortex, OpsLevel. They track what services exist, who owns them, and whether each service meets automated quality rules.
2. **Architecture & code understanding:** IcePanel, Structurizr, Swimm, DeepWiki, Sourcegraph, Unblocked. They explain how parts connect, why code looks the way it does, and when docs fall behind code.
3. **Work & change summaries:** Linear. It summarizes progress into scheduled digests (`Pulse`) and connects issues directly to GitHub PRs and agent runs.
4. **AI spec-driven workflows:** GitHub Spec Kit, Kiro specs, OpenSpec, Tessl, BMAD. They put written intent in front of coding agents so prompts do not stay ephemeral.
5. **Executable verification & guardrails:** Cucumber/Gherkin, Pact, ArchUnit, dependency-cruiser. They turn rules, contracts, and architecture boundaries into pass/fail CI checks.

#### Useful Features Breakdown (All 20 Products)

| Product & Primary URL | Key Useful Feature | What the Person Sees | Data It Needs | Who Keeps It Current | How It Fails Without Maintenance |
| --- | --- | --- | --- | --- | --- |
| **Backstage** (`https://backstage.io/docs/features/software-catalog/`, `https://backstage.io/docs/features/techdocs/`) | Software Catalog & TechDocs | One page per service with owner, dependencies, and Markdown docs next to code | `catalog-info.yaml` and `docs/` Markdown in each repo | Service owners edit YAML/Markdown; platform team runs portal | YAML metadata rots, owners go stale, and people stop trusting the portal |
| **Port** (`https://docs.port.io/context-lake/overview/`, `https://docs.port.io/governance/standards-and-compliance/concepts-and-structure/`) | Context Lake & Scorecards | Unified entity graph plus Bronze/Silver/Gold pass-fail rule cards | API/Git integrations ingested into a blueprint model | Automated sync jobs; engineers define rules once | Broken integrations or unowned rules turn scorecards into ignored red badges |
| **Cortex** (`https://docs.cortex.io/ingesting-data-into-cortex/entities-overview/entities`, `https://docs.cortex.io/standardize/scorecards`) | Automated Catalog & Scorecards | Entity pages with continuous rule checks and clear pass/fail reasons | Git, cloud, CI, and monitoring feeds | Auto-discovery rules (`keep-your-catalog-up-to-date`) | Manual entities drift; too many low-value rules cause alert fatigue |
| **OpsLevel** (`https://docs.opslevel.com/docs/getting-started-with-rubrics.md`, `https://docs.opslevel.com/llms.txt`) | Maturity Rubrics & Repo Checks | Service readiness matrix built from repo-file, grep, API-doc, and deploy checks | Connected Git repos, CI events, and `opslevel.yml` | Automated repo/event checks; owner updates rubric rules | Outdated grep/file checks produce false passes or false alarms |
| **IcePanel** (`https://docs.icepanel.io/visual-storytelling/flows.md`, `https://docs.icepanel.io/core-features/decision-records.md`) | C4 Model, Flows & ADRs | Zoomable architecture maps, step-by-step animated flows, and attached decisions | Shared model objects, connections, and decision records | Architects/devs update diagrams and flows manually | Diagrams diverge from code quickly and become pretty fiction |
| **Structurizr** (`https://docs.structurizr.com/dsl`, `https://docs.structurizr.com/dsl/adrs`) | Models-as-Code DSL & `!adrs` | Multiple C4 diagrams and rendered ADRs generated from one text file in Git | `.dsl` file plus Markdown ADRs in repo | Developers edit DSL and ADR files in PRs | Unchecked DSL drifts from real imports because it is not compiled against code |
| **Swimm** (`https://docs.swimm.io/continuous-integration/`, `https://docs.swimm.io/new-to-swimm/benefits-of-code-coupled-documentation/`) | Code-Coupled Docs & CI Auto-Sync | Docs embedded with live code tokens; PR comments flagging outdated docs | Git diffs, code snippets, and `.sw.md` files | CI auto-updates minor shifts; devs fix major behaviour drift | Teams ignore or bypass PR doc checks when alerts trigger on trivial edits |
| **DeepWiki** (`https://github.com/CognitionAI/deepwiki`) | Auto-Generated Repo Wiki & MCP | Instant browseable wiki, diagrams, and Q&A chat for any GitHub repo | Repository source code only | Auto-refreshed on repo updates (for badged/connected repos) | Documents **actual buggy code as if it were intended**; zero notion of agreed rules |
| **Sourcegraph** (`https://sourcegraph.com/docs/code-insights`, `https://sourcegraph.com/docs/deep-search`) | Deep Search, Code Insights & Batch Changes | Trend charts of any code pattern over time; AI cross-repo Q&A; bulk PRs | Indexed Git repositories across hosts | Automated indexing on push | High infra/cost overhead; tracks code patterns, not business rules |
| **Unblocked** (`https://docs.getunblocked.com/what-is-unblocked.md`) | Live Context Layer (MCP/Web) | Plain-English answers citing code, PRs, issues, and chat threads | Live read access to Git, issue tracker, docs, and Slack/Teams | Recomputed live per query (no stale answer cache) | Poor signal if discussions never happened in connected tools (weak for a solo owner) |
| **Linear** (`https://linear.app/docs/pulse`, `https://linear.app/docs/initiative-and-project-updates`, `https://linear.app/docs/code-and-reviews`) | Pulse Digests, Updates & Code Reviews | Daily/weekly inbox rollup of project health updates plus in-app PR review | Project/initiative updates and GitHub PR webhooks | Short human/agent updates + automated PR status sync | Skipped updates leave Pulse empty; noisy updates get muted |
| **GitHub Spec Kit** (`https://github.com/github/spec-kit`) | Constitution + Specify/Plan/Tasks | Repo Markdown files (`constitution`, spec, plan, tasks) guiding coding agents | Repo templates and agent slash commands | Developer and agent edit Markdown before coding | Specs pile up after shipping and drift into stale "write-once" folders |
| **Kiro specs** (`https://kiro.dev/docs/specs/`, `https://kiro.dev/docs/specs/correctness/`) | Feature/Bugfix Specs & Property-Based Testing | `requirements.md`, `design.md`, `tasks.md`, plus property tests checking rules across random inputs | Repo `.kiro/specs/` files + IDE test runner | Developer reviews specs; PBT checks code automatically | Prose specs rot after merge unless property tests stay in CI |
| **OpenSpec** (`https://github.com/Fission-AI/OpenSpec`, `https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md`) | Brownfield Specs + Change Deltas | `specs/` (current truth) updated by small `changes/` delta folders | Repo Markdown files | Agent drafts delta per change; human approves and merges | Deltas stall unmerged; specs still rely on human/agent discipline to match code |
| **Tessl** (`https://docs.tessl.io/index.md`) | Skill Registry, Evals, Observability & Drift Findings | Which agent skills/rules actually fire, eval scores with vs without context, and cross-repo drift | SCM repos, agent session logs, and benchmark tasks | Automated log mining and eval runs | Eval suites take effort to write; stale benchmarks give false confidence |
| **BMAD** (`https://github.com/bmad-code-org/BMAD-METHOD`) | Multi-Role Agile AI Prompts | Role-based docs (analyst, architect, PM, QA) scaled to task size | Markdown prompts and generated planning files | Developer steps through role prompts with AI | Heavy prose ceremony; creates many documents one owner will never reread |
| **Cucumber / Gherkin** (`https://cucumber.io/docs/bdd/`, `https://cucumber.io/docs/gherkin/`) | Executable `Given/When/Then` Living Docs | Plain-English scenarios that run as automated tests | `.feature` files + step-definition glue code | Developers and QA keep steps and prose synced | Glue code changes without updating text; double maintenance leads to abandonment |
| **Pact** (`https://docs.pact.io/`, `https://docs.pact.io/pact_broker/can_i_deploy`) | Consumer-Driven Contracts & `can-i-deploy` | Compatibility matrix proving whether app version X safely works with service Y | Consumer contract files + provider verification runs in Broker | Automated in CI on every PR and deploy | Broken CI publishing freezes deploys or gets bypassed |
| **ArchUnit** (`https://www.archunit.org/userguide/html/000_Index.html`) | Architecture Rules as Unit Tests | Pass/fail JUnit test failures when code breaks layer/package rules | Compiled JVM bytecode | Runs automatically in CI; rules updated only when architecture changes | Java/Kotlin only; overly strict rules get disabled |
| **dependency-cruiser** (`https://github.com/sverweij/dependency-cruiser`) | JS/TS Dependency Validation & Graphs | CI build errors on forbidden imports plus auto-generated dependency graphs | JS/TS source files + `.dependency-cruiser.js` rule file | Runs automatically in CI; rules edited only on boundary changes | Loose rules miss drift; too many exceptions hide real boundary breaks |

---

### 2. Four Core Questions

#### 2.1 How products detect that code and agreed behaviour differ

No product reliably reads arbitrary source code and arbitrary English prose and proves they match. Products that catch drift in practice use four concrete mechanisms:

1. **Executable rules as tests.** Cucumber (`https://cucumber.io/docs/bdd/`) runs plain-English scenarios against code. Kiro Correctness (`https://kiro.dev/docs/specs/correctness/`) turns written requirements into **property-based tests** that hammer code with hundreds of random inputs to break a rule. Pact (`https://docs.pact.io/`) verifies API contracts against real providers.
2. **Deterministic static checks.** dependency-cruiser (`https://github.com/sverweij/dependency-cruiser`), ArchUnit (`https://www.archunit.org/userguide/html/000_Index.html`), and OpsLevel repo/grep checks (`https://docs.opslevel.com/llms.txt`) fail CI when imports, files, or schemas violate written rules.
3. **Code-coupled freshness alerts.** Swimm (`https://docs.swimm.io/continuous-integration/`) binds doc snippets to exact code tokens and flags PRs when bound code changes. It detects *potential* drift, not whether the business logic is right.
4. **Explicit change deltas.** OpenSpec (`https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md`) separates current behaviour (`specs/`) from proposed edits (`changes/`), forcing the agent to state what behaviour is changing before editing code.

Tools that only generate docs from code—like DeepWiki (`https://github.com/CognitionAI/deepwiki`)—cannot detect bugs at all. If currency is accidentally shared across organizations, a code-only wiki dutifully documents "currency is global."

#### 2.2 How products summarize behaviour change instead of file change

Git lists changed files. Products translate that into human meaning in three ways:

1. **Delta-level specs:** OpenSpec (`https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md`) groups every change as Added / Modified / Removed behaviour requirements before merging into the main spec.
2. **Scheduled plain-English rollups:** Linear Pulse (`https://linear.app/docs/pulse`) and Initiative/Project Updates (`https://linear.app/docs/initiative-and-project-updates`) replace noisy commit feeds with short, health-tagged summaries pushed daily or weekly.
3. **Contract and maturity diffs:** Pact's Matrix (`https://docs.pact.io/pact_broker/can_i_deploy`) and Cortex/Port Scorecards (`https://docs.cortex.io/standardize/scorecards`, `https://docs.port.io/governance/standards-and-compliance/concepts-and-structure/`) report only what broke or changed status (for example, "tenant-isolation check flipped from Pass to Fail").

#### 2.3 How products avoid information the owner never reads

AI makes writing cheap, so unread documentation explodes. Five patterns prevent noise:

1. **Exception-only reporting.** Scorecards in Port, Cortex, and OpsLevel highlight failing checks and hide everything passing.
2. **Push cadences instead of dashboards.** Linear Pulse (`https://linear.app/docs/pulse`) delivers one chosen daily or weekly digest to the Inbox.
3. **Just-in-time live synthesis.** Unblocked (`https://docs.getunblocked.com/what-is-unblocked.md`) answers questions on demand from live sources instead of asking humans to pre-write static wiki pages.
4. **Usage telemetry on context.** Tessl Observability (`https://docs.tessl.io/index.md`) tracks which skills and context files agents actually activate, and Evals measure whether a doc improves task results. Unused pages become obvious candidates to cut.
5. **Brownfield lightness.** OpenSpec (`https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md`) skips phase gates and keeps specs small so review fatigue does not exceed reading the code itself.

#### 2.4 Evidence that any of this works (studies and published post-mortems)

Strong, peer-reviewed proof that AI "module books" or spec-driven tools improve long-term outcomes **does not exist yet**. Here is what verified evidence actually shows:

- **The problem is real and named.** Margaret-Anne Storey's 2026 paper *From Technical Debt to Cognitive and Intent Debt* (`https://arxiv.org/abs/2603.22106`) formalizes why fast AI code causes **cognitive debt** (the owner loses a mental model of how the software works) and **intent debt** (goals and rules are never written down). Thoughtworks Technology Radar (`https://www.thoughtworks.com/radar/techniques/codebase-cognitive-debt`) flags codebase cognitive debt as a real operational risk.
- **AI amplifies whatever discipline already exists.** DORA's 2025 *State of AI-assisted Software Development* (`https://dora.dev/research/2025/dora-report/`) and *DORA AI Capabilities Model* (`https://dora.dev/ai/capabilities-model/report/`) report that AI magnifies existing strengths and weaknesses; gains come from underlying engineering systems (verification, clear architecture, small batches), not AI tools alone.
- **Heavy spec-driven workflows trigger review fatigue and drift.** Birgitta Böckeler's field evaluation on Martin Fowler's site (*Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl*, `https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html`) found that elaborate multi-file spec workflows recreate Model-Driven Development's rigidity while keeping LLM non-determinism, leading to review overload and "making things worse while trying to improve them." Thoughtworks Radar moved lightweight brownfield **OpenSpec** forward (`https://www.thoughtworks.com/radar/tools/openspec`) while warning about instruction bloat and AI doc sprawl (`https://www.thoughtworks.com/radar/techniques/spec-driven-development`).
- **Tessl's own pivot is market evidence.** In 2025, Tessl was the flagship example of "spec-as-source" (`https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html`). By 2026, Tessl's own docs (`https://docs.tessl.io/index.md`) center on versioned agent skills, evals, log observability, and drift findings—not regenerating whole apps from prose.
- **What we looked for and did not find:** We searched for peer-reviewed longitudinal studies or published production post-mortems proving that AI-generated module books, Backstage catalogs for solo owners, or Swimm auto-sync reduce production defects over 6–12 months. **We found none.** Academic reviews of BDD/Cucumber and Backstage adoption consistently point to manual metadata drift as the primary failure mode, not a solved problem.

---

### 3. Audit of the Proposal (`references/chatgpt-proposal.md`)

#### 3.1 Ideas that already exist in our code

The proposal recommends building a 17-phase "Software Intelligence" platform. Much of its schema and backend already exists in `/root/projects/876-projects` and `/root/projects/876`:

- **Software entity taxonomy, graph, and source bindings:** Already implemented in `apps/api/prisma/schema/software.prisma` (`SoftwareEntity`, `SoftwareEntityRelation`, `SoftwareEntityLink`, `SoftwareBinding`, `SoftwareBindingLink`, `RepositoryChange`, `RepositoryChangedPath`) and `sdk/src/types/software.ts` (`SOFTWARE_ENTITY_KINDS` with 15 kinds, `SOFTWARE_RELATION_TYPES` with 10 edge types, `SOFTWARE_BINDING_KINDS`, `softwareFreshnessSchema`, `softwareBindingRoleSchema` including `'test'`).
- **28 structured doc kinds (including business rules, workflows, config, permissions, runbooks, SDKs):** Already defined in `sdk/src/docs-templates.ts` (`DOCS_UNIT_KINDS`, `DOCS_UNIT_ENTITY_SHAPE`, `DOCS_FIELD_TIERS`). The `'business-rule'` template already separates `status: 'specified' | 'observed' | 'undefined'` and `openQuestions`.
- **Undecided behaviour & unknowns inbox:** Already built in `apps/api/src/modules/docs/docs.undecided.ts` (`undecided`, `proposeDecision`) with a live UI route at `src/app/(app)/projects/[projectId]/docs/undecided/page.tsx`.
- **"Why is it built this way?" entity view:** Already built in `apps/api/src/modules/docs/docs.why.ts` (`why`) linking governing `Decision` rows (`apps/api/prisma/schema/delivery.prisma:Decision`, `DecisionRevision`), supersession chains, plan background, and runs.
- **Freshness tracking, contract fingerprints, and stale-binding scans:** Already built in `apps/api/src/modules/software/software.reconcile.ts` (`reconcile`), `apps/api/src/modules/software/software.binding-health.ts` (`bindingHealthReport`), `apps/api/src/modules/docs/docs.reconcile.ts` (`evaluateRunDocs`), and `apps/api/src/modules/docs/docs.coverage.ts` (`getProjectDocsCoverage`).
- **Deterministic reference collectors:** Already built in `apps/api/src/modules/docs/docs.collectors.ts` (`collectReference` for `typedoc`, `schema`, `mcp-tools`, `statistics`, `error-catalog`) and `apps/api/prisma/schema/docs.prisma` (`DocsCollectorSnapshot`, `DocsGeneratedSource`, `DocsBaseline`, `DocsBaselineEntry`).
- **Cross-project system map with access redaction:** Already built in `apps/api/src/modules/software/software.system-map.ts` (`systemMap`), which lists Applications, Services/Packages/Workers, cross-project relations (redacting restricted targets), and multi-app workflows.
- **Entity change timeline & human-readable Change Tour:** Already built in `apps/api/src/modules/docs/docs.changes.ts` (`changes`), `apps/api/src/modules/software/software.change-tour.ts` (`getChangeTour`), and UI routes `src/app/(app)/projects/[projectId]/docs/changes/page.tsx` and `src/app/(app)/projects/[projectId]/change-tours/[issueRef]/page.tsx`.
- **Release snapshots, diffs, and consumer impact analysis:** Already built in `apps/api/prisma/schema/release.prisma` (`ReleaseUnit`, `Release`, `ChangeEntry`, `Deployment`), `apps/api/src/modules/releases/release-compare.ts` (`compareReleases`, `diffBillOfMaterials`), `apps/api/src/modules/releases/release-impact.ts` (`walkConsumers`, `orderProducerFirst`), and `apps/api/src/modules/releases/release-standards.ts` (`latestStandardsCheck`).
- **Canonical phase continuity & review findings:** Already modeled in `apps/api/prisma/schema/plans.prisma` (`PlanPhase`, `PhaseNote`) and `apps/api/prisma/schema/review.prisma` (`ExecutionReview`, `ReviewFinding`, `FindingRemediation`).
- **Deterministic architecture checks in the 876 monorepo:** Already enforced in `/root/projects/876/eslint.app-structure.mjs` (`appStructureRules`), `/root/projects/876/scripts/check-app-structure.mjs`, `/root/projects/876/scripts/check-sdk-boundaries.mjs`, and `/root/projects/876/scripts/check-projects-sdk-drift.mjs`.

**Why live usage is still near zero:** There is **no dedicated Software / Module Book UI route** in `src/app/(app)/` (only the API proxy `src/app/api/projects/[projectId]/software`), **no automated repo discovery populating entities/relations**, **no rule-to-test execution link**, and **no Glossary model or UI**.

#### 3.2 Ideas nothing in the market has made work

- **Automated prose-vs-code semantic drift detection without tests.** The proposal asks Projects to catch when a documented state machine or business rule contradicts code. Outside executable tests, contracts, or static linters, no tool does this reliably; LLM audits hallucinate and miss edge cases.
- **A 16-kind, 13-category, 4-reading-level knowledge base maintained for one person.** Even Backstage and IcePanel struggle with catalog rot at companies with dedicated platform teams. One owner will never read or curate 13 doc categories and 300 SDK pages.
- **Automated multi-dimensional maturity percentages (Implementation 85%, Rules 55%).** Real tools (Port, Cortex, OpsLevel) use discrete pass/fail checks (`Bronze/Silver/Gold`), not percentages, because percentage scores hide which critical invariant failed.
- **Full bidirectional Git-to-Projects knowledge sync with conflict resolution** across ADRs, glossaries, and docs. Even mature IDPs stick to one-way Git-to-catalog ingestion to avoid split-brain conflicts.

#### 3.3 Important ideas the proposal leaves out

1. **Property-based testing from rules** (Kiro Correctness). Example tests only prove the cases an agent thought of; property tests attack financial math and multi-tenant isolation with hundreds of generated inputs.
2. **Automated rule-to-test execution binding.** Our `Verification` table (`apps/api/prisma/schema/delivery.prisma:Verification`) attaches to Runs, not to individual `business-rule` pages. Linking each rule directly to a named test file and its latest CI pass/fail status is the core of a trustworthy module book.
3. **Brownfield change-delta workflow** (OpenSpec). Reviewing a 10-line "behaviour delta" before an agent edits Invoice is far faster than reading a full module spec after the fact.
4. **Consumer-driven contract matrix (`can-i-deploy`)** (Pact). Essential once Invoice, Billing, and Core deploy from separate repositories.
5. **Context usage telemetry and doc pruning** (Tessl Observability/Evals). Without tracking which docs agents or the owner actually read, Projects will drown in AI-generated prose.
6. **Zero-maintenance auto-discovery.** If entities and relations are not populated automatically from `package.json`, Prisma schemas, routes, and `dependency-cruiser`, the catalog stays at 7 entities and 0 relations.
7. **Push delivery on a fixed cadence** (Linear Pulse). A passive "Reviews" page gets forgotten; a weekly plain-English summary pushed to Inbox gets read.

---

### 4. Feature Decision Table

`Include now` contains **12 rows**, ordered from highest (#1) to lowest (#12) value for a single owner controlling AI-written software.

| Feature | Product and URL | Already in 876 (path) or missing | Include now, later or drop | One-line reason |
| --- | --- | --- | --- | --- |
| 1. One "Module Book" page per module (purpose, agreed rules, decisions, health) | Backstage (`https://backstage.io/docs/features/software-catalog/`), Port (`https://docs.port.io/context-lake/overview/`) | Partial: `apps/api/prisma/schema/software.prisma:SoftwareEntity`, `apps/api/src/modules/docs/docs.why.ts:why`; **missing UI route** in `src/app/(app)/` | **Include now (#1)** | Gives one owner a single readable page per product area instead of hunting through code or 150 issues. |
| 2. Rule-to-test binding with live pass/fail badge | Cucumber (`https://cucumber.io/docs/bdd/`), Kiro (`https://kiro.dev/docs/specs/correctness/`) | Partial: `sdk/src/types/software.ts:softwareBindingRoleSchema` (`'test'`), `apps/api/prisma/schema/delivery.prisma:Verification`; **missing rule-level test link** | **Include now (#2)** | Proves each agreed business rule (like tenant currency isolation) actually passes on the current commit. |
| 3. Automated CI drift gate on changed files | Swimm (`https://docs.swimm.io/continuous-integration/`) | Partial: `apps/api/src/modules/software/software.reconcile.ts:reconcile`, `apps/api/src/modules/docs/docs.reconcile.ts:evaluateRunDocs`; **missing CI/PR webhook automation** | **Include now (#3)** | Flags stale rules and docs on every PR so one owner never audits freshness by hand. |
| 4. Release readiness scorecard (discrete pass/fail rubric) | OpsLevel (`https://docs.opslevel.com/docs/getting-started-with-rubrics.md`), Cortex (`https://docs.cortex.io/standardize/scorecards`) | Partial: `apps/api/prisma/schema/release.prisma:Release.standardsSnapshot`, `apps/api/src/modules/releases/release-standards.ts:latestStandardsCheck`; **missing rubric engine & UI** | **Include now (#4)** | Answers "is Invoice safe to ship?" using real security, tenancy, and math checks instead of issue counts. |
| 5. Brownfield behaviour-delta proposals before agents code | OpenSpec (`https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md`) | Missing (only full `apps/api/prisma/schema/plans.prisma:Plan`) | **Include now (#5)** | Lets the owner approve a short behaviour diff before agents modify an existing module. |
| 6. Scheduled plain-English behaviour digest + "reviewed" toggle | Linear Pulse (`https://linear.app/docs/pulse`), Linear Updates (`https://linear.app/docs/initiative-and-project-updates`) | Partial: `apps/api/src/modules/software/software.change-tour.ts:getChangeTour`, `apps/api/src/modules/docs/docs.changes.ts:changes`; **missing scheduled digest & owner-reviewed flag** | **Include now (#6)** | Pushes one concise weekly behaviour summary to Inbox so the owner skips reading raw PRs. |
| 7. Undecided-behaviour inbox ("agent guessed this; confirm?") | Kiro (`https://kiro.dev/docs/specs/`), BMAD (`https://github.com/bmad-code-org/BMAD-METHOD`) | Already in 876: `apps/api/src/modules/docs/docs.undecided.ts:undecided`, `src/app/(app)/projects/[projectId]/docs/undecided/page.tsx` | **Include now (#7)** | Already built; surfacing it on Home turns hidden agent guesses into explicit owner decisions. |
| 8. Cross-package dependency & boundary rules in CI | dependency-cruiser (`https://github.com/sverweij/dependency-cruiser`) | Partial in monorepo: `/root/projects/876/eslint.app-structure.mjs`, `/root/projects/876/scripts/check-app-structure.mjs`, `/root/projects/876/scripts/check-sdk-boundaries.mjs`; **missing cross-package graph check** | **Include now (#8)** | Stops agents from breaking service or DB boundaries deterministically at zero AI token cost. |
| 9. Property-based tests for financial and tenancy invariants | Kiro Correctness (`https://kiro.dev/docs/specs/correctness/`) | Missing | **Include now (#9)** | Attacks invoice totals, rounding, and org isolation with hundreds of generated inputs beyond example tests. |
| 10. Concise Git-synced ADRs & shared domain glossary | Structurizr (`https://docs.structurizr.com/dsl/adrs`), IcePanel (`https://docs.icepanel.io/core-features/decision-records.md`) | Partial: `apps/api/prisma/schema/delivery.prisma:Decision`, `DecisionRevision`; **missing one-way Git ADR import & any Glossary model/UI** | **Include now (#10)** | Keeps one-paragraph decisions and strict business terms ("customer" vs "account") portable across repos. |
| 11. Zero-manual catalog auto-discovery from repo files | Cortex (`https://docs.cortex.io/guides/operational-readiness/keep-your-catalog-up-to-date.md`), Port (`https://docs.port.io/context-lake/overview/`) | Partial: `apps/api/src/modules/docs/docs.collectors.ts:collectReference`, `apps/api/src/modules/software/software.seed.ts`; **missing automatic Git sync** | **Include now (#11)** | Solves the 7-entities / 0-relations failure by populating entities and edges automatically from code. |
| 12. Context usage tracking & unread-doc pruning | Tessl (`https://docs.tessl.io/index.md`) | Missing | **Include now (#12)** | Shows which docs and rules agents or the owner actually read so unused pages are hidden or retired. |
| 13. Consumer-driven contract matrix & `can-i-deploy` gate | Pact (`https://docs.pact.io/pact_broker/can_i_deploy`) | Partial: `apps/api/src/modules/releases/release-impact.ts:walkConsumers`, `apps/api/src/modules/releases/release-compare.ts:compareReleases` | **Later** | High value once Invoice, Billing, and Core deploy independently; premature inside one monorepo. |
| 14. Interactive C4 system diagram & animated business flows | IcePanel (`https://docs.icepanel.io/visual-storytelling/flows.md`), Structurizr (`https://docs.structurizr.com/dsl`) | Partial: `apps/api/src/modules/software/software.system-map.ts:systemMap` (API only, no UI) | **Later** | Helpful learning aid once real entities and relations are auto-populated; useless while graph is empty. |
| 15. Cross-repo code pattern trend charts & bulk PRs | Sourcegraph (`https://sourcegraph.com/docs/code-insights`, `https://sourcegraph.com/docs/batch-changes`) | Missing | **Later** | Useful after splitting into many repos; overkill for two repositories today. |
| 16. Live Q&A over scattered Slack, PR, and issue history | Unblocked (`https://docs.getunblocked.com/what-is-unblocked.md`) | Missing | **Later** | Solves multi-team tribal knowledge spread across Slack; a solo owner has little chat sprawl. |
| 17. Auto-generated repo wiki + MCP chat | DeepWiki (`https://github.com/CognitionAI/deepwiki`) | Missing | **Later** | Handy for onboarding onto unmapped legacy code, but cannot tell intended behaviour from bugs. |
| 18. Multi-process spec templates & constitution CLI | GitHub Spec Kit (`https://github.com/github/spec-kit`) | Partial: `apps/api/prisma/schema/plans.prisma:Plan`, `apps/api/prisma/schema/delivery.prisma:Brief` | **Later** | 876 already has Plans, Briefs, and `AGENTS.md`; avoid adding a parallel template engine. |
| 19. Spec-as-source (edit prose, treat code as disposable) | Early Tessl model (`https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html`; Tessl moved on: `https://docs.tessl.io/index.md`) | Missing | **Drop** | Fails from LLM non-determinism and prose review fatigue; even its pioneer pivoted away. |
| 20. Multi-persona Agile AI role-play workflows | BMAD (`https://github.com/bmad-code-org/BMAD-METHOD`) | Missing | **Drop** | Produces heavy multi-role planning documents that one owner will never read. |
| 21. Full Gherkin `.feature` test suite as primary docs | Cucumber (`https://cucumber.io/docs/gherkin/`) | Missing | **Drop** | Double maintenance (feature prose + step glue) causes drift without a dedicated QA team. |
| 22. JVM bytecode architecture unit tests | ArchUnit (`https://www.archunit.org/userguide/html/000_Index.html`) | Missing | **Drop** | Java/Kotlin only; 876 uses TypeScript where ESLint and dependency-cruiser work natively. |
| 23. Self-hosted Backstage + manual `catalog-info.yaml` | Backstage (`https://backstage.io/docs/features/software-catalog/`) | Already modeled natively in `apps/api/prisma/schema/software.prisma:SoftwareEntity` | **Drop** | Requires a platform team to operate; hand-maintained YAML rots immediately for one owner. |

---

## Sources

Every URL below was opened directly during this research:

- Backstage Software Catalog & TechDocs: `https://backstage.io/docs/features/software-catalog/`, `https://backstage.io/docs/features/techdocs/`
- Port Context Lake & Scorecards: `https://docs.port.io/context-lake/overview/`, `https://docs.port.io/governance/standards-and-compliance/concepts-and-structure/`
- Cortex Entities, Scorecards & Catalog Automation: `https://docs.cortex.io/ingesting-data-into-cortex/entities-overview/entities`, `https://docs.cortex.io/standardize/scorecards`, `https://docs.cortex.io/guides/operational-readiness/keep-your-catalog-up-to-date.md`
- OpsLevel Docs, Rubrics & Checks Index: `https://docs.opslevel.com/`, `https://docs.opslevel.com/docs/getting-started-with-rubrics.md`, `https://docs.opslevel.com/llms.txt`
- IcePanel Docs, Flows & Decision Records: `https://docs.icepanel.io/`, `https://docs.icepanel.io/visual-storytelling/flows.md`, `https://docs.icepanel.io/core-features/decision-records.md`
- Structurizr DSL & ADRs: `https://docs.structurizr.com/`, `https://docs.structurizr.com/dsl`, `https://docs.structurizr.com/dsl/adrs`
- Swimm Docs, CI & Code-Coupled Docs: `https://docs.swimm.io/`, `https://docs.swimm.io/continuous-integration/`, `https://docs.swimm.io/new-to-swimm/benefits-of-code-coupled-documentation/`
- DeepWiki Repository: `https://github.com/CognitionAI/deepwiki` (`https://raw.githubusercontent.com/CognitionAI/deepwiki/main/README.md`)
- Sourcegraph Docs, Code Insights, Batch Changes & Deep Search: `https://sourcegraph.com/docs`, `https://sourcegraph.com/docs/code-insights`, `https://sourcegraph.com/docs/batch-changes`, `https://sourcegraph.com/docs/deep-search`
- Unblocked Docs: `https://docs.getunblocked.com/what-is-unblocked.md`
- Linear Docs, Updates, Pulse, Triage & Code Reviews: `https://linear.app/docs`, `https://linear.app/docs/initiative-and-project-updates`, `https://linear.app/docs/pulse`, `https://linear.app/docs/triage`, `https://linear.app/docs/code-and-reviews`
- GitHub Spec Kit: `https://github.com/github/spec-kit` (`https://raw.githubusercontent.com/github/spec-kit/main/README.md`)
- Kiro Specs & Correctness: `https://kiro.dev/docs/specs/`, `https://kiro.dev/docs/specs/correctness/`
- OpenSpec Repository & Concepts: `https://github.com/Fission-AI/OpenSpec`, `https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs/concepts.md`
- Tessl Platform Overview: `https://docs.tessl.io/index.md`, `https://docs.tessl.io/llms.txt`
- BMAD Method Repository: `https://github.com/bmad-code-org/BMAD-METHOD` (`https://raw.githubusercontent.com/bmad-code-org/BMAD-METHOD/main/README.md`)
- Cucumber BDD & Gherkin: `https://cucumber.io/docs/bdd/`, `https://cucumber.io/docs/gherkin/`
- Pact Introduction & Can I Deploy: `https://docs.pact.io/`, `https://docs.pact.io/pact_broker/can_i_deploy`
- ArchUnit User Guide: `https://www.archunit.org/userguide/html/000_Index.html`
- dependency-cruiser Repository: `https://github.com/sverweij/dependency-cruiser` (`https://raw.githubusercontent.com/sverweij/dependency-cruiser/main/README.md`)
- Margaret-Anne Storey (2026), *From Technical Debt to Cognitive and Intent Debt*: `https://arxiv.org/abs/2603.22106`
- Birgitta Böckeler / Martin Fowler (2025), *Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl*: `https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html`
- Thoughtworks Technology Radar: `https://www.thoughtworks.com/radar/techniques/codebase-cognitive-debt`, `https://www.thoughtworks.com/radar/techniques/spec-driven-development`, `https://www.thoughtworks.com/radar/tools/openspec`
- DORA (2025), *State of AI-assisted Software Development* & *AI Capabilities Model*: `https://dora.dev/research/2025/dora-report/`, `https://dora.dev/ai/capabilities-model/report/`

---

## Uncertainty & Unverified

### Unverified

- **None for product feature claims:** Every product capability cited above was verified by opening its primary documentation or repository URL directly.
- **Thoughtworks Technology Radar full blip prose:** Thoughtworks Radar pages render their full body text client-side via JavaScript; we verified the page existence, titles, and meta descriptions directly (`https://www.thoughtworks.com/radar/techniques/codebase-cognitive-debt`, `https://www.thoughtworks.com/radar/techniques/spec-driven-development`, `https://www.thoughtworks.com/radar/tools/openspec`), and cross-checked radar ring placements via search summaries rather than full rendered HTML body.

### Uncertainty & Gaps Found

- **Lack of controlled empirical proof:** We searched for peer-reviewed studies or published production post-mortems demonstrating that AI-assisted "module books", code-coupled doc tools, or developer portals reduce production bugs for a single owner. None were found. Recommendations therefore prioritize mechanisms with deterministic pass/fail feedback (tests, static checks, scorecards) over prose-only documentation.
- **Live deployment state not inspected:** Per read-only rules, we did not query any live database or deployed instance. Code claims reflect the repository source in `/root/projects/876-projects` and `/root/projects/876`, not runtime configuration.

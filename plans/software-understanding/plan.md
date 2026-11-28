# One owner can understand, steer and safely release software that agents write

Goal: The owner can understand and steer what agents build
Issue: PROJ-132 · Linked plan: `plans/projects-database-foundations/` · Proposal judged: `references/chatgpt-proposal.md`
First application: 876 Invoice. Projects Cloud first; shared code changes in 876-projects and reaches Cloud through the pin.

## 1. What this delivers

1. **A module book** for each Invoice module: what was agreed, what the code does, what is proven, and what the owner has reviewed, kept apart so a bug is never documented as a rule.
2. **A daily review**: behaviour changes in plain words and at most five questions, riskiest first, each with a recommended answer.
3. **Short decisions and a glossary** that live in Git with the code and are readable in Projects.
4. **One Brief per phase**, editable, with notes; every attempt keeps the revision it was given.
5. **API and SDK references** that read like Stripe's, generated from contracts that finally contain words and examples.
6. **People**: invitations, guests, and private projects that stay private in search, docs and agent context.

## 2. Verified current state (2026-11-24)

| Area | State | Evidence |
|---|---|---|
| Docs reader | Built: Markdoc, 28 tags, 28 page kinds, 12 sets, continuous reading, code panel | `src/features/docs/`, `sdk/src/docs-markdoc/schema.ts`, `sdk/src/docs-templates.ts` |
| Docs content | 41 pages: INV 39, PROJ 2; 17 projects none; 10 titles are file paths | hostbox |
| Hidden projects | A project without pages is left out of the docs hub | `src/features/docs/components/docs-project-block.tsx:171`, `docs-hub-data.tsx:33` |
| Refused pages | `docs.write` returns a database error instead of findings | PROJ-130 |
| Software graph | 7 entities, 0 relations, 0 releases, 4 verifications | hostbox |
| Decisions | 16; none list alternatives; 9 accepted average 19 characters of context | hostbox, PROJ-133 |
| Briefs | 154; 15 were linked as successors when measured; editing a Brief that ran is a conflict | hostbox, `delivery.plan-import.ts:1433`, PROJ-121 |
| Notes | 16 phase notes, all automatic checkpoints | hostbox |
| Billing contract | 20,826 property entries, 3 described; 729 operations, 133 described, 82 placeholder summaries, 0 examples | `apps/billing-api/contracts/v1/openapi.json`, BILL-1 |
| Earlier pages | 230 in the monorepo at `187b7d69b`, 123 at 876-projects `5a44516c^`; some miss the current standard | git |
| Access | Core has invitations; no invite screen found in Projects; no code found that uses project membership to restrict reading | `apps/api/src/modules/organizations/invitations.service.ts` (monorepo), PROJ-103 |
| Reusable parts | Undecided list, why view, changes, change tours, structural seed, system map exist; no module page, no rule-to-test result, no glossary | `apps/api/src/modules/docs/docs.{undecided,why,changes}.ts`, `software/software.{change-tour,seed,system-map}.ts` |
| Workers | Memory overload killed the daemon and all its workers on 2026-11-23 | PROJ-111, PROJ-112 |

## 3. Decisions

| ID | Decision |
|---|---|
| D01 | Content before polish |
| D02 | Agreed, observed, verified and reviewed are separate facts |
| D03 | Extend the software model; add tables only for what it cannot hold |
| D04 | Decisions and glossaries live in Git and are copied one way |
| D05 | Decisions are short and say why |
| D06 | One Brief per phase |
| D07 | Descriptions are written in the code schemas |
| D08 | References are generated; examples are real |
| D09 | Earlier pages are sources, not finished pages |
| D10 | Community, Cloud and Projects are one project |
| D11 | Members see every project that is not private |
| D12 | At most five questions a day |
| D13 | The database sweep follows the new tables |
| D14 | What is left out |
| D15 | A rule has one home |
| D16 | The software catalog fills itself from code |

## 4. Phases

| Phase | Outcome | Needs | Worker |
|---|---|---|---|
| 1 | Workers survive, queue and report correctly | — | Sonnet high |
| 2 | Documentation publishes, and every project shows in the docs hub | — | Neon xhigh |
| 3 | Projects can store agreed behaviour, settings, lifecycles, examples, terms and Brief revisions | database plan phase 1 | Sonnet high |
| 4 | Decisions and glossaries are written in Git and readable in Projects | 3 | Sonnet high |
| 5 | Each phase has one Brief with revisions and notes | 3 | Sonnet high |
| 6 | Every module has a page the owner can read and correct | 3 | Sonnet high |
| 7 | Quotes and invoices have agreed, tested rules | 6 | Neon xhigh drafts; Sonnet high tests; owner answers |
| 8 | The owner gets a daily review | 6 | Sonnet high |
| 9 | Every public Invoice field and operation has a description and an example | — (monorepo) | Sonnet high for the mechanism; Neon xhigh for the words |
| 10 | The Invoice API and SDK references read like Stripe's | 2, 9 | Sonnet high; Neon xhigh rewrites |
| 11 | People can be invited and given projects | 3 | Sonnet high |
| 12 | Every Invoice module has a book and release evidence | 7, 8 | Neon xhigh drafts; Sonnet high |
| 13 | The work is documented, deployed once and finalized | all | Neon xhigh; orchestrator |

Usable results arrive at 2 (docs visible), 4 (glossary and decisions), 7 (first module book), 8 (daily review), 10 (references). The database plan's phases 3 to 6 run beside phases 4 to 11, one schema worker at a time.

## 5. Data contract (Phase 3)

Conventions: `prefix_` + UUIDv7; `tenant_id` required; `@@unique([tenantId, id])`; composite tenant foreign keys; BigInt Unix seconds; CHECK on every state; lists in one exported Zod enum.

**Extended**

| Model | Change |
|---|---|
| `SoftwareEntity` | kinds `system`, `capability`, `setting`, `lifecycle`; `slug` for readable addresses. No percentages are stored |
| `SoftwareEntityRelation` | types `contains`, `implements`, `configures`, `authorizes`, `triggers`, `handles`, `verifies`, `documents`, `replaces`; `confidence` (`confirmed`, `inferred`); `project_id` may differ between ends |
| `SoftwareBindingLink` | owner type `statement`, `example`, `transition`; role `implements`, `enforces`, `tests` (existing freshness fields do the staleness work) |
| `Verification` | subject type `statement`, `example` |
| `Decision` | `body_markdown` replaces context, decision, rationale and verification text; `category` (`architecture`, `domain`, `product`, `operations`, `implementation`); `adr_number`; alternatives and consequences stay optional |
| `Brief` | `run_id` optional, one of run or phase required; `current_revision`; partial unique index: one Brief without a parent per phase. `predecessor_brief_id`, `lineage_kind`, `continuation_reason`, status `superseded` removed |
| `Execution` | `brief_revision_id` |
| `PhaseNote` | `brief_id` optional, `phase_id` optional, one required; kinds `checkpoint`, `progress`, `blocker`, `clarification`, `scope-change`, `continuation` |
| `Project` | `visibility` (`organization`, `private`) |
| `ProjectMember` | gains `tenant_id` and role `editor`; `ProjectCollaborator` merges into it in Phase 11 |

**New**

| Table | Fields beyond the conventions |
|---|---|
| `projects_software_statements` | entity, key, kind (`rule`, `invariant`, `default`, `permission`, `failure`, `limitation`, `risk`, `criterion`, `unknown`), title, statement, why, scope (`platform`, `organization`, `user`, `customer`, `record`), intent (`undecided`, `proposed`, `agreed`, `rejected`, `retired`), observed (`unknown`, `matches`, `differs`, `absent`), observed text and commit, risk (`low` to `critical`), question, recommended answer, answered by and at, reviewed by and at, decision, issue, revision |
| `projects_brief_revisions` | Brief, revision, title, objective, body, scope and forbidden paths, snapshot, note, author |
| `projects_software_statement_revisions` | statement, revision, full previous content, author, note |
| `projects_software_examples` | statement or entity, title, given, when, then, input and expected JSON, confirmed by and at |
| `projects_software_settings` | one per `setting` entity: scope, value type, default, allowed values, owning service, storage location, precedence, read and change permission, effect on existing records (`none`, `new-only`, `all`). Definitions only, never customer values |
| `projects_lifecycle_states`, `projects_lifecycle_transitions` | states: key, label, meaning, terminal, derived. Transitions: from, to, trigger, guard, permission, effects, allowed |
| `projects_behaviour_changes` | project, entity, statement, category (`added`, `changed`, `fixed`, `removed`), plain summary, before, after, risk, pull request, commit, issue, needs review, reviewed by and at, surprised |
| `projects_glossary_terms`, `projects_glossary_term_revisions` | project or shared, context, term, definition, words to avoid, status, source |
| `projects_knowledge_sources` | repository, path, kind (`adr`, `glossary`, `glossary-map`), record, content hash, commit, state (`current`, `changed`, `missing`, `conflict`), last seen |
| `projects_walkthroughs`, `projects_walkthrough_steps` | entity, title, demo organization note; steps: instruction, expected, attachment |
| `projects_docs_page_reads` | page, user, day, count |

**Derived, never stored**: verified (a passing test or verification newer than the statement's revision and its bound code), coverage counts ("8 of 11 rules have a test"), the question list (undecided statements), module health, readiness.

## 6. Rules of behaviour

- An agent may set `observed` and propose `intent`. Only a signed-in person sets `agreed`, `rejected` or `reviewed`; the server checks this.
- When `observed` is `differs`, the server requires a linked Issue. Nothing changes the agreed text to match the code.
- A recommended answer may be used as `proposed` so work continues; it is shown as not yet agreed.
- A changed bound file sets freshness; a stale proof stops counting as verified.
- Search, docs, exports, graph and MCP return only what the caller may read; a hidden project is not named.

## 7. Impact matrix

| Area | Status | Where |
|---|---|---|
| Database and migrations | affected | phase 3; linked plan |
| API, SDK, MCP, CLI | affected | 3 to 6, 8, 11; no new MCP tools, only new resources in the six |
| Web | affected | 2, 4 to 6, 8, 10, 11 |
| Phone layout | affected | 2, 6, 8, 10 |
| Permissions and tenancy | affected | 3, 11 |
| Core identity and invitations | reuse | Core owns invitations and membership |
| Billing contracts | affected | 9 |
| Invoice behaviour | n/a | books describe; defects become INV Issues |
| Notifications | affected | 8, existing inbox |
| Email | reuse | Core's invitation email |
| Search | affected | 4, 6, 11 |
| Agent guidance | affected | 4, 5, 13 |
| Data protection | affected | 3 (settings store definitions only), 11 |
| Analytics | affected | 8 (page reads) |
| Billing plans and entitlements | n/a | no commercial change |
| Mobile app | deferred | when the web pages settle; owner: owner |

## 8. Open Issues placed

| Issues | Place |
|---|---|
| PROJ-111, 112, 113, 114, 128, 131, 136, 138, 159 | Phase 1 |
| PROJ-130, 135, 137 | Phase 2 |
| PROJ-133 | Phase 4 |
| PROJ-121 | Phase 5, replaced by D06 |
| PROJ-97, 99, 103 | Phase 11 (103 has a branch in `/root/wt-proj103`; check it first) |
| PROJ-134 | database plan, phase 6 |
| BILL-1 | Phase 9 |
| Five INV defects filed from the survey on 2026-11-24 | fixed as INV work; their rules enter Phase 7 |
| PROJ-1, 105, 119, 129 | omitted by the owner (fleet, quota, resources) |
| PROJ-107, 108, 109, 115 to 118, 120 | separate reliability plan, after Phase 1 |
| PROJ-4, 59, 88, 98, 101, 124 | check, then close as shipped or duplicate |

## 9. Risks

| Risk | Answer |
|---|---|
| Information nobody reads | Page reads are counted; a kind unread for 60 days stops being generated |
| Agents agree with themselves | Only a person sets agreed or reviewed |
| Two schema workers collide | One at a time across both plans |
| Memory on hz-main | Phase 1 first; two light workers until it ships |
| Neon reopens late | Nothing waits for it except the archive |
| This delays Invoice | Phase 7 tests are Invoice tests; stop after Phase 8 if the owner wants Invoice first |

## 10. Resume

Read `runbook.md`, then this file, then the next phase's Brief. Research is in `research/`; a phase marked "research applied" has its findings written in its Brief.

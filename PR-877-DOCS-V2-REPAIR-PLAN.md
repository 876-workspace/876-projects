# PR #877 — Consolidated Docs v2 repair plan and implementation handoff

**Status:** resumed with user authorization on October 18, 2026. The prior
uncommitted continuation was verified and committed (see §7). Remaining A–O
items are in progress; each recorded checkbox reflects observed state.

**Superseding directive October 18, 2026:** the user issued the
**Clean-Break Docs v2 Architecture directive** (no legacy or backwards
compatibility), which takes precedence over everything below and over all
earlier PR #877 documents. Its binding choices: canonical `planId`/`planRevisionId`
only (old identifiers rejected, never aliased); no compatibility routes,
redirects or dual reads/writes; Plans/Reports/Handoffs/Change Tours are not Docs
(`Change Tours` move off the `/docs` product surface); Wiki and the Software
product are fully removed with no future `docs_wiki_contract_release`; Maintain
requires `docs.maintain` with no `projects.edit` fallback; temporary
migration/extraction machinery is deleted once the canonical schema is
established; migration history applied only to this unmerged branch may be
cleaned up for a substantially cleaner final sequence, but never rewritten where
already applied to a shared environment, and shared data is not destructively
operated on except through authorized migration execution at merge time.
The progressive Docs engine, Plans domain, Docs Maintain, home/IA, engine
correctness and regression coverage from this plan remain explicitly in scope.

This document consolidates the original implementation audit, the superseding
Docs v2 Refinement Spec, subsequent user instructions, and the actual implementation
checkpoint. It records intended fixes and detailed remaining work. It is a work
plan, not a software Docs page. Do not publish it through the Docs product.

This document supersedes the resume instructions and current-status statements
in `HANDOFF-PR-877-DOCS-V2.md`. That earlier file remains a historical checkpoint.
Implementation resumed under the user's clean-break directive and request to
finish the entire implementation. Remote CI remains excluded. Shared database
deployment, pushing and merging are not implied by local implementation.

## 1. Source requirements and precedence

Apply requirements in this order, with later instructions taking precedence:

1. Original **PR #877 Review — Implementation Audit, Architecture Corrections,
   and Revised Completion Plan**.
2. **PR #877 — Docs v2 Refinement Spec**, dated October 17, 2026.
3. User: **skip and proceed** after Projects tracking setup failed.
4. User: **skip CI and continue**.
5. User: **no legacy, no backwards compatibility**.
6. User: commit current progress, then continue.
7. User: pause, consolidate the requested fixes and the handoff into a Markdown
   plan, include everything left in detail, then stop.

### Effective scope decisions

- Keep the progressive Docs engine and repair its domain boundaries.
- Use dedicated Plans tables and repositories. Share pure functions only.
- Use `planId` throughout the current contract. Do not accept `planPageId`
  aliases or preserve obsolete wire contracts.
- Remove the separate Software product surface. Its useful diagnostics belong
  in Docs Maintain; SoftwareEntity remains an internal domain.
- Do not add old Wiki, Software or Plan-backed Docs URL redirects, compatibility
  routes, dual reads, dual writes, deprecated fields or legacy Plan fallbacks.
  This overrides the redirects and one-release compatibility window in the
  pasted specs.
- Do not undertake new legacy Wiki classification, human review, archival UI or
  a backwards-compatible migration rollout. Those requirements are superseded
  by the user's no-legacy instruction. Historical source-extraction work already
  in the branch is recorded below; it is not a reason to expand legacy scope.
- Do not treat no-legacy support as permission to execute destructive operations
  against shared data. No shared-data destruction has been performed.
- Remote CI triage, workflow repair and deployment investigations are skipped.
  Local regression tests requested in the spec remain relevant when work resumes.
- Versioned documentation trees are deferred. If released-product versions become
  necessary, prefer release snapshots over parallel navigation trees.
- Maintain requires `docs.maintain`; there is no transitional `projects.edit`
  authorization fallback.

## 2. High-level intended fix

Preserve the existing machinery for impact resolution, obligations, fingerprints,
drafts, reconciliation, generated references and publication. Give each content
domain its own identity, then make Docs a conventional software documentation
reader with a denser, permission-gated maintenance view.

The intended architecture is:

```text
Repository and machine-readable contracts
    -> SoftwareEntity internal software map
    -> Docs impact resolver
    -> Docs obligations
    -> docs_context
    -> docs_apply
    -> complete Docs draft revision
    -> development_reconcile
    -> merge
    -> post-merge authored promotion / generated reference publication
    -> published software Docs

Issue -> Plan -> PlanRevision -> Run -> Execution -> Report
                                |
                                +-> DocsRevision evidence
```

The second chain records intended work and execution. Linking these chains does
not make a Plan, Run, report, handoff or Change Tour a DocsPage.

### Required domain invariant

> Docs describe the software as it is. Plans describe intended work. Delivery
> records what happened. SoftwareEntity is the internal map behind Docs.

Allowed links:

- Run -> PlanRevision as a pinned work plan.
- Run -> DocsRevision as evidence.
- Plan -> SoftwareEntity as optional scope.
- DocsPage -> SoftwareEntity as the documented concept.
- DocsObligation -> Run as the work that incurred it.

Forbidden: Plan table foreign keys or repository joins to Docs tables, or the
reverse. Plans and Docs meet through work/evidence links on a Run.

## 3. What must remain intact

The audit identified substantial implementation worth preserving. These are
preservation requirements, not a claim that every path has received final review:

- Native DocsPage, DocsSection, DocsRevision and revision-section persistence.
- Stable page and section identities; draft and published state; aliases for
  legitimate Docs page renames, independent of retired product compatibility.
- Section ownership and the prohibition on agents overwriting generated sections.
- Small MCP surface: `docs_context` and `docs_apply`.
- `docs_apply` patch, attest, blocked and human-only waive operations.
- Tier 1 contract impact, Tier 2 source binding impact and advisory Tier 3 hints.
- Profile-specific required documentation sections.
- Bounded structural software seeding rather than speculative whole-repo prose.
- Fingerprints, verified source revisions and generator ownership.
- Authored draft-until-merge behavior.
- Evidence-based reconciliation rather than agent assertions of “Docs updated.”
- Post-merge conflict/debt handling without reverting a successful code merge.
- Coverage, progressive backfill, debt and shadow evaluation.
- Desktop tree/article/On-this-page reader, breadcrumbs, previous/next and mobile
  consumption paths.
- Live conceptual documentation as a content exemplar, after removing work-history
  prose and inline implementation evidence from normal reading.

## 4. High-level implementation order on resume

1. **Stabilize the current continuation.** Review and verify uncommitted changes;
   preserve the cleanly committed checkpoint.
2. **Close domain correctness gaps.** Finish canonical Plan contracts, storage and
   query boundaries, reader purity and content validation.
3. **Complete the Software-to-Docs move.** Audit every maintenance panel, its
   permission boundary, links and reader presentation.
4. **Finish engine correctness.** Server-observed scope refresh, full structural
   concurrency, generated publication retries, binding health and gating semantics.
5. **Finish the documentation product.** Intentional home, project-owned categories,
   bindings by category, source metadata, typed reference UI and search.
6. **Strengthen measurable quality.** Content contracts, shadow negative cases,
   work-narrative measurement and complete regression coverage.
7. **Review and integrate locally.** Format, lint, typecheck, inspect actual results,
   update this checklist and make focused authorized commits. Keep remote CI and
   legacy support excluded unless the user changes the scope.

The refinement originally allowed reader polish and typed rendering to follow the
correctness release. They remain listed here so none of the requested work is
lost, whether completed in this branch or explicitly scheduled later.

## 5. Detailed requested fixes and remaining todos

Checkbox meaning: `[x]` means implemented or observed at the recorded checkpoint;
`[ ]` means unfinished, unverified at the current head, or still requires review.
Passing tests from an earlier checkpoint do not prove later edits are green.

### A. Dedicated Plans domain and canonical contracts

**Intended fix:** Plan creation and revision history must never create or update
Docs pages, sections, revisions or publications.

- [x] Dedicated Plan, PlanRevision and PlanAssociation persistence exists under
      `apps/projects-api/src/modules/plans` and the Plans Prisma schema.
- [x] Plan lifecycle fields are absent from the modeled DocsPage and DocsRevision
      schemas; Plan repositories/services no longer live in the Docs module.
- [x] Plan revisions represent one complete Markdown/RichDoc body with revision
      number, authorship, summary, status and source reference.
- [x] Current Plan persistence does not borrow section versions, Docs publications
      or authored draft-until-merge machinery.
- [x] Run, Task and adoption pin contracts use `planId`; physical current columns
      use `plan_id` through a value-preserving rename migration.
- [x] Plan revision ownership is enforced by composite database foreign keys;
      a Run revision pin requires a Plan pin.
- [x] Remove old-field alias normalization, fallback reads and compatibility routes.
- [x] Add rejection tests for removed `planPageId` inputs.
- [x] Plans search includes revision body text, with text and kind predicates
      composed rather than one silently replacing the other.
- [ ] Audit every Plan-facing API, MCP schema, SDK type, URL builder, export,
      adoption path, artifact pin, Issue/Run/Task consumer and Live projection for the
      canonical Plan contract. Do not restore obsolete aliases to make tests pass.
      _(Oct 18: delivery/plans Prisma pins, delivery schemas, association targets
      and `resolvePlanRef` verified; remaining sweep is A4 below.)_
      _(Follow-up scan: `planPageId` remains only in explicit rejection tests and
      historical migrations/fixtures; no runtime API or SDK accepts it. Route
      `pageRef` is a scoped Plan locator, while payload pins use canonical IDs.)_
- [ ] Verify PlanAssociation supports only the intended Issue/Run/Milestone and
      optional software scope relationships, never a Docs content identity.
      _(Oct 18: association target allowlist verified in
      `plan-associations.repository.ts`; no Docs target, no Docs imports.)_
- [x] Verify immutable revision behavior and unique revision numbers under
      concurrent Plan updates, including current-revision pointer changes.
      _(Oct 18: added concurrent same-token regression test — one winner, one
      `projects/plan-revision-conflict`, revision numbers unique `[1,2,3]`,
      pointer advanced, loser leaves no partial row; plans-db suite 21/21 on the
      fully migrated `projects_test` chain.)_
- [ ] Verify Plan status/kind validation and tenant/project ownership across create,
      retrieve, update, search, adoption, associations and export. (Oct 18:
      Plan summary and pinned snapshot serializers now reject null/unknown stored
      status rather than normalizing it to `draft` or `active`; active Issue Plan
      filters no longer match a null-status row. A corruption regression passes;
      an invalid `draft` → `completed` transition is rejected without a revision;
      the end-to-end status/kind/ownership sweep remains open.)
- [x] Remove leftover Plan-specific comments/metadata semantics from Docs models
      where they describe a superseded ownership design. (Oct 18: removed the
      unused `DocsPageLink.metadata` column from the Prisma model and through a
      forward migration; Plan association metadata remains in the Plans table.)
- [x] Add or confirm negative persistence tests for Plan creation/update, report
      creation and handoff creation: zero corresponding Docs rows.
      _(Oct 18: added delivery `handoff` report integration test asserting zero
      DocsPage/DocsRevision/DocsSection rows tenant-scoped — enforced by the
      restored canonical chain; delivery reports suite 14/14 after repairing its
      admission/actor fixture drift.)_
- [x] Confirm a phrase present only in Plan text is found by Plans search and is
      absent from every Docs search source, navigation and previous/next result.
      _(Oct 18: added boundary test — Plans `list` q hits the revision body; the
      same phrase returns empty from searchDocs pages/aliasPages/entityPages/
      sourcePages/sections and never appears in reader navigation; a Docs-only
      phrase in turn misses Plans search.)_
- [ ] Review historical extraction and source-retention scripts already committed.
      Remove unnecessary legacy machinery from the active design where appropriate;
      do not add new legacy migration requirements or operate on shared data.
      _(Oct 18 decision: with the extraction performed and verified and the wiki
      final-removal migration restored, the scripts (`audit-docs-plan-extraction.ts`,
      `verify-docs-plan-extraction.ts`) and the `projects-wiki-contract-release.md`
      program doc describe cancelled machinery; disposition is deletion under
      clean-break §9/§11 — pending execution below.)_

### B. Four-layer Docs domain purity

**Intended fix:** Correct content identity must be enforced in storage, access,
module boundaries and agent behavior, rather than depending on every caller
remembering a document-class filter.

- [x] Dedicated tables separate Plans and Docs.
- [x] Database CHECK restricts Docs modes to documentation modes: overview,
      tutorial, how-to, reference, explanation, runbook and architecture.
- [x] Import lint prevents Plans and Docs from importing one another.
- [x] Direct Docs query lint protects Docs ownership outside the Docs module.
- [x] Move Delivery's direct Tier 1 obligation query behind the Docs entrypoint
      while preserving its transaction.
- [x] Guidance states the Plans/Reports/Docs invariant.
- [x] Start consolidating reader queries through `listReaderPages` and a shared
      reader predicate. Search title/entity/source lookups use the same listing.
- [x] Verify nested relative imports, package aliases and all supported import
      forms cannot bypass the intended Plans/Docs boundary. (Oct 18, 2026: added
      per-module `no-restricted-syntax` blocks — dynamic-import specifiers any
      path shape, destructured `docs*`/`plan*` delegates off the shared client —
      plus broadened the direct-query rule to `db` aliases and `**/${module}`
      bare alias patterns; flat-config ordering fixed so module blocks carry
      their whole selector set; domain-lint probes cover both directions
      14/14 green.)
- [x] Review repository query exceptions: operational Docs queries should remain
      in their owning repositories; other domains should use public module APIs.
      (Oct 18, 2026: audited all cross-module docs usage — delivery/software/
      external-work-items call only public entrypoint APIs (`docsPageExists`,
      `reconcilePostMerge`, `getRunDocsDebt`); the one repository leak —
      `listUnaddressedTier1` re-exported from the docs index — re-homed behind a
      service pass-through in `docs.reconcile.ts` preserving the Delivery
      transaction; module-boundaries suite green.)
- [ ] Make the canonical reader scope feed navigation, search, sitemap and
      previous/next consistently. Check aliases, section matches, structured search
      documents, entity-name matches and source-label matches.
- [x] Ensure query filter composition cannot overwrite publication, lifecycle,
      tenant/project, completeness, audience or visibility restrictions.
      (Oct 18, 2026: composition verified — mandatory gate rides in
      `AND: [READER_PAGE, filter]` with top-level tenant/project scalars, so
      caller filters only intersect; added the narrowing-only regression test
      covering draft/archived/cross-tenant override attempts.)
- [x] Review drafts/revision history access separately from public reader access;
      an ordinary reader must not gain unpublished content through history or search.
      (Oct 18, 2026: draft content materializes in `docsRevisionSection` shadow
      rows only; live sections change at publish; reader search/nav/detail all
      run behind the published gate; `/revisions` is module-gated and returns
      revision metadata, never section bodies.)
- [x] Add negative tests for archived content, stubs, drafts, cross-project content
      and every work-artifact source across all reader query paths. (Oct 18:
      archived/stub/draft/cross-project checks pass in docs-db; Plan-only search
      isolation passes in plans-db; both suites were rerun after migration 106.)

### C. Software -> Docs Maintain consolidation

**Intended fix:** Docs is the single user-facing knowledge destination. Existing
Software diagnostics become maintenance tools for Docs, not a peer product.

- [x] Remove Software tab and old Software page routes.
- [x] Remove old Software redirects per the no-compatibility instruction.
- [x] Move existing overview diagnostics to `/projects/:projectId/docs/maintain`.
- [x] Move entity diagnostics to `/docs/maintain/entities/:entityRef`.
- [x] Add `docs.maintain` capability and gate maintenance routes/mutations with it.
- [x] Remove transitional `projects.edit` fallback.
- [x] Add per-user/project Read/Maintain preference toggle.
- [x] Add Run links for Docs attention and reader entity Part of / Related context.
- [ ] Audit panel-by-panel preservation: Coverage, Obligations and debt, Proposed
      names, Stale bindings, Unmapped source, Backfill queue, and Software Map.
- [ ] Confirm all old UI links now point to their canonical destinations, including
      empty states, search hits, Issue/Run views, entity review actions and breadcrumbs.
- [x] Ensure preference storage cannot grant access or redirect an unauthorized
      reader into Maintain after permissions change.
      (Oct 18, 2026: verified fail-closed — preference lives in localStorage
      `projects:docs-mode:<userId>:<base>` and is display-only: the
      Maintain-redirect effect returns early when `canMaintain` is false, the
      toggle renders nothing for unauthorized users, both `/maintain` routes
      independently gate through `requireAppAccess('docs.maintain')` server
      side, and API mutations independently require the permission server side;
      storage cannot forge any of the three.)
- [x] Verify direct route access, API mutation access and data returned to reader
      components all enforce the same permission model.
      (Oct 18, 2026: reader docs routes gate through `requireAppAccess`
      `projects.view` while every data fetch comes from the module-gated
      `documentation` API; Maintain and entity pages independently require
      `docs.maintain`; API mutation routes re-check the permission server side;
      Change Tour requires project-view on the project work surface; no client
      component receives data without passing the same API gates.)
- [x] Keep SoftwareEntity and its APIs as the internal software map; removing the
      product tab is not a reason to delete the internal domain.
      (Oct 18, 2026: the `software` API module is intact — repository, reconcile,
      resolver, changeTour composition all retained; only its product tab/route
      were removed in the earlier consolidation; Maintain and the entity
      diagnostics consume its public APIs.)
- [ ] Improve reader relationships to link to relevant published Docs pages when
      available, without requiring access to diagnostic entity pages.
- [x] Review Change Tour placement. The current moved route is
      `/docs/change-tours/:issueRef`; the requested domain puts Change Tours in the
      explanation-of-work surface. They must not appear as software Docs pages or
      reader tree/search entries. Move their route/links if needed to complete that
      product separation, without a compatibility redirect.
      (Oct 18, 2026: moved to `/projects/:projectId/change-tours/:issueRef`,
      module `projects` view permission, no redirect; run-detail "View Change
      Tour" link updated to the new route; tours are composed from Plans/Runs at
      request time — no Docs page rows, no reader tree entries, no search
      documents.)
- [ ] Keep Software Map as a maintainer view initially. A reader Architecture map
      is a later deliberate content decision, not a second Software product.

### D. Docs home, summaries and information architecture

**Intended fix:** Clicking Docs should orient the reader like a mature framework,
application, SDK or API documentation site.

- [x] Remove arbitrary redirect to the first sorted page.
- [x] Render authored `docs-home` when present and category cards from the tree.
- [x] Add repository-seeding guidance for an empty project.
- [x] Create input currently caps supplied summaries at 160 characters.
- [x] Make summaries required and useful for all reader pages; validate nonempty
      text and the 160-character upper bound at the owning write boundary. (Oct 18:
      `docs_apply` rejects missing, blank and >160-character create summaries;
      Live and structural-seed write boundaries provide validated summaries.)
- [x] Reuse summaries in home cards, search snippets and previous/next controls.
      (Oct 18: verified in `DocsHomeData`, Docs search result contracts/rendering,
      and `DocsPrevNext`.)
- [ ] Provide an intentional authored 876 Projects home rather than relying only
      on the generic “Documentation” fallback heading.
- [ ] Home content should introduce Projects and direct users to Overview, Core
      concepts, Project structure and Permissions, then product/developer/operations
      topics. It must not list arbitrary project work records as documentation.
- [ ] Make the empty-state seed action actionable through the existing authorized
      repository seed capability, rather than only displaying a hint.
- [ ] Store category defaults as project data, selected by software profile/app
      archetype. Do not hardcode one global tree for every application.
- [ ] Implement/verify these default groups:
  - API-first: Start here, Guides, API reference, Events and webhooks, Errors,
    Changelog.
  - UI-first: Start here, Using the app, Concepts, Settings and permissions,
    Troubleshooting.
  - Service: Overview, Architecture, Runbooks, Dependencies, Operations.
  - CLI: Install, Commands, Configuration, Recipes.
  - SDK: Install, Quickstart, API reference, Guides, Migration.
  - Desktop: Install and update, Features, Settings, Troubleshooting,
    Release notes.
  - 876 Projects: Start here, Product, Workflows, Developer, Operations,
    Architecture, with appropriate Live and AI execution topics.
- [ ] Support multiple archetypes by composing project-owned groups without
      duplicating pages or introducing competing canonical trees.

### E. Navigation, binding rules and completeness

**Intended fix:** One page hierarchy controls navigation; stable page keys control
URLs; binding policy determines software freshness without forcing every conceptual
root into a fake entity.

- [x] Remove unused DocsNavigation schema/contracts/seed writes. Page hierarchy
      is canonical.
- [x] Add creation-time parent cycle/depth validation.
- [x] Start excluding pages bound to stub entities from reader queries.
- [x] Start exposing outline completeness and rendering “Incomplete” labels.
- [x] Adjust Live seed so published baseline entities advance to documented depth.
- [ ] Verify cycles and a maximum depth around four at every hierarchy mutation,
      not just initial creation; protect against concurrent reparenting cycles.
- [ ] Verify stable key URLs survive reparenting. DocsAlias remains appropriate
      for actual Docs renames, not old Wiki/Software compatibility.
- [ ] Ensure different audiences are filters over one tree and do not reveal
      internal/customer content across permission boundaries.
- [ ] Verify hidden parents, stub parents and filtered categories do not produce
      inaccessible breadcrumbs, broken tree nodes or previous/next links.
- [ ] Finish binding-by-group policy: Reference, product feature, Developer,
      Operations and system Architecture pages require SoftwareEntity binding.
- [ ] Permit Start here, Core concepts, Workflows and overview roots to be unbound.
- [ ] Add soft covered-entity links for unbound conceptual pages. They create no
      obligations but should raise possibly-stale advisories after material changes.
- [ ] Surface the unbound count in Maintain to keep unbound coverage intentional.
- [ ] Verify stub and outline behavior in home cards, search sources, direct detail,
      aliases, breadcrumbs, mobile tree, ToC and next/previous controls.

### F. Reader metadata and content polish

**Intended fix:** Normal readers see software knowledge. Maintainers can inspect
source truth and provenance without metadata dominating the article.

- [x] Main reader prioritizes title, summary and content.
- [x] Add quiet Updated line and Source and freshness disclosure.
- [x] Move section ownership/version details out of the main reading flow.
- [x] Convert 21 Live baseline inline Evidence trailers into structured source
      references in the uncommitted continuation.
- [x] Add page source-reference storage migration, schema/contract field, seed
      aggregation and disclosure rendering. Generated Prisma client was refreshed.
- [x] Verify the source-reference migration and seed end-to-end after the latest
      edits. Applied to a freshly recreated isolated `docs_test` with the complete
      103-migration chain; never applied to shared databases. Seeder metadata,
      idempotency and reader disclosure verified (see §8).
- [x] Ensure source-reference metadata participates correctly in seed idempotency
      and legitimate future metadata updates. (Oct 18: seeding compares complete
      page metadata and section title/order/body; metadata-only changes update the
      page without publishing a revision, while section changes publish a complete
      snapshot preserving additional authored sections. Sync-mode and comparison
      tests pass.)
- [ ] Keep stability, deprecation, compatibility, availability, API version and
      permission prerequisites reader-visible where meaningful.
- [ ] Keep fingerprints, internal section versions, ownership, raw verification
      timestamps, bindings and agent provenance in Maintain or quiet source/history
      disclosure. Review current disclosure for excessive reader metadata.
- [ ] Show generated reference verified SHA and authored prose reviewed SHA
      separately when they differ; do not imply one verification covers both.
- [ ] Re-author the remaining Live “Case note: PR #865” work-history page into
      durable software rules, or move it to work history. Its existing PR narration
      conflicts with the requested content boundary. Keep PR #865 as a shadow fixture.
- [ ] Refine typography, callouts, code blocks, tables, anchor behavior, keyboard
      access, narrow layouts and long-schema overflow.
- [ ] Verify revision reasons/provenance remain in history/Maintain and never
      leak into article prose.

### G. Server-derived docs_context

**Intended fix:** Caller omissions must not shrink the authoritative Docs working
set, while uncommitted working-tree paths remain valid supplemental hints.

- [x] Validate Run belongs to tenant/project before reading stored changes.
- [x] Union recorded paths, rename old paths and caller hints; never intersect.
- [x] Return source, head SHA, observed time, omitted caller paths and warnings.
- [x] Add bounded on-demand GitHub PR fetch with total timeout, abort and
      connected-repository validation.
- [x] Verify PR base/head before and after paginated file collection; do not cache
      a mixed-head observation.
- [x] Cache successful observations as RepositoryChange records.
- [ ] Refresh or invalidate cached scope on push and PR synchronize/open/reopen
      events, not only through lazy context reads.
- [ ] Ensure the cache key includes Run, repository/branch and head SHA, with
      explicit repository selection when a Run spans repositories.
- [ ] Define cache freshness when callers do not supply head SHA and no fresh
      server head is recorded. Do not reuse a trusted-but-old cache indefinitely.
- [ ] Make `development_reconcile` update the authoritative scope/cache contract
      consistently with push and PR-sync observations.
- [ ] Keep one bounded fallback fetch on a miss/stale head; report timeout or
      provider failure and retain known scope plus caller hints.
- [ ] Distinguish trusted observed paths from server-stored caller declarations
      in source metadata, rather than presenting all recorded rows as VCS proof.
- [ ] Test stale head, absent head, missing PR link, disconnected repo, moving PR,
      provider timeout, truncated diff, rename paths and multi-repository Runs.
- [ ] Verify server paths A+B plus caller A still produce A+B in context and
      downstream impact resolution.

### H. Concurrency and revision composition

**Intended fix:** Concurrent agents can safely edit different sections or
paragraphs, while genuine content/structure conflicts remain explicit debt.

- [x] Add page `structureVersion`, draft base structure version, and section base
      version/body fields.
- [x] Require expected structure version for supported adds/reorders.
- [x] Store complete revision snapshots, not only changed sections.
- [x] Lock page and atomically compare/swap published revision pointer.
- [x] Add bounded pure Markdown three-way merge for non-overlapping changes.
- [x] Require repair for conflicting text, unsupported RichDoc composition or
      conflicting structural metadata.
- [x] Fix checkpoint's duplicate `promoted` declaration: the page CAS result is
      now `pagePromotion`. The old handoff's immediate parse-error warning is resolved.
- [x] Add a unit test for page pointer CAS failure and rollback intent.
- [ ] Verify the new CAS-failure test and current database suite after every later
      continuation edit; the current full change set has no final green run.
- [ ] Complete structural operations for section remove, reorder, key rename and
      page reparent, with expected structureVersion and appropriate increments.
- [ ] Keep structural edits within the small `docs_apply` surface; do not add a
      collection of agent tools to manage individual persistence operations.
- [ ] Ensure section deletion/key renaming semantics compose into a complete
      revision without leaving orphan sections or silently resurrecting deleted ones.
- [ ] Preserve the original draft ancestor when updating an existing draft after
      another publication; do not silently reset its base body/version.
- [ ] Verify generated refresh and authored promotion use the same page lock
      protocol and cannot overwrite one another's full composed state.
- [ ] Add database regression cases for two concurrent publications, independent
      paragraphs, independent sections, overlapping edits, simultaneous structure
      changes, CAS failure and replay/idempotency.

### I. Generated publication and no-op behavior

**Intended fix:** Machine truth publishes automatically from verified default-branch
source, while authored prose follows draft promotion and can independently need
repair.

- [x] Persist canonical structured snapshots and renderer identity.
- [x] Refresh generator-owned sections under a page lock and create a complete
      published revision/publication.
- [x] Preserve unchanged authored sections in composed generated publications.
- [x] Preserve superseded authored publication evidence during post-merge health
      evaluation so a generator publication does not erase valid Run evidence.
- [x] Require trusted default-branch observation and deployed code SHA matching
      merge SHA before deriving runtime-generated reference from server snapshots.
- [x] Skip unchanged fingerprint/version/snapshot output; compare structured
      content as well as contract fingerprint in the current continuation.
- [ ] Validate the latest no-op comparison and concurrent generator behavior.
- [ ] Add a durable retry path after deployment when the deployed SHA initially
      differs from the merge SHA. Current behavior emits a pending warning and does
      not automatically retry after the deployment catches up.
- [ ] Handle each supported generator's source availability explicitly; no stale
      server snapshot may be relabeled with a newer merge SHA.
- [ ] Canonicalize semantically unordered snapshot collections where appropriate
      so source ordering alone does not create revision noise.
- [ ] Verify unchanged-source regeneration produces no revision/publication, even
      when invoked concurrently or replayed after merge.
- [ ] Verify machine-source change refreshes the reference and resolves matching
      obligations only when the new reference is actually published.
- [ ] Align all generated actor contracts: revision output accepts `generator`,
      but `docsPublicationSchema.publishedByKind` still needs review for generator
      publications; refresh attribution must never masquerade as a human.
- [ ] Remove obsolete comments claiming generator refresh does not create
      publications/revisions; keep descriptions consistent with the implemented flow.

### J. Typed generated-reference presentation and search

**Intended fix:** Keep structured machine truth for first-class reading and
flattened search; Markdown remains an export representation.

- [x] Add a shared discriminated snapshot schema reusing generator source schemas.
- [x] Add structured generated content to Docs section reader contracts/serialization.
- [x] Add bounded recursive PropertyTable with nested object/array fields,
      requirement, type, enum/default and description presentation.
- [x] Add MCP input/output rendering and supplied JSON Schema examples.
- [x] Add OpenAPI endpoint header, parameter table, request content/schema,
      response disclosure choices and authentication/scopes.
- [x] Add config defaults and data-model constraints tables.
- [x] Add initial TypeDoc signatures, CLI arguments/options, jobs and Storybook
      story listings.
- [x] Separate UI `DOCS_REFERENCE_RENDERER_VERSION` from stored generatorVersion;
      changing UI rendering does not request regeneration.
- [x] Build generated search documents from bounded flattened structured keys and
      primitive values, then consume them in section search.
- [x] Initial typed-renderer tests passed: five tests covering properties, bounds,
      MCP, OpenAPI and config/model tables.
- [ ] Re-verify API/reader contracts and all reference tests after the latest
      schema/source-reference edits.
- [ ] Expand recursive schema handling for referenced definitions, composition,
      nullability, constraints and nested variants without unbounded recursion.
- [ ] Refine MCP examples/output examples and safe rendering of large contracts.
- [ ] Add mature OpenAPI response tabs, error presentation, request/response
      examples, authentication detail and accessibility behavior.
- [ ] Ensure CLI argument/option snapshots that are arrays or other supported
      shapes render meaningfully; the first PropertyTable expects schema-shaped data.
- [ ] Verify TypeDoc, CLI, jobs and Storybook retain all reader-relevant source
      detail; first implementations are intentionally simpler than MCP/OpenAPI.
- [ ] Provide an intentional Storybook link when a reliable configured URL exists;
      do not invent a URL from a component name.
- [ ] Verify large lists, long types, tables and examples on mobile and with keyboard
      navigation; retain the preview bounds and explain truncation.
- [ ] Test search hits from structured-only fields, ensure tenant/project/reader
      filters apply, and verify index refresh/deletion cannot leave stale hits.
- [ ] Test changing only rendererVersion causes no generation or revision, while
      generatorVersion changes regenerate when stored output changes.
- [ ] Review malformed structured source behavior explicitly; do not conceal data
      corruption as a successful empty reference page.

### K. Source bindings, renames and orphan health

**Intended fix:** Bindings follow durable software identity and meaningful moves,
while missing targets become actionable maintenance debt.

- [x] Observe rename old/new paths in change context.
- [x] Move exact bound paths on detected rename and record a `path-moved` reason
      rather than marking a simple move stale.
- [ ] Prefer operationId, MCP tool name and config key for Tier 1 identity.
- [ ] Use directory globs for Tier 2 scope and exported symbol identities for
      TypeDoc where available.
- [ ] Ensure server VCS observation uses rename detection (`git diff -M` or trusted
      provider rename metadata), not an agent claim alone.
- [ ] Handle shared bindings and identity-key collisions during moves; do not
      create duplicate binding identity records or mark unrelated links current.
- [ ] Distinguish a pure rename from a rename plus behavioral/contract changes;
      moving a path must not suppress genuine documentation impact.
- [ ] When a binding resolves to zero files/symbols, create an orphaned obligation
      to retarget or remove it, with explicit evidence.
- [ ] Add periodic binding health checks and maintain their bounded execution,
      permissions, retry behavior and maintainer presentation.
- [ ] Add regression tests for pure rename, rename+edit, moved directories,
      deleted target, surviving aliases/symbol identity and retarget repair.

### L. Completion, merge checks and post-merge debt

**Intended fix:** Completion requires documentation impact to be addressed;
post-merge satisfaction requires publication. Failure after merge becomes debt.

- [x] Keep opt-in project Tier 1 Run completion gate.
- [x] Adjust the gate so open/unaddressed obligations block, while explicit
      attestation, block or waiver count as addressed; blocked still records debt.
- [x] Preserve published-only post-merge evaluation and repair debt.
- [ ] Verify the distinction among addressed draft, pending generated output,
      attested, blocked, waived and actually published satisfaction in all policy paths.
- [ ] Verify draft-only evidence can clear an opt-in completion gate when valid
      but cannot be reported as post-merge publication.
- [ ] Keep human-only waiver authorization, origin Run checks for attestations,
      structured block reasons and linked debt Issues intact.
- [ ] Verify failed authored promotion plus successful generation reports both
      outcomes honestly and does not revert or reject the already merged code.
- [ ] Implement informational merge status reporting and staged rollout if it
      remains in product scope. Do not run or triage remote CI under the current
      user instruction; implementation of policy is distinct from operating CI.
- [ ] Document rollout stages: shadow, advisory comment, opt-in completion gate,
      then a required check only after false-positive rate meets an agreed threshold.
      Do not invent that threshold or enable a required check without a decision.

### M. Content contracts, agent guidance and work-narrative measurement

**Intended fix:** Obligations produce useful maintained knowledge, not filled
headings or delivery reports hidden in otherwise valid Docs sections.

- [x] Existing contract table defines required content, forbidden patterns,
      size bounds and section skeletons; tests cover resolver section-key alignment.
- [x] `docs_apply` runs deterministic lint before persistence.
- [x] Hard rejects include task checkboxes, Todo/Phase N/Acceptance criteria,
      Changed files/Tests run/Remaining issues headings.
- [x] Softer warnings cover delivery deixis, first-person change narration,
      PR/Issue references, change narration and time-relative wording.
- [x] Revision reasons are stored separately from reader prose.
- [ ] Review patterns against the complete requested list, including “new” outside
      changelog-type sections, numbered checkbox forms and heading variants.
- [ ] Make lint section/profile aware where a legitimate changelog or migration
      explanation should not be treated as an implementation report.
- [ ] Ensure lint understands fenced code/examples so legitimate documented
      payloads or task syntax do not generate avoidable false positives.
- [ ] Keep obligations, required section keys and lint driven by the same contract
      source; tests alone should not mask divergent duplicated definitions.
- [ ] Tighten required content by profile:
  - Product feature: purpose=user/problem/scope; actions=product actions, not
    implementation tasks; states=durable states/transitions; permissions=access
    semantics; limitations=actual boundaries/workarounds.
  - HTTP API: reference=generated truth; examples=valid requests/responses or SDK
    usage; errors=stable conditions and codes.
  - Service runtime: responsibility=boundary/ownership; dependencies=systems and
    contracts; failure-modes=observable failures; operations=recovery procedures.
  - Tool contract: reference=input/output truth; examples=valid calls;
    sequencing=preconditions, order and concurrency rules.
- [ ] Expose revision and attestation reasons in history and Maintain consistently.
- [ ] Add work-narrative rate to shadow reporting: deterministic lint results plus
      optional judge-model scoring of sampled published sections. Report unsampled
      or unavailable judge evidence as unmeasured, not zero pollution.
- [ ] Retain the compact and canonical guidance invariant together, including
      generated guidance artifacts where applicable. Preserve harness guide mirrors.

### N. Shadow evaluation and regression completion

**Intended fix:** Demonstrate both impact recall and absence of work-artifact noise.

- [x] Existing synthetic and real-PR corpus machinery remains.
- [x] Add explicit Plan-only and delivery-only cases that produce no software Docs
      pages/noise, while true software behavior changes still incur obligations.
      (Oct 18: corpus contract test pins Plan/report/delivery-metadata/task/handoff
      cases to empty software changes and `impact: none`; isolated replay passed.)
- [ ] Keep PR #865 detected as a recall fixture.
- [ ] Keep pure refactors quiet where contracts/behavior are unchanged, and test
      changed bindings without inventing a no-impact guarantee.
- [ ] Re-run corpus validation and actual replay in an isolated database after
      current engine changes; review recall, false positives, unmapped rate and tiers.
- [ ] Do not use remote/shared database replay as a shortcut; the replay seeds data.
- [ ] Add/finish regression coverage for all outstanding behaviors in A–M, including
      permission denial, malformed input, cross-project isolation and concurrency.
- [ ] Run focused local suites, scoped lint, typechecks and migration validation
      after the final edits, and record exact failures/skips and environmental limits.

### O. Migration hygiene and release boundaries

**Intended fix:** Keep schema changes reviewable and truthful about applied state,
without adding an unrequested legacy-support program.

- [x] Destructive M6 Wiki drop is absent from the integration branch checkpoint.
      → **Superseded October 18, 2026 by the clean-break directive:** the deferred
      `docs_wiki_contract_release` boundary is cancelled. During fresh-chain
      validation the plans integration suite caught a regression: the earlier
      migration cleanup had removed the M6 wiki drop without replacing it, so a
      fresh deploy left `projects_wiki_*` tables and `plan_*`/`wiki_*`
      compatibility columns in the final schema forever. Restored as the terminal
      canonical migration `20261018110000_wiki_final_removal` (verified extraction
      gates, plan-backed Docs rows deleted, compat columns and the
      `projects_client_grants.allow_wiki` flag dropped, all five wiki tables
      dropped) — terminal state verified: 0 wiki tables, 0 compat columns.
- [x] Previously added extraction verification preserves IDs, body hashes and pins;
      a local fixture verifies idempotency and canonical rename.
- [x] A fresh isolated database applied the first 101 migrations successfully.
- [x] New source-reference migration is the next migration after the integration
      checkpoint chain; it is now deployed as part of a fresh full 103-migration
      chain on isolated `docs_test`, never to shared databases.
      → **Extended October 18, 2026:** the full chain including
      `20261018110000_wiki_final_removal` (103 migrations) was freshly deployed and
      verified on `plans_test`, `delivery_test` (both recreated) and `docs_test`.
- [ ] Review unrelated Prisma churn in the original Docs migration. Isolate
      unrelated DDL where practical and document unavoidable operations.
- [x] Do not edit already-applied persistent migration history based on an
      assumption that Docs tables exist only in an unmerged PR.
      → **Refined October 18, 2026 under clean-break §12:** no applied-to-shared
      migration file is rewritten; the branch-only chain gained one new terminal
      migration and migration-file cleanup edits were confined to what had never
      reached a shared database. Local disposable DBs (`delivery_test`) that had
      diverged physically were recreated instead of patched.
- [x] Confirm local migration order/schema consistency with all new fields and
      constraints; validate the full chain on a fresh disposable database.
      → **Done October 18, 2026:** fresh `plans_test` and fresh `docs_test` applied
      the complete chain; `_prisma_migrations` bookkeeping complete; shared data
      untouched.
      → **Extended after `6d06df475`:** the new forward migration was applied to
      both isolated databases; each reports 106 successful migrations and no
      `projects_docs_page_links.metadata` column.
- [x] Keep historical source retention distinct from runtime compatibility.
      Latest user instruction excludes new Wiki classification/archive/backfill work.
      → **Resolved October 18, 2026 under clean-break §9/§11/§41:** wiki
      persistence is removed in-branch by the terminal migration; retained
      archive/classification programs no longer exist. Extraction scripts and the
      contract-release doc are being deleted (see Section A review notes).
- [ ] Do not deploy, drop shared tables, push, merge or publish without the matching
      authorization. This plan does not assert that the PR is merge-ready.

## 6. Requirements deliberately superseded or deferred

These appeared in the pasted audits and are recorded for traceability, rather
than silently forgotten:

| Earlier request                                                                           | Current disposition                                                                                           |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Old Plan URLs redirect for one release                                                    | Superseded: no backwards compatibility; routes removed.                                                       |
| Accept `planPageId` aliases in MCP/SDK/API                                                | Superseded: canonical `planId` only; old inputs rejected.                                                     |
| `/software` permanently redirects to Docs                                                 | Superseded: old Software routes removed without redirects.                                                    |
| Legacy bare Plan/specification fallback reads                                             | Superseded: no runtime legacy fallback.                                                                       |
| Expand/backfill/verify/switch/later contract rollout for legacy data                      | No new legacy rollout work; existing checkpoint extraction/retention needs scope review.                      |
| Per-record Wiki classification, human decision column, archives and cold-storage workflow | Excluded by later no-legacy instruction; no new review UI or classification work.                             |
| CI compare-to-base triage and required-check repair                                       | Skipped by explicit user instruction.                                                                         |
| Customer-versioned trees now                                                              | Deferred; eventual release snapshots preferred.                                                               |
| Richer homepage, typed references and visual polish can follow correctness                | Still listed as requested scope; partial implementation exists, completion/release ordering remains explicit. |
| Generic document-core revision persistence                                                | Rejected by refinement: share pure render/diff/hash/export helpers only.                                      |

Original data-retention concerns do not justify rebuilding legacy product support,
and removing support does not authorize silent shared-data destruction.

## 7. Actual committed checkpoint and continuation

### Current continuation evidence

Implementation commits recorded locally:

- `7da8fbde4` — detect full Live Docs seed metadata and section drift.
- `256a3c38e` — remove obsolete Docs page-link metadata from the canonical model.
- `b7b37901f` — canonical Plan revision references, scoped reads and SDK search.
- `b93fd9902` — guarded structural drafts, reader isolation and publication metadata.
- `3f2f6ef65` — trusted PR observations and durable generated-publication retry.
- `b3584b83b` — shared content contracts, fenced-example lint and narrative measurement.
- `a4cc54bb3` — reader concept links, typed references and Maintain unbound count.
- `cc97dd73f` — explicit archetype selection without a universal Projects tree.

These are local commits; no push occurred. Documentation and fixture cleanup
follow in a separate commit. The implementation checkpoint above supersedes
the old takeover SHA below; no section asserts that the whole request is done.

The continuation adds guarded section rename/removal/reordering and drafted
page reparenting through `docs_apply`. Publication takes the project hierarchy
lock before the page lock, rejects cycles/depth violations and increments the
structure version. Removal clears live sections and their search documents;
published revision snapshots preserve history. Existing-section edits now
require the observed section version. Two new forward migrations add removal
and hierarchy draft metadata.

Reader breadcrumbs now use the canonical reader gate; navigation roots children
whose parent is filtered. Plan revisions and Change Tour references use
`planId` / `planRevisionId`; unsupported Plan parent-page fields/filters are
removed. The SDK forwards Plan body-search queries. Plan status corruption is
observable rather than accepted by a legacy exception.

PR open/reopen/synchronize receipts refresh server scope through one bounded
provider observation shared by linked Runs. Lazy caches without an explicitly
requested head expire after five minutes, including when a stored Run head has
not changed. Multiple repositories require explicit selection for lazy refresh.
Successful repeated observations refresh observation timestamps without new
change rows. Stored declarations are distinguished from VCS evidence by source
and warnings. Push-only observations without a PR remain outstanding.

Generated sections pending deployment/source repair keep signed merge receipts
queued through the existing durable exponential retry path. Successful no-op
generation does not keep a receipt pending. Generator attribution is accepted
by publication and revision contracts.

Content lint masks fenced examples, recognizes numbered checklists and qualified
work headings, and warns on new/follow-up wording. Profile requirements live
with their content contracts. Shadow reports sample deterministic work narration
from up to 200 published sections; no sample and no judge evidence are unmeasured.
Reader references add bounded local schema definitions, composition, nullable
type arrays, constraints and CLI array fields. Related concepts prefer published
Docs links. Maintain exposes the unbound-page count.

Observed local verification in this continuation:

- 105 migrations applied in order to fresh isolated `delivery_test`; current
  `docs_test` and `plans_test` also have all 105 applied.
- Docs database: 22 tests passed, split across persistence and reader-isolation
  suites. Plans/artifacts/comments database: 21 passed.
- Delivery foundation and report database suites: 34 passed on a fresh isolated
  full-chain database, including report/handoff domain-boundary assertions.
- Focused API Docs/Plans/Delivery/Run Tasks/development-links/GitHub regression:
  60 files / 699 tests passed; 9 files / 111 database-guarded tests skipped.
- Docs UI: 22 passed. Combined Docs/Plan/Delivery UI checkpoint: 66 passed.
  Shared Plan transport and Plan/Docs contracts: 40 passed.
- Isolated synthetic shadow replay: 26/26, recall 1.0, false-positive rate 0.0,
  unmapped rate 0.038. Real-PR replay: 21/21, recall 1.0, false-positive rate 0.0,
  unmapped rate 0.810. These are corpus measurements, not production rates.
- API, Projects app and MCP typechecks passed at recorded continuation points.
  Scoped lint has zero errors; the root Next configuration emits a
  missing-pages-directory notice. Final edits are rechecked before committing.
- PR #877 description now records clean-break architecture and truthful local,
  unpushed/in-progress status. GitHub reports MERGEABLE; no remote CI was run.

The full requested implementation is still incomplete. In particular, category
defaults are currently pure archetype utilities rather than fully integrated
project-owned configuration; the authored Projects home and actionable seed
flow, group binding policy/soft coverage links, periodic orphan-binding health,
trusted rename+edit handling, richer reference presentation and remaining
permission/content isolation audits still require work. Unchecked A–O items
remain authoritative; none are implicitly cleared by these passing checks.

Continuation after branch head `6d06df475`: corrected Live baseline seed
comparison so complete page metadata and section title/order/body changes are
detected. Metadata-only changes update the DocsPage without publishing a content
revision; section changes publish a complete snapshot and retain extra authored
sections. Added sync-mode regression coverage. Removed the unused
`DocsPageLink.metadata` column from Prisma and added
`20261018120000_docs_link_metadata_cleanup`. The forward migration applied to
only isolated `docs_test` and `plans_test`; each has all 106 migrations recorded,
the column is absent, and the Docs/Plans database suites pass 22/22 and 21/21.
The Live baseline suite passes 9/9, Prisma schema validation passes, and the API
typecheck exits 0. One initial migration command
used the wrong Prisma URL variable, resolved the shared Neon database, and failed
with its account quota error before any migration was reported as applied; the
retry used explicit loopback URLs and succeeded only on the isolated databases.

Follow-up commits: `7da8fbde4` fixes complete Live seed metadata/section drift;
`256a3c38e` removes unused DocsPageLink metadata. Plan status serialization now
rejects corrupt null values instead of applying a legacy default, and issue-plan
selection/search no longer treats null as active. The Plans database suite passes
23/23 and the Projects API TypeScript check exits 0. The current semantic status,
kind and ownership sweep remains open.

The Plan identifier source scan found no runtime `planPageId` compatibility
acceptance; old spellings appear only in rejection tests and historical migration
material. Docs summary requirements and their home/search/previous-next uses were
also verified against the write boundaries and reader components.

Shadow negative cases now have an explicit corpus-structure regression test.
Fresh isolated replay: synthetic 26/26 (recall 1.000, false-positive rate 0.000,
unmapped rate 0.038); real PR corpus 21/21 (recall 1.000, false-positive rate
0.000, unmapped rate 0.810). These are corpus measurements, not production rates.

Historical takeover local HEAD: `d9377a0a0` (October 18, 2026), on
`feature/projects-docs-wiki-replacement`. The current continuation began from
`6d06df475`; its committed changes are listed above. The working tree at the
historical takeover contained unfinished Plan status/scope validation and
additional reader isolation tests; those notes do not describe the current head.

Tracking was retried for native Codex session
`01a150cd-64ad-7961-a9e6-472b03acbb76`: Issue lookup and session registration
returned `projects/internal-error`; the trusted `876` CLI is unavailable.
The user explicitly instructed skipping setup and proceeding. No assignment IDs
or Live presence are claimed, and no native checklist tool is exposed.

Local verification found the disposable PostgreSQL tmpfs at capacity (256 MB),
causing all 20 Docs persistence tests to fail in setup with PostgreSQL `53100`.
The isolated test container was replaced at the same loopback port by
`876-docs-v2-tests`, using a Docker volume rather than a bounded tmpfs. The
disposable databases are recreated from migrations; shared data is untouched.

### Committed progress

- Repository: `/root/projects/876`.
- Branch: `feature/projects-docs-wiki-replacement` (ahead of origin).
- Checkpoint HEAD at pause: `d8dffba9b` (three clean commits, see below).
- [x] `74692cbab` — consolidate Software diagnostics into Docs Maintain.
- [x] `079956e7f` — revision promotion, trusted context, generated snapshots and
      canonical Plan pin contracts.
- [x] `d8dffba9b` — checkpoint handoff and architecture documentation.
- [x] Resumed October 18, 2026 and committed the verified continuation:
  - [x] `91f405d68` — CAS-failure rollback of the published pointer
        (`pagePromotion` rename fix) and its unit test.
  - [x] `24eed8d68` — shared reader policy (`listReaderPages`), stub exclusion
        and incomplete markers, typed generated-reference contracts and rendering,
        structured search documents, content-aware no-op generation.
  - [x] `a7d6e38a1` — page `sourceReferences` storage, migration, Live baseline
        re-authoring (Evidence trailers out of reader prose), seeder docDepth
        advancement and source-reference idempotency.
- [x] No push occurred in these continuations; nothing is on the PR head yet.

### Historical continuation now committed

- [x] Fix duplicate promotion variable declaration and add CAS-failure unit test.
- [x] Introduce common reader listing/predicate, stub exclusion and outline flags.
- [x] Advance published Live seed entities to documented depth.
- [x] Add shared typed snapshot validation and reader generated-source payload.
- [x] Add initial typed reference components and tests.
- [x] Add bounded structured-content search indexing and search consumption.
- [x] Extend no-op regeneration comparison to structured snapshot content.
- [x] Convert 21 Live Evidence trailers to structured references, add page metadata
      migration/seed updates and reader disclosure.
- [x] Finish formatting, scoped lint and final verification for this combined
      continuation before treating it as complete or committing it.
      → **Done October 18, 2026:** scoped prettier over the change set (reverting four
      files with unrelated formatting drift), scoped ESLint (0 errors; pre-existing
      warnings only: unused `_pageRef` test variables in an untouched file, unused
      `notFound` import in `docs-data.tsx` already present at HEAD), `git diff
--check` clean, all three package typechecks pass, docs modules (139 unit +
      17 docs-db + 19 plans-db) and Projects docs app suites (20) pass, and the Live
      seed verified idempotent on the fresh full-chain database. Committed as
      `91f405d68`, `24eed8d68`, `a7d6e38a1` (see above).

## 8. Verification handoff

### Observed passing results

These are historical checkpoints with explicitly limited coverage:

- [x] First 101 migrations applied to fresh isolated `docs_v2_canonical`.
- [x] Extraction fixture: 2 Plans, 2 matching body hashes, 3 preserved pins, zero
      orphans, idempotent rerun, retained source rows and unchanged canonical IDs.
- [x] Before pause/resume: focused API run, 57 passed files / 642 passed tests;
      7 files / 93 tests skipped by environment guards.
- [x] Before pause/resume: focused Projects UI 38 tests, MCP 91 tests, Plans DB
      19 tests and shared contracts/diff/guidance 31 tests passed.
- [x] Tier 1 adjustment regression run: 46 tests passed.
- [x] After fixing duplicate declaration: revision unit suite passed 5 tests and
      Docs DB passed 16 tests, before the later additions.
- [x] Reader/revision unit run passed 23 tests at its checkpoint.
- [x] Reader/generator unit run passed 22 tests at its checkpoint.
- [x] Typed reference component tests passed 5 tests.
- [x] Most recent completed Docs DB run passed 17 tests, including stub/outline
      reader policy and structured search indexing. This run predates the new
      source-reference schema/seed changes.
- [x] API and Projects app typechecks passed at intermediate continuation points;
      they do not validate all subsequent edits.
- [x] Generated Prisma client was refreshed after adding source references.

### Known transient failures already resolved

- [x] Checkpoint duplicate `promoted` parse error: renamed page result to
      `pagePromotion`; no longer present.
- [x] Two reader DB fixtures defaulted entities to stub and were excluded by the
      new reader policy: fixtures now declare documented depth.
- [x] Structured search test initially expected only `tools`; correct flattened
      content is `tools name docs_context`; expectation corrected and DB run passed.
- [x] Earlier domain-lint test timed out under parallel load; integration timeout
      and reduced workers allowed it to pass.

### Current verification still required

Updated October 18, 2026 — the items outstanding at the pause were executed
against the final committed tree; observed results are recorded. Anything not
re-run in this session is listed under limits.

- [x] Re-run source-reference and Live baseline tests after the one-time re-authoring.
      → live-baseline unit test enforces the boundary; 139 docs-module unit tests pass.
- [x] Re-run Docs DB after the source-reference migration/schema change. → 17/17 on
      a freshly recreated `docs_test` with all 103 migrations deployed.
- [x] Verify seed script typing and idempotency, including `setDocDepth` arguments
      and structured source metadata writes. → API typecheck passes; three seed runs
      (run 2 and 3 after formatting) write nothing; DB readback confirmed 12 published
      pages with source references, 9 documented entities with page links, full
      parent chain.
- [x] Re-run full focused Docs/Plans/Delivery/Run Task/provider unit suites as needed.
      → Docs module unit suite (139), docs-db (17) and plans-db (19) re-run. The
      continuation diff touches only Docs reader/generator paths, shared contracts
      and the seed script, so Delivery/Run Task/provider suites were not re-run;
      their earlier checkpoint results stand for code this continuation did not touch.
- [x] Re-run Projects reader/mobile/typed-reference and permission tests.
      → Projects app `src/features/docs` suite including mobile and new
      `docs-reference` tests: 20/20 across 5 files. Permission suites were not re-run
      (no authorization code in this diff; earlier checkpoint results stand).
- [x] Re-run API, Projects app and MCP typechecks after final contract changes.
      → all three `tsc --noEmit` runs exit 0.
- [x] Run scoped formatter/linter and `git diff --check` before the next commit.
      → done; unrelated formatting churn reverted; pre-existing lint warnings
      recorded above and left untouched.
- [x] Inspect test results, not merely exit codes or earlier summaries.
      → raw vitest/psql/tsx outputs were read; no result inferred from history.
- [x] Do not claim final green state for the current uncommitted continuation.
      → superseded by observed green state for the committed continuation; limits
      above name exactly what was not re-run.

Useful commands on resume:

```bash
pnpm --filter @876/projects-api generate
pnpm --filter @876/projects-api test src/modules/docs --maxWorkers=2
pnpm --filter @876/projects-api test:docs-db
pnpm --filter @876/projects-api test:plans-db
pnpm --filter @876/projects-app exec vitest run src/features/docs --maxWorkers=2
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api exec tsc --noEmit
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-app exec tsc --noEmit
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-mcp exec tsc --noEmit
git diff --check
```

Use pnpm only. Do not run all memory-heavy typechecks and test suites together:
an earlier API typecheck was killed under contention.

## 9. Local resources and operational limits

- Isolated PostgreSQL: `127.0.0.1:55438`, user `postgres`, no password.
- Local databases: `docs_test`, `plans_test`, `docs_refinement_test`,
  `docs_refinement_clean`, `docs_v2_canonical`.
- Test configs guard expected database names. Do not point fixtures/replay at a
  shared database.
- `docs_refinement_test` deliberately retains pre-canonical columns for the
  rollback-only extraction fixture. It is not the current runtime schema.
- Shared Neon read-only audit refresh failed with quota error `53000`; the
  historical October 17 counts are not a current audit. No shared writes occurred.
- Projects tracking setup previously failed with MCP/internal identity errors;
  user explicitly authorized proceeding. No assignment IDs or healthy Live
  observation were fabricated. Do not invent them on resume.
- No native checklist tool is available in this harness. This document records
  semantic work; it is not a claim of a healthy Projects task mirror.
- No subagents were used or authorized.

## 10. Main implementation file map

- Plans: `apps/projects-api/src/modules/plans/`, Prisma `plans.prisma`.
- Pins: `delivery.prisma`, Delivery/Run Task services/repositories, shared
  `packages/projects/src/types.ts`, MCP schemas/handlers.
- Reader policy: `docs.reads.repository.ts`, `docs.reads.ts`, shared
  `packages/projects/src/types/docs.ts`.
- Context/cache: `docs.context.ts`, external-work-items `github-change-set.ts`,
  GitHub provider, Software RepositoryChange helpers and Development Link lookup.
- Concurrency: `docs.apply.repository.ts`, `docs.revisions.repository.ts`,
  `packages/projects/src/richdoc/textdiff.ts`.
- Publication/health: `docs.merge.ts`, `docs.reconcile.ts`, corresponding
  repositories and GitHub merge webhook composition.
- Generated source/search: `docs.generators.ts`, `docs.generators.repository.ts`,
  shared `doc-generators.ts`, DocsSearchDocument storage.
- Reader UI: `apps/projects/src/features/docs/components/docs-data.tsx`,
  `docs-reference.tsx`, `docs-mode-toggle.tsx`, reader shell/tree and Docs routes.
- Maintain: `/docs/maintain` and `/docs/maintain/entities/[entityRef]` route files;
  Core permission catalog and Projects API authorization adapters.
- Live source metadata: `live-baseline.ts`, `seed-live-docs.ts`, new
  `20261018060000_docs_source_references` migration.
- Checkpoint handoff: `HANDOFF-PR-877-DOCS-V2.md` (historical; this plan is current).

## 11. Completion criteria

The implementation is complete only when the requested active-scope items are
implemented and verified, or explicitly moved out of scope by the user:

- [ ] Plans and work history have independent content identity and no Docs leakage.
- [ ] One user-facing documentation destination, with permission-gated Maintain.
- [ ] Published reader, tree, search and generated reference obey the same domain,
      completeness and visibility rules.
- [ ] Context derives its baseline from observed changes and remains honest about
      missing/stale evidence.
- [ ] Concurrent authored/generated edits compose safely and preserve full history.
- [ ] Generated reference publishes from verified source with no-op suppression and
      a real retry/repair path.
- [ ] Source bindings survive moves and missing targets become actionable debt.
- [ ] Content contracts prevent work narration and drive meaningful documentation.
- [ ] Local regression evidence covers the final code, with remaining skips/limits
      explicitly recorded.
- [ ] No legacy compatibility is reintroduced; no remote CI work is resumed without
      changed user instruction.
- [ ] Focused commits, handoff/checklist and architecture descriptions match the
      actual final state. A pushed or merged release is not implied by local completion.

**Execution state:** implementation resumed. Completion requires the remaining
active-scope items and fresh verification; historical passing checks are not
evidence for later edits.

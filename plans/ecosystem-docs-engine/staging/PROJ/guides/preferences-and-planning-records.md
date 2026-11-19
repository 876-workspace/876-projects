---
title: Preferences and planning records
summary: How scoped preferences, planning folders, Decisions, chunked Briefs, usage estimates, and delegation policies work across 876 Projects.
layer: guides
kind: feature
sources:
  - sdk/src/preferences/catalog.ts
  - sdk/src/preferences/profiles.ts
  - sdk/src/preferences/resolver.ts
  - apps/api/src/modules/preferences/preferences.service.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-preferences.md
---

# Preferences and planning records

876 Projects keeps configuration choices separate from prose instructions: every typed choice is a **Preference**, and every piece of wording is **Guidance**. There is no third configuration store.

## In plain words

Organizations, teams, projects, and individual users configure planning, documentation, delegation, and usage tracking through strongly typed preferences. Broader scopes can lock values so narrower scopes cannot override them. Every enforced preference is checked automatically when 876 Projects creates Briefs, launches workers, writes docs, or finishes Runs.

## How to use it

### Choosing a starting profile

When an organization is created, it can initialize defaults from one of three profiles: **Standard**, **Detailed engineering**, or **Minimal reporting**. Profiles apply once at setup; future default changes never overwrite explicit overrides.

### Advisory vs enforced preferences

| Kind | Examples | Behavior |
| --- | --- | --- |
| Advisory | Writing style, detail levels, phase numbering, repository folder | Fills gaps below the user's and repository's explicit instructions |
| Enforced | Allowed/denied models, Brief size limits, max delegation depth, max concurrent workers, auto-fallback, repository plan storage, usage tracking, usage budget, documentation depth/gate/approval, plan completeness check, costly agent features | Checked automatically where 876 Projects acts; narrower scopes cannot bypass a broader lock |

### Importing and exporting planning folders

Records inside 876 Projects are authoritative. A repository's `plans/<slug>/` folder serves as an authorized interchange format holding the plan, briefs, reports, decisions, and optional research, guidance, and verification folders:

- Import is idempotent per project and reports conflicts instead of overwriting records. It stages reports whose Execution is not yet known and turns orchestrator review sections into imported Execution Reviews.
- Export writes planning records back to disk without deleting existing files.

## How it works

### Resolution order and locks

Preferences resolve from narrowest to broadest scope: **user**, then **project**, then **team**, then **organization**, then **default**. Any lock set at a broader scope (or an edition entitlement lock) wins over narrower overrides. Every write passes the last read revision and fails with a conflict error if another actor updated the setting first.

### How agents receive settings

- At startup, context resolution returns a compact **Project settings** summary line.
- At operation boundaries (creating or updating Briefs, creating Plans, reporting execution results, starting delegation), the response carries the contract for that artifact.
- Writing any preference advances the organization's guidance version so live agent sessions are notified that preferences changed.
- Running Briefs keep the settings snapshot captured before work started; security and budget revocations still take effect immediately.

### Delegation policy, Decisions, and usage estimates

- **Briefs and chunking:** Briefs declare a size (`small`, `medium`, or `large`) and optional parent chunks. Delegation refuses targets that violate model allow/deny lists, Brief size limits, depth limits, or concurrency limits. Costly agent features default to disabled (except Codex goals, which default to allowed), and disabled trigger words never appear in generated prompts.
- **Decisions:** Plan-scoped numbered records keep an immutable revision per edit. Superseding a Decision marks linked documentation stale so documentation checks flag affected pages.
- **Usage ledger:** Deduplicated usage observations roll up per Execution using exact decimal pricing from time-versioned route prices; cost remains unset while any observation is unpriced. Usage and budget readouts are always labeled as estimates — 876 Billing owns real charges.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/preferences" %}
Preference definitions live in `sdk/src/preferences/catalog.ts`, profiles in `sdk/src/preferences/profiles.ts`, and resolution in `sdk/src/preferences/resolver.ts`. Extensions can register extra preference definitions through the build-time `preferenceDefinitions` API slot without colliding with Community keys. See the Internals preferences resolution page for exact key names, revision conflicts, and delegation hooks.

{% source path="sdk/src/preferences/catalog.ts" symbol="PREFERENCE_CATALOG" role="owner" /%}
{% source path="sdk/src/preferences/profiles.ts" symbol="PREFERENCE_PROFILES" role="owner" /%}
{% source path="sdk/src/preferences/resolver.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/preferences/preferences.service.ts" role="owner" /%}
{% decision id="D01" plan="preferences-and-planning-records" status="accepted" summary="Typed choices live in Preferences; wording lives in Guidance" /%}
{% /under-the-hood %}

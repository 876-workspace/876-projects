# Review 90: make the plan more useful (ideas, not code)

**Worker:** Gemini (planning and product review). **Output:** one file,
`plans/releases-and-shared-rules/reports/90-feature-review-report.md`. Do not edit any other file. Do not write code.
Do not run builds, tests, git commands that change anything, or deploys.

## Why you are asked

The plan in this folder is correct but mechanical: it records versions, releases, deployments and shared rules, and it
works. The owner wants it to be **genuinely useful and feature-rich** for the people and AI agents who will use 876
Projects every day, without becoming cluttered. You are good at seeing what makes a product delightful and complete.
Think like the product lead of a tool that teams would choose over Linear, GitHub Releases, Jira versions and
LaunchDarkly-style release dashboards.

## Read

1. `plans/releases-and-shared-rules/plan.md` (all of it).
2. Every file in `plans/releases-and-shared-rules/decisions/`, `briefs/`, `guidance/`.
3. To avoid proposing what already exists: `docs/architecture/editions-feature-map.md`,
   `docs/projects/domain-model.md`, `docs/projects/modern-work-vocabulary/terminology.md`,
   `docs/projects/software-vocabulary.md`, `docs/architecture/projects-preferences.md`,
   `docs/architecture/projects-guidance.md`, `docs/architecture/projects-progressive-documentation.md`, and the folder
   names under `src/features/` and `apps/api/src/modules/` (names only).
4. `docs/projects/linear-compatibility/` (what 876 already mirrors from Linear).

## Constraints the ideas must respect

- 876 Projects is a **surface**: project management, documentation and delivery records. It is not CI, a package
  registry, a hosting provider or a feature-flag service. It reads what those tools produce and adds decisions,
  context and visibility.
- 876 **records any workflow and never forces one**. Checks and gates are organisation settings, off by default.
- Everything is version 0: software `0.x.y`, format versions `0`. HTTP routes stay `/v1/`. No compatibility layers.
- Reuse existing records (Projects, Goals, Issues, Plans, Decisions, Runs, Executions, Reports, Software entities,
  docs pages, guidance, preferences, Verification) before proposing a new one.
- Community (open source, self-hosted) and Cloud (876's hosted edition) share one implementation; Cloud only adds
  hosted providers and 876-specific management.
- AI agents are first-class users: each idea should say what an agent sees or can do (MCP tool, guidance, context).

## What to produce

### Part 1: Ideas (aim for 30–50)

Cover at least these areas, and add any others you think matter:

- release planning and decision-making (what to ship, when, readiness);
- release notes, changelogs, "What's new" in the product, store text, translations, audiences;
- deployments, environments, rollbacks, incidents, health after release;
- SDKs and their consumers: adoption, "behind" views, breaking-change impact, deprecations, migration help;
- shared rules, skills and agent instructions across Projects and repositories: authoring, drift, review, rollout of a
  rule change;
- the Software map and docs as they relate to releases (docs freshness per release, API reference per version);
- the monorepo split and multi-repository work;
- agent experience: what an AI agent should be told or be able to do at release time;
- reporting and insight: cadence, lead time, change failure rate (DORA), what customers received this month;
- customer-facing surfaces (Client Portal in Cloud, public changelog pages, subscriptions to a product's releases).

For each idea, a block in exactly this shape:

```
### I<n>. <name>
- Problem: <whose problem, in one or two sentences>
- What it does: <behaviour, concretely: which page, which record, which MCP tool or CLI command>
- Builds on: <existing records/features it reuses>
- New things needed: <new fields/records/tools, or "none">
- Edition: Community | Cloud | both
- Size: S | M | L
- Clutter risk: low | medium | high, and how to keep it low
- Open source to leverage: <project names and how, or "none">
- Plan fit: <which existing phase it extends, or "new phase">
```

### Part 2: What to learn from Linear

How Linear handles the nearby problems: its changelog and release communication, Project updates, Initiatives, Cycles,
GitHub/GitLab integration (branch names, PR-driven status changes, magic words), Triage, Insights, and anything
release-related it ships. For each: what Linear does, what 876 already has (from step 3–4), and what 876 should adopt,
improve or deliberately not copy. **Mark every Linear fact you are not sure is current with "(unverified)".** Do not
invent features.

### Part 3: Open source to leverage

A table of open-source projects relevant to this plan (release tooling, changelog generation, conventional commits,
dependency updates, SBOM/provenance, monorepo splitting, status pages, feature flags, docs versioning), with: what it
does, how 876 would use it (read its output, wrap it, recommend it), and the licence if you know it.

### Part 4: Your top 10

The ten ideas you would build first, in order, with one line each on why.

## Done when

The report has Parts 1–4, at least 30 ideas in the exact block shape, and nothing else in the repository changed.

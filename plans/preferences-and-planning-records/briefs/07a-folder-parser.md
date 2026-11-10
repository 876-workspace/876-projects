# Phase 7a: Planning folder parser (SDK, pure)

Size: S. Worker: Gemini (agy2). Index: `briefs/07-folder-import-export.md`. Depends on nothing (pure code).

## Goal

`parsePlanningFolder(files)` turns the files of a planning folder into a typed model: plan, phases, Briefs (with parents), Decisions, reports, attachments and problems. Proven by the SDK tests below, which use the real `plans/agent-delegation` folder as a fixture.

## Context

- Folder standard (`plan.md` §6.1):
  - `plan.md`;
  - `briefs/00-shared-rules.md`, `briefs/NN-slug.md`, `briefs/NNa-slug.md`;
  - legacy `chunks/NNa-slug.md` (from `plans/agent-delegation`), which are child Briefs too;
  - `reports/<brief stem>-report.md`;
  - `decisions/Dnn-slug.md`;
  - optional `research/`, `guidance/`, `verification/`, `references/` (attachments) and `tools/` (skipped);
  - `manifest.json`.
- Front matter: YAML between leading `---` lines. Briefs may have `{ phase, size, target, parent, parentSections, scopePaths, forbiddenPaths, dependsOn }`, decisions `{ id, status, date, decided-by, supersedes, amended-by }`, and reports `{ brief, status, result, worker: { harness, account, model, effort }, started, ended, attempt }`.
- Older files (agent-delegation) have **no** front matter. Decisions there use `Status: accepted (…)` on a line, and reports use `Status: complete` and `Worker: <harness> / <model> / <effort>` lines. Parse those as fallbacks (step 3).
- The SDK has no YAML dependency. Check `sdk/package.json`; if `yaml` (eemeli) is already a dependency of any workspace package (`grep -rn '"yaml"' */package.json package.json apps/*/package.json`), add it to the SDK at that exact version. If none is, write a minimal parser for the subset used here (scalars, quoted strings, `[a, b]` flow lists, nested maps of scalars, `- item` block lists) and test it.
- `sdk/src/decision-mentions.ts` (04c) for module style.

## Scope

You may change only: `sdk/src/planning-folder.ts` (new), `sdk/src/planning-folder.test.ts` (new), `sdk/package.json`, `sdk/public-exports.json` (subpath `./planning-folder`), and `sdk/src/front-matter.ts` (new, only if you write the minimal YAML parser).

## Steps

1. **Types** (export all):

```ts
export type FolderFile = { path: string; content: string }
export type ParsedBrief = {
  path: string; key: string; number: number; letter: string | null; slug: string
  title: string; size: 'small' | 'medium' | 'large' | null
  parentKey: string | null; parentSections: string[]
  scopePaths: string[]; forbiddenPaths: string[]; dependsOn: string[]
  isSharedRules: boolean; body: string
}
export type ParsedDecision = {
  path: string; number: number; title: string
  status: 'proposed' | 'accepted' | 'rejected' | 'superseded'
  supersedes: number | null; body: string
  sections: { context: string; decision: string; rationale: string; alternatives: string; consequences: string; verification: string }
}
export type ParsedReport = {
  path: string; briefKey: string
  status: 'complete' | 'partial' | 'blocked' | 'unknown'
  result: string | null
  worker: { harness: string; account: string | null; model: string; effort: string | null } | null
  attempt: number; started: string | null; ended: string | null; body: string
}
export type ParsedFolder = {
  plan: { title: string; body: string } | null
  briefs: ParsedBrief[]; decisions: ParsedDecision[]; reports: ParsedReport[]
  attachments: FolderFile[]; manifest: unknown | null
  problems: { path: string; message: string }[]
}
export function parsePlanningFolder(files: readonly FolderFile[]): ParsedFolder
```

2. **Paths and names** (relative to the folder; normalize `\` to `/`):
   - `plan.md` → `plan`, with title from the first `# ` heading (without the leading `#`), else `'Plan'`.
   - `briefs/*.md` and `chunks/*.md` → Briefs. File name regex: `/^(\d{2})([a-z]?)-([a-z0-9-]+)\.md$/`. `key` = the file stem (for example `05a-route-health`), `number` = the integer, `letter` = the letter or null, `slug` = the rest.
     - `isSharedRules` = number `0` and slug `shared-rules`.
     - `title` = the first `# ` heading.
     - `parentKey`: front matter `parent`, else for a letter file the key of the brief file with the same number and no letter (search all Brief files). If none exists, add a problem `Child brief has no parent phase brief.`
     - A non-matching name is a problem `Brief file name must be NN-slug.md or NNa-slug.md.` and is skipped.
   - `decisions/*.md`: regex `/^D(\d{2,3})-([a-z0-9-]+)\.md$/`. Title = the first `# ` heading, with any `Dnn:`, `Dnn —` or `Dnn -` prefix removed.
     - Status: front matter `status`; else a line matching `/^Status:\s*(proposed|accepted|rejected|superseded)/im`; else a `## Status` section whose first word is one of them; else `proposed`.
     - Sections: by heading (case-insensitive) `Context`, `Decision`, `Rationale` (or `Why`), `Alternatives considered` (or `Alternatives`), `Consequences`, `Verification`; empty string when missing.
     - `supersedes`: the number in front matter `supersedes` (for example `D03` → 3).
   - `reports/*-report.md`: `briefKey` = the file name without `-report.md`.
     - Status: front matter, else `/^Status:\s*(complete|partial|blocked)/im`, else `unknown`.
     - `worker`: front matter `worker`; else a line `/^Worker:\s*([^/\n]+?)\s*\/\s*([^/\n]+?)(?:\s*\/\s*([^\n]+))?\s*$/im` → harness, model, effort (account null).
     - `attempt` = front matter `attempt` or 1.
   - `manifest.json` → `JSON.parse` (a problem on failure).
   - `research/`, `guidance/`, `verification/`, `references/`, and any other folder except `tools/` → `attachments`. `tools/` is ignored.
   - Any other top-level file is an attachment.
3. **Front matter**: strip it from `body`. When absent, `body` is the whole file.
4. Sort `briefs` by number, then letter (null first); `decisions` by number; `reports` by `briefKey`.

## Tests to write

1. **Fixture test:** read every file under `plans/agent-delegation/` with `fs` (path relative to the test file: `../../plans/agent-delegation`; skip `tools/`). Assert:
   - the plan title starts with `Agent delegation`;
   - 12 phase briefs (`00`–`11`) with `00-shared-rules` flagged;
   - every `chunks/*.md` file is a child with the right `parentKey` (for example `05a-delegations-api` → `05-managed-delegation-and-routing`);
   - 18 decisions, D12 `accepted`, and D15's title without its prefix;
   - every report's `briefKey` matches a Brief or chunk key;
   - no problems, except chunk files without a phase brief (list any in the test).
2. **Front-matter test:** a brief with `size: small`, `parent: 05-x`, `parentSections: [Contracts, Steps]`, a decision with `status: accepted` and `supersedes: D03`, a report with a `worker` block. All fields parse.
3. A bad brief name gives the exact problem message.

## Done when

- `pnpm --filter @876/projects exec vitest run src/planning-folder.test.ts` passes. Observed.

## Not in this brief

Writing to 876 (07b). CLI and MCP (07c).

## Report

`plans/preferences-and-planning-records/reports/07a-folder-parser-report.md`.

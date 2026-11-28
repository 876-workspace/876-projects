# Phase 4: Decisions and glossaries are written in Git and readable in Projects

## Goal
An agent finds the terms and decisions in the repository; the owner reads, searches and follows them in Projects.

## Issues
PROJ-133.

## Formats
Decision, `.agents/adr/NNNN-slug.md`: a title line and one paragraph of one to three sentences: context, choice, reason. Optional `status` front matter, `## Considered options`, `## Consequences`. Written only when hard to reverse, surprising and a real trade-off.
Glossary, `GLOSSARY.md`: `# Context`, one or two sentences, `## Language`, then `**Term**:` with one or two sentences and `_Avoid_:` words. No implementation. `GLOSSARY-MAP.md` at the root of a repository with several contexts.

## Work
1. `eight76 knowledge sync` (beside `cli/src/guidance-sync.ts`) reads the files on the default branch and sends path, commit, hash and parsed content. The daemon runs it after main moves (`cli/src/daemon/local-tools-refresh.ts` shows where).
2. Server: match by stable ID stored in `projects_knowledge_sources`; a moved file with the same hash is a rename; a missing file marks the source missing and keeps the record; content that cannot be parsed is reported with line and reason; a Git-owned record is read-only through API, MCP and web.
3. Repository split: changing a source's repository keeps the record and its history.
4. Screens: Glossary per project and shared, with search, words to avoid and links; Decisions list and page with the new body. A glossary term in docs and decisions shows its definition on hover and on tap.
5. Guidance: replace the Decision template and planning text; the rule that forbids repository documentation names these three exceptions. Edit the shared charter through `eight76 guidance`, not by hand in each repository.
6. Seed, for the owner to correct: monorepo `GLOSSARY-MAP.md`, `apps/invoice/GLOSSARY.md`, `packages/billing/GLOSSARY.md`, root shared terms; 876-projects `GLOSSARY.md`. About 25 terms each at most, from code and screens. Promote at most 20 existing decisions that pass the three tests.

## Verification
Sync twice changes nothing; rename, edit, delete, bad file and split fixtures; edit refused with a message naming the file; hover and tap in a browser; instruction checks in both repositories.

## Report
`reports/04-decisions-and-glossary-report.md`

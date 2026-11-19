# Phase 0b: Inventory of repo docs and plan folders (read only)

Role: researcher. Model: Gemini Argon high. Owns: `plans/ecosystem-docs-engine/research/inventory.md` only. Changes no code and deletes nothing.

## Objective
A ledger the Phase 7 writers use to move every repo doc and plan into 876 Projects.

## Steps
1. List every file under `/root/projects/876/docs`, `/root/projects/876/apps/docs/src`, `/root/projects/876-projects/docs`, and every folder under `/root/projects/876/plans` and `/root/projects/876-projects/plans` (folder level for plans; do not list files inside plan folders except plan.md).
2. For each doc file, read only its title and first 20 lines. Record: path, title, owning application (Invoice, Billing, Core, Console, Communications, Documents, Storage, Projects Community, Projects Cloud, Projects CLI/SDK/MCP, Work, Time, Widgets, CRM, Enterprise, other), 876 Projects project key if you can find it (call `projects_read` resource project action list), the code paths it describes (search for the named modules), and one class:
   - `rewrite`: describes current code that needs a page.
   - `generated`: an API, schema or error list a collector can produce.
   - `history`: a past decision, migration or handoff; becomes a Decision or plan record, no page.
   - `obsolete`: describes removed or frozen code; delete.
3. For each plan folder: slug, title from plan.md, whether its work is merged (search `git log --oneline --grep` for its slug or phase commits in that repo), whether it is already in 876 Projects (`projects_read` resource plan action list with a search on its title), owning project key.
4. Write the ledger as two tables (docs, plans) plus counts per application and class.

## Proof
`wc -l` of the ledger and the counts per class. Every path from step 1 appears exactly once.

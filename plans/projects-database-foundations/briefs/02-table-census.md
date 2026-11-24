# Phase 2: Every table has a verdict

## Goal
A row for each of the 274 tables so the owner can decide what stays.

## Work
Read code only. For every model: feature it serves; files that write it; files that read it; screen, API or MCP surface; which product decision asked for it (Plan or Decision if found); overlaps with another model; verdict keep, merge into X, split, or remove; confidence; what breaks if wrong. Check especially: teams against project members and collaborators; plan documents against plan artifacts; development links, work item development links and code pull requests; external work item, publication and comment tables; custom fields for issues, goals, projects and modules; templates and template versions; docs baselines, collector snapshots and generated sources; agent transcripts, traces and runtime events; `projects_local_*`; preference and guidance tables. List JSON columns that code filters on.

## Output
`research/table-census.md`: the table, then at most 15 owner decisions ordered by rows of code removed. Never call a table unused because it is empty. No edits to code.

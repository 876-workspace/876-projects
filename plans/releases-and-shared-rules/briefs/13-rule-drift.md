# Phase 13: rule drift table (read-only)

**Worker:** Argon high on claudebox. **Repositories:** both, read only (on claudebox: clone the monorepo read-only to
`/root/projects/876-ro` with `git clone --depth 1`, delete it afterwards). **Output:** the report only.

## Goal

For every file under `.agents/rules/` and `.agents/skills/` in either repository, enough information for the
orchestrator to decide one canonical text and where it applies.

## Produce

One table row per relative path (union of both repositories):

| Column     | Content                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path       | relative to `.agents/`                                                                                                                                      |
| where      | both-identical, both-different, monorepo-only, community-only                                                                                               |
| lines      | line counts (monorepo / community)                                                                                                                          |
| topic      | one line: what the rule governs                                                                                                                             |
| difference | for both-different: a summary of each hunk ("community adds §X about Y", "monorepo says Netlify, community says Vercel"). Quote at most two lines per hunk. |
| applies to | which code it is about: `projects` (Projects Community/Cloud only), `platform` (monorepo services/apps only), `all`                                         |
| references | other rule files or paths it links that do not exist in the other repository                                                                                |

Then:

1. The list of index files (`rules/*/index.md`, `rules/index.md`) and how their rows differ.
2. Root instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) in both: which sections are shared, which repo-specific.
3. Skills: each `SKILL.md` with its frontmatter `name` and `description`, and which repository-specific commands it runs.

Do not propose canonical text. Do not edit anything.

## Done when

Every path appears once; the three lists exist.

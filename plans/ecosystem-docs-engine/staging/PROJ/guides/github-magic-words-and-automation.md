---
title: GitHub magic words, links, and development automation
summary: How branches, pull requests, commits, smart commits, and deployment statuses link to Issues and drive workflow automation.
layer: guides
kind: feature
sources:
  - apps/api/src/modules/development-links/magic-words.ts
  - apps/api/src/modules/development-links/smart-commits.ts
  - apps/api/src/modules/development-links/team-new.ts
  - sdk/src/branch-name.ts
replaces:
  - /root/projects/876-projects/docs/projects/github-magic-words.md
---

# GitHub magic words, links, and development automation

876 Projects connects GitHub branches, pull requests, commits, and deployments to Issues automatically using case-insensitive magic words and tenant-verified identifiers, then runs guarded automation rules on pull request and commit transitions.

## In plain words

Mention an Issue identifier with a keyword in a branch name, pull request title, pull request body, or commit message to link that GitHub object to the Issue. Depending on the keyword tier, merging the pull request or landing the commit on the default branch advances the Issue automatically. Built-in safety guards prevent older replays, multiple open pull requests, or backward transitions from moving Issues unexpectedly.

## How to use it

### Magic-word grammar

Place a keyword (with an optional colon) before one or more Issue identifiers separated by commas, `and`, `&`, or whitespace. Matching is case-insensitive.

| Tier | Keywords | Effect |
| --- | --- | --- |
| Closing | `close`, `closes`, `closed`, `closing`, `fix`, `fixes`, `fixed`, `fixing`, `resolve`, `resolves`, `resolved`, `resolving`, `complete`, `completes`, `completed`, `completing`, `implement`, `implements`, `implemented`, `implementing` | Links the object and allows merge or default-branch commit rules to complete the Issue |
| Non-closing | `ref`, `refs`, `references`, `part of`, `contributes to`, `toward`, `towards` | Links the object; never completes the Issue on merge or default-branch commit |
| Relation | `relates to`, `related to` | Links the object; never triggers development automation |
| Skip | `skip`, `ignore` | Suppresses automatic linking for that Issue in that object |

### Where identifiers are read

| Source | How identifiers are interpreted |
| --- | --- |
| Branch name | Bare identifier counts as `closing` (case-insensitive) |
| Pull request title | Magic words first, then bare identifiers as `closing` |
| Pull request body | Magic words first, then bare identifiers as `relation` |
| Commit message | Magic words only; bare identifiers never link a commit |

- **Skip wins per pull request:** Writing `skip <KEY>-1` overrides every other tier for that Issue in that pull request and retracts an automatic link (manual links stay intact).
- **Explicit words outrank bare identifiers:** Writing `Part of <KEY>-1` in a pull request body prevents a branch named `<key>-1-feature` from closing that Issue.
- **Code and quotes ignored:** Fenced code blocks, inline code, blockquotes, and HTML comments are stripped before matching. At most 20 identifiers are read per object.
- **Unlinking stays unlinked:** Removing an automatic GitHub link records a suppression so webhook replays do not re-link it; manually linking it again clears the suppression.

### Generated branch names

Projects default to `{identifier}-{slug}` for generated branch names. Project settings can customize the format using `{identifier}` once, optional `{slug}` once, and characters from `A-Z`, `a-z`, `0-9`, `/`, `_`, `.`, and `-`. Creating a branch from an Issue branches off the repository's default branch and links it automatically.

## How it works

### Development automation triggers and guards

Automation rules respond to pull request state transitions (`drafted`, `opened`, `ready`, `review-requested`, `approved`, `changes-requested`, `ready-for-merge`, `checks-passed`, `checks-failed`, `merged`, `closed`), branch creation/copy events, and default-branch commits. Pull requests closed with the `externally-merged` label count as merged.

New development rules start disabled in **shadow** mode so teams can inspect simulated runs before switching them to **active** mode. When multiple rules match, the most specific rule wins (project + exact branch, project + regex branch, team + branch, project-wide, team-wide, workspace, then priority, then age).

Three safety guards protect every transition:

- **Final-PR gate:** A merge only completes an Issue when no other closing-tier pull request for that Issue remains open (closed-unmerged pull requests do not block).
- **Forward-only progression:** Automation moves Issues forward across workflow categories (`backlog` to `unstarted` to `started` to `completed`) and never moves a canceled Issue or regresses a state.
- **Mapped assignment:** Assigning the GitHub actor requires an explicit GitHub account link (never name matching) and preserves an existing assignee unless overwrite is enabled.

### Optional GitHub writes, smart commits, and PR-created Issues

All four features below are **off by default** per project:

- **Linkback comments:** Posts one comment per pull request and Issue containing only the identifier and link (never internal title or description).
- **Cancel closes pull requests:** Canceling an Issue closes open pull requests linked exclusively to that Issue by closing or non-closing links.
- **Smart commits:** On default-branch pushes only, linked GitHub authors with edit permission can run `#comment ...`, `#time 2h 30m`, and `#done` inline in commit messages (deduplicated per commit, Issue, and command).
- **PR-created Issues (`{TEAM}-NEW`):** Including `{TEAM}-NEW` in a pull request body creates one Issue from the sanitized pull request title and links the pull request as `closing` (idempotent per pull request and Team/Project).

### Deployment links

GitHub deployment status webhooks automatically attach or update deployment links (`environment`, `status`, and URL) on Issues connected to pull requests whose head or merge commit matches the deployed SHA.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/development-links" %}
Magic-word parsing runs inside webhook ingress (`apps/api/src/modules/development-links/magic-words.ts`, `smart-commits.ts`, `team-new.ts`) so raw PR bodies and commit messages are discarded before queueing. See the GitHub development links and webhooks Internals architecture page for precedence, regex caps, tombstones, and webhook processing.

{% source path="apps/api/src/modules/development-links/magic-words.ts" symbol="parseMagicWords" role="owner" /%}
{% source path="apps/api/src/modules/development-links/smart-commits.ts" symbol="parseSmartCommitCommands" role="owner" /%}
{% source path="apps/api/src/modules/development-links/team-new.ts" symbol="extractTeamNewKeys" role="owner" /%}
{% source path="sdk/src/branch-name.ts" role="owner" /%}
{% /under-the-hood %}

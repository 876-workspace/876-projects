# GitHub magic words, links and development automation

How a branch, pull request or commit becomes an Issue link, and what that link
may do. Implemented by `development-links` (the only link writer), `code`
(ingress and pull request state) and `automation` (rules).

## Grammar

A magic word followed by one or more Issue identifiers sets the tier of each
identifier. Matching is case-insensitive. A word may be followed by a colon.
Identifiers join with commas, `and`, `&` or whitespace.

| Tier | Words | Effect |
| --- | --- | --- |
| Closing | close, closes, closed, closing, fix, fixes, fixed, fixing, resolve, resolves, resolved, resolving, complete, completes, completed, completing, implement, implements, implemented, implementing | Links; may complete the Issue |
| Non-closing | ref, refs, references, part of, contributes to, toward, towards | Links; never completes |
| Relation | relates to, related to | Links; never automates |
| Skip | skip, ignore | No link for that Issue in that object |

A skip wins over every other tier for that Issue in the same pull request. It
retracts an automatic link and leaves no tombstone. It does not remove a manual link.

## Where text is read

| Source | Reading |
| --- | --- |
| Branch name | Bare identifier, closing. The identifier is lowercase-insensitive |
| Pull request title | Magic words, then bare identifiers as closing |
| Pull request body | Magic words, then bare identifiers as relation |
| Commit message | Magic words only. A bare identifier never links a commit |

Explicit words outrank bare identifiers: `Part of PROJ-1` in the body keeps a
branch named `proj-1-...` from closing PROJ-1. Among explicit words the
strongest tier wins. Resolver order for the recorded source: manual,
generated-branch, branch, title, words in the body, bare identifiers in the
body, commit words. A manual link is never reclassified by a webhook.

Text is read only inside the signed webhook at receipt. Fenced code, inline
code, blockquotes and HTML comments are removed first. Only
`{identifier, tier, source}` is queued and stored; titles and bodies are not.
At most 20 identifiers are read per object.

## Resolving identifiers

Candidates from one object are resolved in a single query against the
tenant's project keys and `IssueIdentifierAlias`. A candidate whose prefix is
not a project key or alias prefix in that tenant (`UTF-8`, `SHA-256`) costs
nothing and never links. Another tenant's identifiers never resolve.

## Unlinking

Removing a GitHub link writes a `DevelopmentLinkSuppression` tombstone for the
Issue and object. A repeated webhook does not relink it. A manual relink
deletes the tombstone. Manual links default to the relation tier.

## Branch names

`GitHubProjectConfig.branchFormat` defaults to `{identifier}-{slug}`. A
template needs `{identifier}` once, may use `{slug}` once, and may contain
`A-Z a-z 0-9 / _ . -`. The shared formatter is `@876/projects/branch-name`;
the single Issue read returns `branchName` from it, and the web app uses the
same function. Creating a branch (`POST .../issues/:issue/code/branch`, needs
`projects.edit`) branches from the repository default branch, links it as the
`generated-branch` source, is audited as `issue.branch_created`, and is
blocked with `projects/github-integration-removed` on a removed or suspended
installation. `POST .../code/branch-copied` fires `development.branch.copied`.

## Automation

Triggers: `development.branch.created`, `.branch.copied`,
`.pull-request.drafted|opened|ready|review-requested|approved|changes-requested|ready-for-merge|checks-passed|checks-failed|merged|closed`
and `development.commit.default-branch`. Events derive from state transitions
of the stored pull request, so replays and older observations fire nothing.
A PR closed with the `externally-merged` label counts as merged.

Tier gates: relation links never automate; non-closing links never fire
`merged` or `commit.default-branch`. A commit completes work only through a
closing word and only when it reaches the default branch.

Rules carry `mode` (`active` or `shadow`), `priority`, `teamId` and
`developmentConditions` (target and source branch, exact or regex; repository;
draft). New development rules are created `shadow`, disabled. A shadow rule
writes an `AutomationRun` with status `SHADOW_ONLY` and changes nothing; its
`skipReason` shows what the gate or guard would have blocked.

Precedence, highest first: project + exact branch, project + regex branch,
team + branch, project-wide, team-wide, workspace; then `priority`, then age.
Active and shadow rules are selected separately. One rule is applied. A
`no-action` rule is valid and wins by precedence. `POST
/automation-rules/preview` evaluates a sample event and writes nothing.

Regex conditions are anchored to the whole branch name, capped at 200
characters, and rejected at save when they use backreferences, lookaround,
nested or alternating repeated groups, repeats over 100, or more than three
unbounded quantifiers.

Guards, applied to current state when the event is handled:

- Final-PR gate: a merge moves the Issue only when no other closing-tier pull
  request linked to it is open. Closed-unmerged pull requests do not block.
- Forward-only: by workflow category, backlog, unstarted, started, completed.
  Equal or earlier targets are skipped. A canceled Issue is never moved.
- Assignment (`assign-github-actor`) resolves the GitHub account through
  `GitHubUserLink`, never by name. It skips with a reason when unmapped and
  keeps an existing assignee unless `overwrite` is set.

Every outcome is an `AutomationRun`, unique per rule, delivery and Issue, with
`selectedReason` and `skipReason`. State changes use the Issue service as the
`integration:github` system actor.

## Opt-in GitHub writes

Both are off by default per project (`GitHubProjectConfig`) and need GitHub
write permission on the installation.

- `linkbacksEnabled`: one comment per pull request and Issue with the
  identifier and a link, never the title or description, led by a hidden
  `<!-- 876-linkback:<issue> -->` marker.
- `cancelClosesPullRequests`: canceling an Issue closes open pull requests
  linked only to it by a closing or non-closing link.

A missing permission or a removed installation is a final, audited outcome
(`issue.github_linkback`, `issue.github_cancel_closes_pull_request`); other
provider errors retry with the event.

## Smart commits and PR-created Issues

Both are off by default per project (`GitHubProjectConfig.smartCommitsEnabled`
and `GitHubProjectConfig.teamNewEnabled`).

- **Smart commits** (`PROJ-1 #comment ...`, `#time 2h 30m`, `#done`) execute only
  on default-branch pushes:
  - Commands are parsed at webhook receipt after stripping fenced code, inline
    code, and blockquotes; raw commit messages are never stored in queued receipts.
  - The commit author is resolved through `GitHubUserLink`
    (`resolveUserByGitHubId`). Unlinked GitHub authors are ignored (never
    executed anonymously).
  - The linked user must have edit permission in the connection's tenant.
  - Execution is deduplicated per `(tenantId, commitSha, issueId, command)` in
    `GitHubSmartCommitExecution`, making webhook replays a no-op.
  - Commands invoke `comments.create`, `time.createTimeEntry`, and
    `issues.update` as the linked user.
- **PR-created Issues (`{TEAM}-NEW`)**:
  - When `teamNewEnabled` is set on the target Team/Project's
    `GitHubProjectConfig`, a `{TEAM}-NEW` token in a pull request body creates
    an Issue from the sanitized pull request title and links the pull request as
    `closing` (`referenceSource: 'team-new'`).
  - Creation is idempotent per pull request and Team/Project scope.

## Deployment links

`deployment_status` webhooks update or create a `kind: deployment` development
link on Issues linked to pull requests matching the deployed SHA (`headSha` or
`mergeCommitSha`), recording `environment`, `status`, and `url` in metadata with
timestamp ordering so out-of-order and replayed deliveries are safe.

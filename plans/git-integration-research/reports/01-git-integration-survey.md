# Git integration feature survey for 876 Projects

## Summary

876 Projects already has a substantial GitHub-first integration stack built across `apps/api/src/modules/development-links/`, `sdk/src/resources/code.ts`, `sdk/src/resources/external-work-items.ts`, `sdk/src/branch-name.ts`, and `src/app/(app)/settings/integrations/github/`. Today it supports GitHub App repository management, manual and automatic development links (`branch`, `pull-request`, `commit`, `deploy`, `deployment`), 4-tier magic-word parsing, configurable branch-name formatting with copy and GitHub branch creation, 14 development automation triggers with shadow mode, signed-merge auto-close with post-merge Docs reconciliation, PR summaries with review/check/preview rollups and server-side merge readiness, in-app PR merging, linkbacks, cancel-closes-PRs, opt-in smart commits (`#comment`, `#time`, `#done`), `{TEAM}-NEW` PR-to-Issue creation, GitHub user mappings, and formal GitHub Issues publication/sync.

The main gaps compared with Linear, T3 Code, and other Git/issue-tracking ecosystems fall into six areas:

1. **In-app code review and diffs** (Linear Diffs/Reviews and T3 Code): viewing line-by-line diffs, leaving/syncing inline review comments, marking files viewed, AI review guides, and a dedicated Reviews queue + Inbox notifications for PR review requests and CI failures.
2. **Additional Git hosts and self-hosted instances**: GitHub Enterprise Server, GitLab (Cloud and Self-Managed), Bitbucket (Cloud and Data Center), Azure DevOps (Repos and Pipelines), and Gitea/Forgejo.
3. **Agent-native Git workflows** (T3 Code and Linear Agents): per-thread Git worktree isolation, turn-based Git checkpointing and turn-scoped diffs, one-button commit/push/PR creation with configurable commit/PR style, PR watching/babysitting that wakes an agent on check failures or new reviews, and stripping agent co-author trailers on merge.
4. **Stacked pull requests and merge queues** (Graphite, GitHub, Linear, T3 Code): stack layer visualization on Issues and PRs, merge-queue status tracking, and merge/rebase stack actions.
5. **CI/CD, deployment, and error-tracking depth** (GitHub Actions, Sentry, Jira Dev Panel): workflow dispatch/rerun and live CI log previews, feature-flag rollout links, and Sentry suspect-commit / release-tracking links.
6. **Personal automation ergonomics** (Linear): per-user preferences to auto-assign and start an Issue on branch copy/PR open, and richer PR/commit link previews and unfurling.

## Projects today

| Capability | Status | File paths and current behavior |
| --- | --- | --- |
| GitHub App connection, repository sync & health | built | `sdk/src/types/code.ts`, `sdk/src/resources/code.ts`, `src/app/(app)/settings/integrations/github/page.tsx`, `src/app/(app)/settings/integrations/github/_components/github-integration-data.tsx` — installation state, missing permissions/events, webhook health, repository enable/disable, project-repo associations. |
| Manual development links CRUD | built | `apps/api/src/modules/development-links/development-links.routes.ts`, `development-links.schemas.ts`, `sdk/src/resources/development-links.ts` — list, create, update, delete links of kind `branch`, `pull-request`, `commit`, `deploy`, `deployment` with `tier` (`closing`, `non-closing`, `relation`). |
| Automatic GitHub webhook linking & suppression | built | `apps/api/src/modules/development-links/development-links.webhook.ts` — links branches, PRs, and commits from verified connections; honors `skip` tier and per-issue suppression; rewrites URLs on repository rename. |
| Magic words & identifier parsing | built | `apps/api/src/modules/development-links/magic-words.ts` — 4 tiers (`closing`, `non-closing`, `relation`, `skip`), strips fenced/inline code, blockquotes, and HTML comments; precedence `manual > generated-branch > branch > title > title-keyword > body-keyword > body > commit-keyword`; commits link only on explicit magic words. |
| Branch name format, copy signal & GitHub branch creation | built | `sdk/src/branch-name.ts`, `sdk/src/resources/code.ts`, `apps/api/src/modules/development-links/development-links.webhook.ts` — per-project `branchFormat` (`{identifier}`, `{slug}`), `branchCopied` emits `development.branch.copied`, `createBranch` creates branch on GitHub from default branch. |
| Development workflow automation rules & shadow mode | built | `apps/api/src/modules/development-links/development-links.webhook.ts`, `sdk/src/types/code.ts`, `sdk/src/resources/code.ts`, `sdk/src/resources/automation-rules.ts` — 14 triggers (`branch.copied`, `branch.created`, `commit.default-branch`, `pull-request.drafted/opened/ready/review-requested/approved/changes-requested/ready-for-merge/checks-passed/checks-failed/merged/closed`), workspace/project/team scope, target-branch and regex filters, shadow results, suggested rules, rule preview. |
| Signed merge auto-close & post-merge Docs reconciliation | built | `apps/api/src/modules/development-links/development-links.github.ts` — `reconcileSignedMerge` advances closing-linked Issues to `done` and returns linked Run IDs for post-merge Docs reconciliation. |
| Pull request summary, reviews/checks rollup, file list & merge from Projects | built | `sdk/src/types/code.ts`, `sdk/src/resources/code.ts` — `pullRequestSummarySchema` (state, draft, diff stats, review rollup, reviewers, checks rollup, unresolved checks, preview URLs), `pullRequestFiles` (names and line counts up to 300), server-computed `readiness` (optional `requireVerificationForMerge`), `mergePullRequest` (`merge`/`squash`/`rebase`) gated by `allowMergeFromProjects`. |
| Pull request linkbacks & cancel-closes-PRs | built | `sdk/src/types/external-work-item.ts`, `sdk/src/types/code.ts` — per-project `linkbacksEnabled` and `cancelClosesPullRequests` configuration flags. |
| Deployment and preview URL linking | built | `apps/api/src/modules/development-links/development-links.webhook.ts`, `sdk/src/types/code.ts` — `linkDeploymentToPullRequestIssues` links `kind: 'deployment'` by SHA with replay-safe `observedAt`; `previews` array on `codePullRequestSchema`. |
| Smart commits (`#comment`, `#time`, `#done`) | built | `apps/api/src/modules/development-links/smart-commits.ts`, `development-links.webhook.ts`, `smart-commit-access.ts` — opt-in per project (`smartCommitsEnabled`), verified author-equals-pusher via `GitHubUserLink`, Core permission checks, idempotent per-command claim. |
| Create Issue from PR (`{TEAM}-NEW`) | built | `apps/api/src/modules/development-links/team-new.ts`, `development-links.webhook.ts` — opt-in per project (`teamNewEnabled`), linked-user gated, idempotent claim lease, links PR as `closing`. |
| GitHub user identity mapping | built | `sdk/src/resources/code.ts`, `sdk/src/types/code.ts` — `listUserLinks`, `createUserLink`, `deleteUserLink`. |
| GitHub Issues publication & two-way sync | partial | `sdk/src/types/external-work-item.ts`, `sdk/src/types/formal-issue.ts`, `sdk/src/resources/external-work-items.ts`, `src/app/(app)/settings/github/page.tsx` — formal publication preview/publish/update/link/refresh, per-repo sync policies (`off`, `inbound`, `two-way`), type/label/status mappings, comment link schema; limited to GitHub Cloud and formal publication workflow. |
| Project Code overview | built | `sdk/src/types/code.ts`, `sdk/src/resources/code.ts` — `getProjectCodeOverview` returns repositories, active PRs, recent merges, failing checks, automation scope. |
| Public Integration API & outbound webhooks | built | `apps/api/src/modules/integration/integration.routes.ts`, `src/app/(app)/settings/integrations/page.tsx` — scoped integration clients, OpenAPI, webhook endpoints and deliveries. |
| Non-GitHub Git hosts (GitLab, Bitbucket, Azure DevOps, Gitea/Forgejo, GHES) | missing | No provider adapters outside `provider: 'github'` in `sdk/src/types/code.ts` or `apps/api/src/modules/development-links/`. |
| In-app code diff viewer & line-by-line PR review | missing | `pullRequestFiles` returns filenames and addition/deletion counts only; no patch/diff view, inline review comments, or submit-review action. |
| Dedicated PR Reviews inbox / review queue | missing | No cross-project Reviews view aggregating PRs awaiting review, authored PRs, or Inbox notifications for PR review requests and CI failures. |
| Stacked pull requests & merge queue tracking | missing | No stack parent/child graph, stack merge/rebase actions, or merge-queue state on `codePullRequestSchema`. |
| Agent Git worktree, checkpointing & PR watching UI | missing | No Projects-managed worktree/checkpoint diff view, one-button PR creation from Projects, or automated PR-babysit watcher. |
| CI/CD workflow actions, Sentry suspect commits & review-bot aggregation | missing | Only GitHub check-run rollups and URLs are stored; no CI log viewer, workflow rerun, Sentry suspect-commit linking, or structured review-bot findings. |

## Feature table

### Linear

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Linear | GitHub App repository integration | Connects GitHub organizations and repositories to track PRs, branches, and commits. | https://linear.app/docs/github | has | — (already built) | module |
| Linear | Copy git branch name with customizable format | Generates and copies a formatted branch name from an Issue with a keyboard shortcut and configurable template. | https://linear.app/docs/github | has | — (already built) | feature inside a module |
| Linear | Pull request linking by identifier in branch, title, or body | Automatically links PRs to Issues when the identifier appears in branch name, PR title, or description. | https://linear.app/docs/github | has | — (already built) | feature inside a module |
| Linear | Magic words for closing, referencing, and skipping Issues | Distinguishes closing keywords (`fixes`, `closes`, `resolves`) from non-closing (`part of`, `relates to`) in PRs and commits. | https://linear.app/docs/github | has | — (already built) | feature inside a module |
| Linear | Commit linking via magic words | Links individual commits to Issues when commit messages contain magic words and an Issue identifier. | https://linear.app/docs/github | has | — (already built) | feature inside a module |
| Linear | Automatic status changes on branch, draft PR, open PR, review, and merge | Transitions Issue workflow state automatically across branch creation, draft/open PR, review states, and merge, with target-branch rules. | https://linear.app/docs/github | has | — (already built) | feature inside a module |
| Linear | Auto-close Issue on PR merge | Moves closing-linked Issues to Done automatically when the PR merges into the target branch. | https://linear.app/docs/github | has | — (already built) | feature inside a module |
| Linear | PR linkback comments on GitHub | Posts a backlink on GitHub PRs pointing to linked Issues. | https://linear.app/docs/github | has | — (already built) | setting |
| Linear | Personal git automation preferences (auto-assign and start on branch/PR) | Lets each user opt in to auto-assign themselves and move an Issue to In Progress when copying a branch or opening a PR. | https://linear.app/docs/github | partial | Add per-user git auto-assign and start preferences | setting |
| Linear | GitHub Issues two-way sync | Syncs GitHub Issues bidirectionally with workspace teams (status, assignees, comments) without requiring manual formal publication. | https://linear.app/docs/github | partial | Add automatic GitHub Issues intake and two-way comment sync | feature inside a module |
| Linear | GitHub Enterprise Server integration | Connects self-hosted GitHub Enterprise Server instances for PR linking, linkbacks, and status automations. | https://linear.app/integrations/github-enterprise-server | missing | Support self-hosted GitHub Enterprise Server connections | module |
| Linear | GitLab Cloud and Self-Managed integration | Connects GitLab (Cloud and self-hosted 15.6+) via access token and group/project webhooks for MR linking, linkbacks, and status automation. | https://linear.app/docs/gitlab | missing | Add GitLab Cloud and Self-Managed merge request integration | module |
| Linear | Linear Diffs (in-app PR diff viewer and review comments) | Displays file diffs, CI results, and bi-directionally synced inline PR review comments directly inside the app. | https://linear.app/docs/reviews | missing | Add in-app pull request diff viewer and inline review comments | feature inside a module |
| Linear | Guided PR reviews | Breaks large pull requests into a structured, ordered review walkthrough inside the diff viewer. | https://linear.app/docs/reviews | missing | Add structured guided review mode for pull request diffs | feature inside a module |
| Linear | Dedicated Reviews sidebar section | Aggregates open PRs requesting your review, PRs you authored, and reviews you participated in into one queue. | https://linear.app/docs/reviews | missing | Add workspace pull request reviews queue view | feature inside a module |
| Linear | Inbox notifications for PR review requests and CI failures | Sends in-app Inbox notifications when requested to review a PR, when CI fails, or when someone comments on a review thread. | https://linear.app/docs/reviews | missing | Add inbox notifications for pull request reviews and failing checks | feature inside a module |
| Linear | Rich PR and commit link previews on Issues | Renders status, draft badge, CI check summary, and reviewer status inline on linked PR/commit attachments. | https://linear.app/docs/github | partial | Add inline commit preview metadata on Issue development links | feature inside a module |
| Linear | Stacked pull request navigation and stack merge preview | Groups stacked PRs into a collapsible stack row with review/CI status, stack merge preview, and asynchronous merge tracking. | https://linear.app/enablement/guide/diffs | missing | Add stacked pull request grouping and merge preview on Issues | feature inside a module |
| Linear | Coding agent delegation to GitHub PRs (Cursor, Codex, Devin) | Assigning or `@mentioning` an external coding agent on an Issue launches a sandboxed run that opens a linked GitHub PR and updates status. | https://linear.app/docs/agents-in-linear | partial | Add external coding agent delegation connector for GitHub pull requests | feature inside a module |

### T3 Code

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| T3 Code | Dedicated Git worktree per agent thread | Runs each agent thread in its own isolated Git worktree and branch so parallel tasks never conflict on disk. | https://github.com/pingdotgg/t3code | missing | Track per-execution Git worktree metadata in agent sessions | feature inside a module |
| T3 Code | Turn-based Git checkpointing and restore | Captures hidden Git ref checkpoints after each agent turn so users can inspect turn diffs or restore earlier states. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Store per-turn Git checkpoints and restore actions for agent executions | feature inside a module |
| T3 Code | Turn-scoped diff vs full branch comparison | Shows only a turn's own edits (excluding unrelated merge/rebase changes) alongside a toggle to view the full branch diff. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add turn-scoped and branch-comparison diff views on agent runs | feature inside a module |
| T3 Code | Local commits inspector in diff pane | Lets reviewers step through the latest 100 commits in a branch one by one inside the diff pane. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add per-commit diff inspector for linked pull requests and branches | feature inside a module |
| T3 Code | Multi-repo repository picker in diff and thread views | Switches diffs and expands per-repository status rows when one task spans multiple repositories. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | partial | Add multi-repository diff and status switcher on Issues and Runs | feature inside a module |
| T3 Code | One-button commit, push, and PR creation with AI style config | Commits, pushes, and opens a PR from the app with configurable AI commit/PR writing style (repo conventions or custom instructions). | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add pull request creation from Projects with configurable PR templates | feature inside a module |
| T3 Code | Mark PR files as viewed (synced with GitHub) | Tracks viewed checkboxes per file in a PR diff, collapses viewed files, and reopens them as Changed on new pushes. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add viewed-file tracking synced with GitHub pull requests | feature inside a module |
| T3 Code | Saved PR filter and sort views | Saves reusable filter and sort presets on the pull requests list. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add saved filter and sort views for pull requests | feature inside a module |
| T3 Code | AI Review guides with line-level comments | Generates an ordered AI tour of a PR highlighting risky spots, supports inline comments/Q&A per stop, and rewrites after new pushes. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add AI pull request review guides on the Code review tab | feature inside a module |
| T3 Code | Watch / babysit a PR with automatic agent wake | Polls a linked PR every 2 minutes and wakes the owning agent on failed checks, passed required checks, new reviews, conflicts, or merge-queue drops. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add automated pull request watcher that wakes linked agent runs | feature inside a module |
| T3 Code | Remove agent co-author trailers on merge | Strips recognized AI agent co-author and generated-by trailers when merging or squashing a PR while keeping human co-authors. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add setting to strip agent co-author trailers on pull request merge | setting |
| T3 Code | Quick PR actions (auto-merge, revert PR, approve fork workflows) | Enables GitHub auto-merge, opens one-click revert PRs, and approves first-time fork workflow runs from the PR view. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add auto-merge, revert PR, and fork workflow approval actions | feature inside a module |
| T3 Code | GitHub stack merge and remote stack rebase | Displays stack layer positions and lets users merge a PR with all open layers below it or rebase remote stack branches bottom-to-top. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add GitHub pull request stack merge and remote rebase actions | feature inside a module |
| T3 Code | Work on PR (spin up thread/worktree from PR) | Starts a new agent worktree session directly targeting an existing pull request's branch. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add launch-run action from an open pull request branch | feature inside a module |

### GitLab

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| GitLab | Group and subgroup namespace mapping | Connects an entire GitLab group/subgroup so all child repositories inherit issue linking and webhooks automatically. | https://docs.gitlab.com/integration/jira/connect-app/ | missing | Add GitLab group and subgroup repository discovery | feature inside a module |
| GitLab | Create merge request and delete branch from Issue | Creates a GitLab merge request or cleans up a merged source branch directly from the linked Issue. | https://docs.gitlab.com/integration/jira/connect-app/ | missing | Add GitLab merge request creation and branch cleanup actions | feature inside a module |
| GitLab | GitLab CI pipeline status sync | Surfaces GitLab pipeline stages and job statuses on linked merge requests and Issues. | https://docs.gitlab.com/integration/jira/connect-app/ | missing | Sync GitLab CI pipeline status onto development links | feature inside a module |

### Bitbucket

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Bitbucket | Bitbucket Cloud and Data Center repository connector | Connects Bitbucket workspaces/projects via access token or OAuth/DVCS to sync branches, commits, and pull requests. | https://confluence.atlassian.com/spaces/BITBUCKETSERVER104/pages/1822591511/Jira+integration | missing | Add Bitbucket Cloud and Data Center integration module | module |
| Bitbucket | Issue-type branch prefix suggestions | Suggests branch prefixes (`bugfix/`, `feature/`, `hotfix/`) automatically based on the linked Issue's work item type. | https://confluence.atlassian.com/spaces/BITBUCKETSERVER104/pages/1822591511/Jira+integration | partial | Add work-item-type token support to branch name templates | setting |

### Azure DevOps

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Azure DevOps | Azure Repos pull request and commit linking | Connects Azure DevOps organizations and projects to link Azure Repos branches, commits, and pull requests to Issues. | https://learn.microsoft.com/en-us/azure/devops/boards/github/link-to-from-github | missing | Add Azure DevOps Repos pull request and commit integration | module |
| Azure DevOps | Azure Pipelines build and release deployment sync | Surfaces Azure Pipelines build results and multi-stage release deployments inside Issue development views. | https://support.atlassian.com/jira-cloud-administration/docs/integrate-azure-devops-with-jira/ | missing | Sync Azure Pipelines builds and deployments to Issues | feature inside a module |

### Gitea and Forgejo

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Gitea / Forgejo | Self-hosted Gitea and Forgejo webhook connector | Verifies HMAC-SHA256 webhooks (`X-Gitea-Signature` / `X-Forgejo-Signature`) at repo, org, or instance scope for pushes, PRs, and reviews. | https://forgejo.org/docs/latest/user/repository/webhooks/ | missing | Add Gitea and Forgejo self-hosted Git integration module | module |
| Gitea / Forgejo | Commit-to-PR lookup and Actions check sync | Uses Gitea/Forgejo REST API to map commits to pull requests and surface Gitea/Forgejo Actions check runs. | https://docs.gitea.com/usage/repository/webhooks/ | missing | Sync Gitea and Forgejo Actions statuses onto pull request links | feature inside a module |

### Graphite and stacked pull requests

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Graphite | Stacked PR dependency graph visualization | Visualizes parent/child PR dependency chains so reviewers see stack order, base branches, and review state per layer. | https://graphite.com/docs/get-started | missing | Add pull request dependency stack graph on Project Code view | feature inside a module |
| Graphite | Merge queue status and failure tracking | Displays whether a PR or stack is queued, running speculative CI, merged, or ejected from a GitHub or Graphite merge queue. | https://graphite.com/docs/merge-queue-optimizations | missing | Display GitHub and Graphite merge queue status on pull requests | feature inside a module |

### Jira

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Jira | Unified Development Panel (branches, commits, PRs, builds, deployments) | Aggregates all linked branches, commits, PRs, CI builds, and environment deployments in one structured panel on the Issue. | https://support.atlassian.com/jira-software-cloud/docs/view-development-information-for-an-issue/ | partial | Add unified development panel with environment deployment history | feature inside a module |
| Jira | Feature flag rollout status in Development Panel | Shows linked feature flag rollout percentages and environments alongside code and deployment status on an Issue. | https://support.atlassian.com/jira-software-cloud/docs/view-development-information-for-an-issue/ | missing | Link feature flag rollout status in Issue development panel | feature inside a module |
| Jira | Smart commits (`#comment`, `#time`, `#transition`) | Executes comments, time logging, and arbitrary workflow transitions from Git commit messages. | https://support.atlassian.com/jira-software-cloud/docs/process-issues-with-smart-commits/ | partial | Support custom workflow state transitions in smart commits | feature inside a module |

### Zoho Projects

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Zoho Projects | Changeset / commit history view per project and Issue | Lists repository push changesets with modified file lists directly under a project or Issue without leaving the tracker. | https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/github-integration-projects | partial | Add project-level commit changeset feed with modified file lists | feature inside a module |
| Zoho Projects | Multi-host service hook URLs (GitHub, GitLab, Bitbucket) | Provides a generic signed webhook receiver URL per project so any Git host can push commit/changeset events without an app marketplace install. | https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/projects-gitlab-integration | missing | Add generic Git service hook receiver for commit linking | feature inside a module |

### GitHub Projects and Actions

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| GitHub Projects | Built-in project board item sync with GitHub Issues and PRs | Automatically adds matching repository Issues/PRs to a project and maps custom field values to GitHub Projects v2 fields. | https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations | missing | Add optional GitHub Projects v2 field and item sync | module |
| GitHub Actions | Workflow dispatch and failed-job rerun from Projects | Triggers a `workflow_dispatch` workflow or reruns failed CI jobs on a linked PR directly from the PR checks view. | https://docs.github.com/en/actions | missing | Add rerun failed checks and workflow dispatch actions on pull requests | feature inside a module |
| GitHub | Native merge queue event handling | Tracks `merge_group` check runs and queue entry/ejection events on linked pull requests. | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue | missing | Handle GitHub merge group webhook events on pull requests | feature inside a module |

### Sentry and CI links

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Sentry | Suspect commit and release tracking links on Issues | Links Sentry error events and releases to the suspect Git commits and lets teams create or link a Projects Issue with the commit and stack trace. | https://docs.sentry.io/product/issues/suspect-commits/ | missing | Add Sentry release and suspect-commit integration module | module |
| CI links | Live CI job log preview inside PR checks | Fetches and displays failing CI step logs inline inside the PR checks panel instead of forcing a context switch to the CI host. | https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md | missing | Add failing CI job log preview in pull request checks | feature inside a module |

### Review bots

| Tool | Feature | What it does | Source URL | Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| CodeRabbit / review bots | Structured AI review bot summary and check-gate rollup | Surfaces AI reviewer walkthroughs, unresolved review-bot findings, and blocking status cleanly alongside human reviewers on PR summaries. | https://docs.coderabbit.ai/ | partial | Surface AI review bot summaries and unresolved findings on pull requests | feature inside a module |

## Not worth copying

- **Local repository initialization, cloning, and SSH/HTTPS credential management (T3 Code)**: T3 Code is a local desktop/server control plane that manages `~/.t3/projects` checkouts directly. 876 Projects is a web/API work-management plane; local checkout management belongs in developer machines and the `eight76` CLI/daemon, not in Projects' web backend.
- **Cross-environment credential-proxied PR routing (T3 Code)**: Routing PR API calls through another connected developer machine's local `gh`/`glab` session adds high security and audit complexity for a multi-tenant web app. Projects should continue authenticating via tenant-scoped GitHub Apps, OAuth apps, or service tokens.
- **Niche/private-beta Git hosts (T3 Code: GitCafe, Cursor Origin, TanStack Source)**: Very low adoption compared with GitHub, GitLab, Bitbucket, Azure DevOps, and Gitea/Forgejo; adding them before the major hosts would dilute maintenance.
- **Shift-drag bulk-closing PRs from a list (T3 Code)**: Bulk-closing pull requests with a drag gesture is error-prone in a team project tracker where closing PRs can trigger automations and notify external contributors.
- **Zoho Projects bracket-only commit syntax (`[#ISSUEID]`)**: Projects already implements richer 4-tier magic-word parsing (`apps/api/src/modules/development-links/magic-words.ts`) and smart commits (`#comment`, `#time`, `#done`); adopting a legacy bracket syntax adds parser ambiguity without new capability.
- **Unrestricted automatic mirror of all internal Issues to public GitHub Issues**: Projects intentionally separates internal Delivery work from formal public GitHub Issues (`sdk/src/types/formal-issue.ts` with credential scanning and `acknowledgedPublicTwoWay` safeguards). Removing those guardrails would risk leaking private implementation details.

## Unverified claims

- **Exact GitHub Enterprise Server feature parity limits in Linear**: Public search summaries indicated that Linear's GitHub Enterprise Server integration may restrict commit linking or bi-directional GitHub Issues sync compared with GitHub Cloud, but `linear.app/docs/github-enterprise-server` returned 404 and the marketing page `linear.app/integrations/github-enterprise-server` did not provide a complete technical parity matrix; treated as `unverified` for specific limitation details (the existence of Linear's GHES integration itself is verified via `https://linear.app/integrations/github-enterprise-server`).
- **T3 Code offline mobile PR caching implementation details**: Confirmed from `docs/user/source-control.md` that T3 Code caches PR lists, details, guides, and diffs on mobile for offline reading, but exact storage/sync limits were not verified in source code and are not proposed as an Issue.

## Sources

- Linear GitHub integration docs: https://linear.app/docs/github
- Linear GitLab integration docs: https://linear.app/docs/gitlab
- Linear GitHub Enterprise Server integration: https://linear.app/integrations/github-enterprise-server
- Linear Reviews / Diffs docs: https://linear.app/docs/reviews
- Linear Diffs enablement guide (stacked PRs): https://linear.app/enablement/guide/diffs
- Linear Agents docs: https://linear.app/docs/agents-in-linear
- Linear Codex integration: https://linear.app/integrations/codex
- T3 Code repository: https://github.com/pingdotgg/t3code
- T3 Code source control documentation: https://github.com/pingdotgg/t3code/blob/main/docs/user/source-control.md
- GitLab for Jira Cloud app docs: https://docs.gitlab.com/integration/jira/connect-app/
- Bitbucket Data Center Jira integration docs: https://confluence.atlassian.com/spaces/BITBUCKETSERVER104/pages/1822591511/Jira+integration
- Jira Development Panel docs: https://support.atlassian.com/jira-software-cloud/docs/view-development-information-for-an-issue/
- Jira Smart Commits docs: https://support.atlassian.com/jira-software-cloud/docs/process-issues-with-smart-commits/
- Azure DevOps for Jira docs: https://support.atlassian.com/jira-cloud-administration/docs/integrate-azure-devops-with-jira/
- Azure DevOps GitHub linking docs: https://learn.microsoft.com/en-us/azure/devops/boards/github/link-to-from-github
- Forgejo webhooks docs: https://forgejo.org/docs/latest/user/repository/webhooks/
- Gitea webhooks docs: https://docs.gitea.com/usage/repository/webhooks/
- Graphite documentation: https://graphite.com/docs/get-started
- Graphite merge queue optimizations: https://graphite.com/docs/merge-queue-optimizations
- Zoho Projects GitHub integration: https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/github-integration-projects
- Zoho Projects GitLab integration: https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/projects-gitlab-integration
- Zoho Projects Bitbucket integration: https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/bitbucket-integration-projects
- GitHub Projects built-in automations: https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations
- GitHub Actions documentation: https://docs.github.com/en/actions
- GitHub Merge Queue documentation: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue
- Sentry Suspect Commits documentation: https://docs.sentry.io/product/issues/suspect-commits/
- CodeRabbit documentation: https://docs.coderabbit.ai/

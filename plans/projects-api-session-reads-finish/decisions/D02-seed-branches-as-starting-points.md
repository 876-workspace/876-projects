# Seed branches as starting points

PROJ-1206's two workers left useful but unfinished changes in another orchestrator's worktrees. Their snapshots are committed as `wip/session-reads-api` and `wip/session-reads-cli`, and Phases 1 and 2 start by merging them, because rebuilding that work would cost hours. Each phase owns the result: it reviews every seed change, keeps what is right, deletes the rest, and its pull request contains no `wip` commit message unless squashed into conventional commits.

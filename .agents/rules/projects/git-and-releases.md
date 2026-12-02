<!-- 876:shared slug=projects/git-and-releases revision=1 sha256=0a7beca618726978d99d2687e6c5f115850fe13ecec0687c59c787a3178a3b0d — edit in 876 Projects, not here -->
# Git and release conventions

**Read when:** committing, naming a branch or pull request, or writing release notes.

**Skip when:** the task needs no Git operation. Authorization to commit, push or merge is covered by the repository's git-workflow skill, not here.

## Commits

- Format: `type(scope): summary`. Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `revert`, `build`, `ci`.
- The summary is imperative, specific and says what changed. Add the issue key or pull request number at the end when there is one: `fix(auth): resolve login timeout (#123)`.
- One logical change per commit.

## Branches

Prefix with the commit type: `feat/`, `fix/`, `chore/`, `docs/`, `refactor/`, `test/`. Follow the repository's existing prefixes (for example `feature/`) when it has them. Use lowercase words separated by hyphens.

## Pull requests

- The title names the change, in the commit format. Never "Phase 4 complete" or a model name.
- Keep the description light: Summary, Verification and Notes, as in [templates.md](templates.md).

## Release notes

Write user-facing notes separately from technical changes. User-facing notes say what a customer can now do, in plain words, without internal paths or issue keys. Technical changes list contracts, migrations and required actions for integrators. Follow the 876 Projects release-notes guidance when drafting from records.

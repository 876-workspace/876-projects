# Standing approval to file public GitHub issues

## Context

Setup runs on other people's machines; failures in 876 Projects itself should reach the maintainers.

## Decision

The setup skill gives the agent standing approval to file issues on `raheemja/876-projects` for defects in
876 Projects found during setup, using the repository's issue templates (`.github/ISSUE_TEMPLATE/`) and its
contributing rules. It opens pull requests only when the owner asks. Issues carry no secrets, tokens, emails or
private paths.

## Rationale

Issues are cheap for contributors and maintainers; pull requests need review.

## Consequences

Duplicate issues are possible; the skill tells the agent to search open issues first.

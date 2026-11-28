# Features that keep one owner in control of AI-written software

## Goal
Find what 876 Projects is missing so that one person can understand, steer and safely release software that agents write. Report: `plans/software-understanding/research/software-understanding-features.md`.

## Context
876 Projects already has Issues, Goals, Plans, Runs, Briefs, Decisions, documentation pages (28 kinds), Software Entities, entity relations, source bindings, verifications and releases. Live use is low: 0 entity relations, 0 releases, 4 verifications, 16 Decisions, 41 pages, 7 entities. The proposal being judged is `references/chatgpt-proposal.md`. The idea is a "module book": one page per product module with agreed behaviour, each rule linked to a test, and a warning when code and agreement differ.

## Work
1. Survey features in: Backstage, Port, Cortex, OpsLevel, IcePanel, Structurizr, Swimm, DeepWiki, Sourcegraph, Unblocked, Linear, GitHub Spec Kit, Kiro specs, OpenSpec, Tessl, BMAD, Cucumber or Gherkin living documentation, Pact, ArchUnit and dependency-cruiser. Skip any that no longer exist and say so.
2. For each useful feature: what the person sees, what data it needs, who keeps it current, and how it fails when nobody maintains it.
3. Answer: how do products detect that code and agreed behaviour differ? How do they summarize behaviour change instead of file change? How do they avoid information the owner never reads? What evidence exists (studies, published post-mortems) that any of this works?
4. Read the proposal. List the ideas in it that already exist in our code (path), the ideas nothing in the market has made work, and important ideas it leaves out.
5. End with a table: feature | product and URL | already in 876 (path) or missing | include now, later or drop | one-line reason. Include now has at most 12 rows, ordered by value to a single owner.

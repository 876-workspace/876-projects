---
id: D04
status: proposed
date: 2026-11-16
amends: PD-D31, PD-D15
---

# D04: Readers see documentation only; verification and approval live with maintainers

## Context

Every page shows "Not yet checked against the code" under its title (`docs-trust-line.tsx`). Other surfaces add "Needs attention", "Incomplete", "· Written from indirect evidence" on section headings, `specified`, `observed` and `undefined` chips, and "Nobody decided this" (report C §4.3). The owner: "We don't need those need approval or all of those … in the text of documentation page itself … I can get that it's supposed to be close to the code."

Codex's plan wanted "a discreet verification indicator so that unverified documentation isn't presented as authoritative." PD-D15 put a trust line on every page.

## Decision

- **Readers** (anyone without `docs.maintain`) see no verification, readiness, approval, staleness, confidence or rule-status text anywhere in the article, headings or menus.
- **Maintainers** (with `docs.maintain`) see a small status dot beside the page title: green for current, amber for out of date or not yet checked, grey for awaiting approval. It has a tooltip with the PD-D15 trust line text and a link to the page's Maintain view. Nothing else is added to the article.
- **About this page** stays at the bottom of every page, collapsed, for everyone. It holds sources as readable repository links, the last check date, revisions, and the verification line in plain words. A reader who wants to know how far to trust a page can open it. The page never pushes it at them.
- `openQuestions`, `notEnforced`, rule status and every "undecided" marker show only in Maintain and in the maintainer view. The Undecided view (PD-D14) is unchanged.
- One exception for readers: a page whose `lifecycle` is `deprecated` shows a neutral "Deprecated" notice, as Stripe does.

## Why

This resolves the owner's instruction and Codex's honesty concern together. The person who acts on trust (the maintainer, the agent through MCP) sees it immediately, and the reader's page reads like Stripe's. PD-D15's purpose, "the owner can see the whole and trust it", is still met: the owner is a maintainer.

## Rejected

- Keeping the trust line for readers (PD-D15 as written). The owner rejected it.
- Hiding verification entirely. Agents and maintainers need it, and About this page keeps it reachable.

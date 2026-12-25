# Guide for tracking API spend

## Objective

A person who pays API prices connects their account, sets a limit, and understands where the amount comes from.

## Scope

One guide in the documentation of the Projects project in 876 Projects, written by the orchestrator after the release.

## Requirements

- Per provider: the key, the least access it needs, what it can do besides, and the command.
- For Anthropic: who can make an administrator key, and what happens without one.
- Reported, estimated and partly estimated, with one example of a day of each.
- Why the amount differs from the bill: credits, tax, late reports, use outside Projects.
- The monthly limit of an account beside the usage budget of a project, with one example each.
- Who can see the amounts.

## Constraints

Publish with the `docs.write` workflow. Say which providers were checked with a real account.

## Verification

Compare one Vercel account with its dashboard. Run `docs.check`.

## Deliverables

The guide, and `plans/api-spend-in-usage-ring/reports/05-guide-for-tracking-api-spend.md`.

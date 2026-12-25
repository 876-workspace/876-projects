# Guide for connecting subscriptions

## Objective

A person connects their subscription without help, and knows why another one is not supported.

## Scope

One guide in the documentation of the Projects project in 876 Projects, written by the orchestrator after the release.

## Requirements

- One short section per provider: what you need, the command, and what appears.
- The support table from the plan, with documented and unofficial sources, and with which providers were checked with a real account.
- Subscriptions that cannot be read, with the reason from D01.
- Where the key is, who can see the account, how to share it, and how to disconnect.
- How to choose what the ring counts.
- The answers to a refused key, a missing plan and an unexpected answer.

## Constraints

Publish with the `docs.write` workflow. Never show a key.

## Verification

Connect one OpenCode Go account by following the guide, and compare the three limits with the OpenCode Console. Run `docs.check`.

## Deliverables

The guide, and `plans/more-usage-ring-subscriptions/reports/05-guide-for-connecting-subscriptions.md`.

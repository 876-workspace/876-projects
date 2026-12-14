# Standalone is first-class and verified continuously in CI

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

CI builds and tests the public repository with no private package and runs standalone end-to-end checks covering the minimum standalone product table. Provider conformance suites run for every local provider in public CI and for hosted adapters in the private repository.

## Consequences

A change that breaks standalone fails CI even if hosted works.

# Failing tests on the release branch

Issue: PROJ-1397
Goal: Green test suites on main

## Summary

Some tests on `chore/projects-release-merge` fail for reasons older than the work in it. Each one is repaired at its cause before the release.

## Phases

| Phase | Name | Brief |
| --- | --- | --- |
| 1 | Inactivity test of eight76 wait | `briefs/01-wait-inactivity-test.md` |
| 2 | Delivery database suite | `briefs/02-delivery-database-suite.md` |

Tests that the full run finds later get their own Brief here.

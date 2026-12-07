# Home recently completed card for organization-wide finished work

Project: PROJ
Issue: PROJ-661
Goal: Workflow automation in Projects

Owner, 2026-12-06: the Recently completed card on Home shows only successfully finished work, for the whole organization, with the harness, model and team member. No deploy yet; this merges in its own pull request.

## Summary

Today `buildRecentWork` returns every finished execution (completed, partial, failed, cancelled, killed) the viewer can read and the card labels each with an outcome. Narrow it to completed work across the organization, drop the outcome tag and the effort, and add the harness, model and person.

## Phases

| Phase | Brief |
| --- | --- |
| 1 Completed work only, with harness, model and person | 01 |

## Out of scope

A shared report and outcome status vocabulary (its own Issue), the Reports pages, other Home cards.

## Checks

Scoped tests for the home-dashboard module, the delivery report repository query and the Home component. No deploy.

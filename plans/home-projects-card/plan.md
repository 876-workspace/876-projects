# Home projects card limited to the user's own projects

Project: PROJ
Issue: PROJ-660
Goal: Workflow automation in Projects

Owner, 2026-12-06: the projects card on Home shows at most five projects, and only projects the signed-in user is a member of. No deploy yet; this merges in its own pull request.

## Summary

The Home dashboard data lists the organization's projects (limit 5) and the web card shows them. Filter to the user's memberships on the server, keep the cap of five after filtering and after hiding completed and canceled projects.

## Phases

| Phase | Brief |
| --- | --- |
| 1 Member-only projects on the Home card | 01 |

## Out of scope

The Projects list page, the portfolio view and any other Home card.

## Checks

Scoped tests for the home-dashboard module and the Home dashboard component. No deploy.

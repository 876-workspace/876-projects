# Project marks on the projects list

Project: PROJ
Issue: PROJ-380
Goal: Project appearance
Related: PROJ-374, PROJ-379

## Summary

The projects list page (`Projects: Active`) shows each project's name, counts and lead but no project mark, so the
six application logos set in PROJ-374 do not appear there. `ProjectMark` already draws the mark on the project
overview, the project actions menu and the home dashboard. This plan adds it to both layouts of the portfolio view,
the table row and the board card.

## Phases

1. Project mark in the portfolio table row and board card. Brief `briefs/01-portfolio-project-marks.md`.

## Risks

- Portfolio items may not carry `identity`. If they do not, the portfolio read model has to return it; the Brief says
  how to check.
- The change reaches users only with a Projects Cloud release, which has one release owner.

## Verification

- Portfolio view tests pass for the image and fallback cases.
- The Projects page on a phone-width screen shows a mark beside each name without breaking the row.

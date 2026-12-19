# Rex worker recovery after forwarder, Rex and host restarts

Issue: PROJ-995
Repository: 876-projects, branch `feat/rex-recovery` from the Phase 4 branch. Do not commit.
Decisions: D02, D03, D07, D15. Read the Phase 1 report rows 8 to 11, and PROJ-109 and PROJ-112; say which parts the forwarder makes obsolete.

## Objective

Restarts never end a live session and never pretend a restarted worker kept running.

## Target shape

1. Forwarder restart: `list()` and re-adopt every live block; sessions stay running in Projects throughout.
2. Rex server restart: Phase 1 showed it kills every worker and restores blocks as fresh shells under the same ids. End every running session on that machine as `lost` (detail `Rex server restarted`); the exit file, if written, supplies the code. Never re-adopt a restored block whose child pid differs (D15).
3. Host restart: sessions whose blocks are gone and whose start is before boot time (`/proc/stat` btime) are ended as interrupted.
4. A restarted worker is a new attempt on the same Execution, never a continuation.
5. Restart owner (D07): from the Phase 1 report. Recommended: Projects decides and issues a new recipe with the harness's resume flags (`resume.ts`); no Rex resume command is registered. Update D07 to agreed with the evidence, or propose the alternative and stop before implementing restarts.

## Tests

Unit tests for each case; manual on powerhouse: restart the forwarder, then `rex.service`, mid-run; report session states.

## Report

Files, tests with output, manual results, final D07 text.

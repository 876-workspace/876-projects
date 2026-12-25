# Goal keys in a plan import

Issue: PROJ-1384
Goal: Agent and fleet defect repairs

## Summary

A plan import given a Goal key that matches nothing creates a Goal and uses the key as its name. The live view then shows that key as the heading for the work.

## Approach

The Projects API refuses a key that matches no Goal in the Project, before it writes anything. A plain-language name with no match still creates the Goal.

| Phase | Name | Brief |
| --- | --- | --- |
| Phase 1 | Unmatched Goal key in a plan import | `briefs/01-unmatched-goal-key.md` |

## Verification

The import tests cover the key, the name and the dry run.

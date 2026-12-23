# Loading, navigation and offline app guide

Issue: PROJ-1199 · Report: `plans/instant-app-loading/reports/18-loading-and-offline-guide.md`

## Objective

Someone adding a page to an 876 app can get loading, navigation and offline behaviour right from one guide, and the rules in both repositories agree with the code.

## Scope

Both repositories.

- `.agents/rules/` in both repositories: `navigation-performance.md`, `data-loading.md`, and the performance index
- Drafts for the guide in `plans/instant-app-loading/guidance/`, for the orchestrator to publish in 876 Projects

## Requirements

### 1. Read the merged code first

Describe what the code does, not what the Briefs planned. Use the reports' Deviations.

### 2. Rules

Correct the two rules rather than adding new files. Shared files carry a marker line that says to edit them in 876 Projects: do not edit those; write the new text in `guidance/` and list them for the orchestrator.

- A layout sends its frame before access is known; each page has its own access check.
- Every main destination has a route skeleton and a `loading.tsx` from the same definition.
- Main navigation loads ahead on touch or hover only.
- Reads of one service are combined where they are needed together.
- The device stores the shell only. The worker answers only shell requests.
- `navigation-performance.md` in 876 says services run on Vercel and calls Cloudflare limits retired (rules 4 and 5). Both are wrong now: correct them from the deployment skill.
- Remove what no longer applies, including the click listener described in rule 6.

### 3. Guide drafts

| Page | For | Covers |
| --- | --- | --- |
| How pages load in 876 apps | anyone new | first bytes, frame, sections, stored shell, with the diagram from the plan |
| Add a page with the right loading state | people and agents adding pages | steps with one short example, and the checks that catch mistakes |
| The offline app shell | maintainers | what is stored, which addresses, handover, updates, `APP_SHELL=off` |
| Measure page speed | maintainers | the script, the timings, cold and loaded, the limits and where they are set |

Plain words, one task per page, commands that were run. Mark anything only checked on a device by the orchestrator.

## Verification

- Every path, command, export and setting named in a page exists on the integration branch: check with a script and put its output in the report.
- `pnpm check:instructions` in 876.

## Acceptance criteria

- [ ] The rules match the code in both repositories.
- [ ] Four guide drafts are ready to publish.

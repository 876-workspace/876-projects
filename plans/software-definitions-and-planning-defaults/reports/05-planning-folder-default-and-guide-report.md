---
brief: 05-planning-folder-default-and-guide
status: complete
result: Plans default to repository storage during work, the planning folder guide is published, and implementation reports require a walkthrough.
worker:
  harness: codex
  account: unknown
  model: GPT-6
  effort: unknown
started: 2026-11-13T19:53:32Z
ended: 2026-11-13T19:55:41Z
attempt: 1
---

# Phase 5 report: Planning folder default and guide

## Outcome

Complete. Agents receive the planning folder layout and upload guidance through the new guide and its references. The repository storage preference now defaults to during-work without a profile override. Implementation reports require a walkthrough immediately after Changes. The specified tests and MCP type check passed.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/preferences/catalog.ts` | Changed the planning storage default and description. |
| `sdk/src/preferences/profiles.ts` | Removed the redundant detailed-engineering override and updated its description. |
| `sdk/src/guidance/seed.ts` | Added the planning folder guide and Solo reference. |
| `sdk/src/guidance/agent-instructions.ts` | Added the orchestrator planning folder instruction. |
| `sdk/src/guidance/contracts.ts` | Added the required implementation report walkthrough. |
| `sdk/src/preferences/catalog.test.ts` | Tested the new default. |
| `sdk/src/guidance/contracts.test.ts` | Tested the walkthrough requirement and updated report fixtures. |
| `sdk/src/guidance/resolver.test.ts` | Updated the expected published guide list. |
| `mcp/src/vocabulary-instructions.test.ts` | Tested the guide and its references. |
| `apps/api/src/modules/preferences/preferences.service.test.ts` | Updated profile application expectations. |
| `plans/software-definitions-and-planning-defaults/reports/05-planning-folder-default-and-guide-report.md` | Recorded this report. |

## How it works now

Start with `sdk/src/preferences/catalog.ts#PREFERENCE_CATALOG`: the planning storage default is `during-work`.
`sdk/src/preferences/profiles.ts#PREFERENCE_PROFILES` leaves that default in place for detailed engineering.
`sdk/src/guidance/seed.ts#systemGuidanceSeed` publishes the planning folder guide and the Solo workflow reference.
`sdk/src/guidance/agent-instructions.ts#ORCHESTRATOR_INSTRUCTIONS` directs orchestrators to the same guide.
`sdk/src/guidance/contracts.ts#DOCUMENT_TEMPLATES` declares the required walkthrough after Changes.
`sdk/src/guidance/contracts.ts#evaluateReport` checks required implementation report sections, including that walkthrough.
Read `sdk/src/guidance/seed.ts` first for the folder layout and its upload rules.

## Contracts added or changed

- Preference `planning.repoStorage` defaults to `during-work`.
- Guidance artifact `projects/planning-folder` is added.
- Template `report-implementation` adds required section `walkthrough`, heading `How it works now`.

## Decisions taken and deviations

The SDK guide resolver test contains an exact guide list, so it was updated to include the added guide. The initial SDK verification failed on that expected list and passed after the update. Account and effort are unavailable in the harness context and are recorded as unknown.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/preferences src/guidance` | 9 files, 109 tests passed; first run failed on the old guide list, then passed after correction. | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts src/preference-tools.test.ts src/guidance-tools.test.ts` | 3 files, 22 tests passed. | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/preferences/preferences.service.test.ts` | 1 file, 24 tests passed. | observed |
| `pnpm exec vitest run "src/app/api/preferences/[key]/route.test.ts"` | 1 file, 6 tests passed. | observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Passed. | observed |
| `pnpm exec prettier --check sdk/src/preferences/catalog.ts sdk/src/preferences/profiles.ts sdk/src/guidance/seed.ts sdk/src/guidance/agent-instructions.ts sdk/src/guidance/contracts.ts` | Passed. | observed |
| `git diff --check` | Passed. | observed |
| Text comparison and `grep -F -c` command below | Four exact text comparisons passed; all eight first/last word counts were 1. | observed |
| SDK and API type checks | Types not checked on this host; shared rules prohibit these checks. Changes were reread for null versus undefined, BigInt versus number, and missing await. | not run |

````sh
python3 - <<'PY'
from pathlib import Path
import re, subprocess
source = Path('plans/software-definitions-and-planning-defaults/guidance/planning-records.md').read_text()
sections = re.split(r'(?m)^## [1-9]\. ', source)
files = ['sdk/src/guidance/seed.ts', 'sdk/src/guidance/agent-instructions.ts', 'sdk/src/guidance/seed.ts', 'sdk/src/preferences/catalog.ts']
for i, path in enumerate(files, 1):
    value = re.search(r'```text\n(.*?)\n```', sections[i], re.S).group(1)
    installed = Path(path).read_text()
    if i == 1:
        actual = re.search(r"slug: 'projects/planning-folder',[\s\S]*?body: `([\s\S]*?)`", installed).group(1)
        assert actual == value, 'guide body differs'
    else:
        assert value in installed, f'section {i} differs'
    words = value.split()
    normalized = ' '.join(installed.split())
    for label, phrase in [('first', ' '.join(words[:8])), ('last', ' '.join(words[-8:]))]:
        result = subprocess.run(['grep', '-F', '-c', phrase], input=normalized, text=True, capture_output=True, check=True)
        print(f'§{i} {label}: grep -F -c {phrase!r} {path} (whitespace normalized): {result.stdout.strip()}')
        assert result.stdout.strip() == '1'
print('All four full texts match exactly.')
PY
````

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

Documentation changes are assigned to Phase 11 by the brief. No commit was made.

## Orchestrator review (attempt 1)

No findings. Observed: SDK preference and guidance tests pass (109); default is `during-work`; walkthrough is required directly after `changes`; orchestrator line added once; guide text verified by the worker script. Worker: Codex gpt-6.1-terra high.

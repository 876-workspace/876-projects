# Fleet page design and logos

Issue: PROJ-295. Brief 07. Status: implemented and not committed. One Fleet test outside this change fails, and typecheck did not finish.

## Changes

- New `src/features/fleet/account-card.tsx`: harness logo, masked name or alias, plan label, one status chip, compact window rows and a one-line footer. The "Collector" pill is gone. Sparklines show from the `md` breakpoint.
- `src/features/fleet/usage-page.tsx`: provider headings with logo and proper name, and a closed "Paused accounts" group per provider. The filter, its chip and the "By provider" tile use proper names too.
- `src/features/fleet/fleet-view-model.ts`: harness choice, status chip, bar tone and window title helpers.
- `src/features/fleet/fleet-board-pages.test.tsx`: updated, with cases for the empty window line, the status chip and the paused group.
- Logo assets, `sources.json`, `slug-overrides.json` and the generated manifest. The sync script also re-sorted one `sources.json` entry.

## Choices to review

- The bar fills by the share left, to match "29% left".
- "Paused" means account status `disabled`. The account record has no separate lapsed state.
- The amber chip appears after 30 minutes, the existing stale limit.
- A window with a known reset and no percent reads "Weekly · resets in …".
- An unreadable window keeps its reason, for example "sign-in required".
- When a masked name shows, the alias follows the plan label in muted text.

## Logos checked

| Logo | Compared with | Result |
| --- | --- | --- |
| Antigravity harness | `antigravity.google` favicon and product logo | Replaced with lobe-icons 1.95.1 `antigravity-color`, which matches |
| Anthropic provider | `anthropic.com` favicon | Was the Claude mark. Replaced with the "A\" mark on an off-white tile, built from the lobe-icons path |
| Google provider | Not fetched from an official page | Was the Gemini mark. Replaced with the lobe-icons `google-color` "G" |
| OpenRouter provider | `openrouter.ai` favicon | Was an older mark. Replaced from lobe-icons |
| Claude Code harness | `claude.ai` favicon | Matches |
| OpenAI provider | `openai.com` favicon | Matches |
| opencode harness | `opencode.ai` favicon | Matches |
| Codex harness | Not fetched from an official page | Kept the lobe-icons colour variant. Its `verifiedAt` was bumped on a visual check only; revert it if that is too weak |
| xAI provider | `x.ai` favicon | Differs: ours is the Grok mark. Left unchanged |

Other harness and provider logos were not checked.

## Card height

Measured on fixtures with two windows.

| Width | Before | After |
| --- | --- | --- |
| 390 px | 282 px | 160 px (57%) |
| 1280 px | 277 px | 155 px |

This is close to, but not under, half.

## Screenshots

`07-fleet-usage-{phone,desktop}-{light,dark}.png` and the matching `-end.png` files.

They are a static render of the real page and compiled CSS, not the running app. The dock and add button are stand-in markup with the real classes, the safe-area inset is forced to 34 px, and the app font is not loaded.

- The dock and search button sit 22 px above the bottom edge.
- The add button's centre is at x 346 and the search button's at x 348, so they are 2 px off. Not changed, because it belongs to the shared shell.
- At the end of the page the last card clears the add button.

## Checks

| Command | Result |
| --- | --- |
| `vitest run src/features/fleet src/ai/branding/react sdk/src/shared/ai-branding` plus the two agent logo tests, `--maxWorkers=1` | 69 passed, 1 failed |
| `node src/ai/branding/scripts/generate-manifest.mjs --check` | Passed |
| `node --test src/ai/branding/scripts/sanitize.test.mjs` | 16 passed |
| `eslint` and `prettier --check` on changed files | Passed |
| `tsc -p` on a temporary config limited to the changed files | Not completed: Node ran out of memory |
| Run of the app in a browser | Not run |

The failing test is `fleet-page.test.tsx`, "shows accounts with buckets, plan label, …": it cannot find the exact text "Max 20x". It renders `accounts-strip.tsx`, which this change does not touch and which joins the plan into the account name through `fleetAccountName`. It was not run on a clean checkout.

## Follow-ups

- Remove the temporary folders `/tmp/logos.Yl1z`, `/tmp/shot.97ge` and `/tmp/fleetshot.T0qN`. The command that included their removal was denied.
- Fix the `fleet-page.test.tsx` failure.
- Typecheck on a host with more memory.

## 876 problems

- The 876-projects tools were not available, so `projects_context`, `execution.report` and `projects_session end` were not called.
- The launch named Brief "Account names and plan details from sign-in files" (`impbrf_01a241038cb777ec88ac94e03b0b762d`) but its objective was Brief 07. This work follows the objective.

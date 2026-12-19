# Overlays, actions, page header and form helpers report

Issue: PROJ-979 · Plan: Adaptive layer in 876 Projects, Phase 2 · Worker: Duet

## Summary

Projects now has Console's intent-based overlays, action descriptors with the command registry, the page header and the form helpers, copied from 876-workspace/876 at `e846551a3` and shown in the gallery. The shell module came with them, because the overlays and actions import parts of it; Phase 3 wires it into the Projects shell. No page uses any of it yet.

## Changes

- **Overlays** (`adaptive/overlay/`, with `presentations/`): copied. Back closes the top overlay first through `use-overlay-history` (Console D11); dialogs with fields lift above the phone keyboard through `use-keyboard-inset`.
- **Actions** (`adaptive/actions/`): copied. `PageAction` descriptors are plain data; handlers register with `useActionCommands`.
- **Projects common actions** (`adaptive/actions/projects-common-actions.ts`, new): `createIssueAction`, `createGoalAction` and `openSearchAction` (with `OPEN_SEARCH_COMMAND`) replace Console's Users, Organizations and Apps header actions in the copied tests and the gallery.
- **Page header** (`adaptive/page-header/`) and **form helpers** (`adaptive/form/`): copied.
- **Shell** (`adaptive/shell/`): copied unchanged so the overlays (`dock-host`), phone actions (`chrome-slot`) and the page header test (`page-chrome`, `phone-top-bar`) resolve. Nothing renders it yet.
- **Test harness**: `src/test/phone-shell-harness.tsx` copied from Console for the shell tests.
- **Guard**: `adaptive/no-arbitrary-values.test.ts` copied; the layer has no Tailwind arbitrary lengths.
- **Icons**: `Funnel` added to `components/ui/icons.ts`.
- **Gallery**: Overlays and Actions sections; the Actions header switcher offers Fixtures, Issues and Goals.
- **Browser specs**: `overlays.spec.ts` and `actions.spec.ts` copied to `tests/ui/projects/adaptive/`, with Projects project names and headers.
- **`SOURCE.md`**: new modules, rewritten files and intended differences recorded.

## Changed files

- `src/design-system/adaptive/overlay/*` (18 files, new)
- `src/design-system/adaptive/actions/*` (11 files, new, including `projects-common-actions.ts` and its test)
- `src/design-system/adaptive/page-header/*` (3 files, new)
- `src/design-system/adaptive/form/*` (4 files, new)
- `src/design-system/adaptive/shell/*` (16 files, new)
- `src/design-system/adaptive/no-arbitrary-values.test.ts` (new)
- `src/design-system/adaptive/SOURCE.md`
- `src/test/phone-shell-harness.tsx` (new)
- `src/components/ui/icons.ts`
- `src/app/dev/adaptive/page.tsx`, `sections.ts`, `_sections/overlays-section.tsx`, `_sections/actions-section.tsx` (new)
- `tests/ui/projects/adaptive/overlays.spec.ts`, `actions.spec.ts` (new)

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/design-system/adaptive` | Passed: 23 files, 144 tests (overlay, keyboard inset, overlay history, presentation, actions, place actions, Projects common actions, page header, form, shell, environment, states, arbitrary values) |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json` | 1 error, the same as on `main`: `cloudflare:workers` types in `src/lib/auth/shared-session-cache.ts` |
| `pnpm exec eslint <changed files>` | Passed, no warnings |
| Gallery browser specs (`overlays.spec.ts`, `actions.spec.ts`) | Not run: this cloud session has no browser. Requirement 1 (Back closes the top overlay in Chromium and WebKit) is proven by `overlays.spec.ts` once run, and by `use-overlay-history.test.tsx` in Vitest |
| Screenshots 390×844 and 1440×900, light and dark | Not taken: no browser in this session |

## Deviations

- The shell module (`adaptive/shell/`) is copied in this phase, not Phase 3. Console's overlays, phone actions and page header test import `shell/dock-host`, `shell/chrome-slot`, `shell/page-chrome` and `shell/phone-top-bar`, and those import back into actions and overlays, so the modules cannot compile apart. Phase 3 still does the shell work the Brief describes: the survey, `projects-top-bars.ts`, rendering it from `shell.tsx` and the deletions.
- `phone-shell-harness.tsx` comes in this phase for the same reason.
- Requirement 4: Projects' `design-system/overlays/*` and `primitives/button.tsx` match Console's apart from the `cn` import path, so no primitive needed changing.

## Known limitations

- Browser specs and screenshots not run (no browser).

## Follow-up actions

- Run `pnpm exec playwright test tests/ui/projects/adaptive/overlays.spec.ts tests/ui/projects/adaptive/actions.spec.ts` on a machine with browsers and record the screenshots.

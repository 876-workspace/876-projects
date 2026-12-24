# Type icons and face-then-logo attribution on Recently completed

Issue PROJ-1237. Owner, 2026-12-24, after seeing the live card on their phone. Do not commit or push; the orchestrator reviews and commits.

## Objective

Each Recently completed row leads with an icon for the kind of thing that finished, and its bottom line shows the time on the left and, hard right, the person's avatar then the AI model's logo, with no names.

## Where to work

- Edit in `/root/wt/rc-type-icons` on hz-main (branch `feature/recently-completed-type-icons`, from main `a4184d32`). It has no `node_modules`.
- Run tests on powerhouse, where `/root/wt/rc-type-icons` is installed and the SDK built. Sync, then test:
  `rsync -a --delete --exclude node_modules --exclude .git --exclude .next --exclude 'sdk/dist' /root/wt/rc-type-icons/ powerhouse:/root/wt/rc-type-icons/`
  `ssh powerhouse 'export PATH=$HOME/.local/share/fnm/node-versions/v22.23.2/installation/bin:$HOME/.local/share/pnpm:$PATH; cd /root/wt/rc-type-icons && pnpm exec vitest run src/features/home'`
  For a typecheck: the same ssh with `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit -p .`
- Do not build or run a dev server on hz-main.

## Scope

Edit only `src/features/home/recently-completed-row.tsx`, `src/features/home/recently-completed-row.css` if needed, `src/features/home/recently-completed-card.test.tsx` (and `home-dashboard.test.tsx` only if it breaks), and the report file. No API, SDK or contract changes.

## Current code (`recently-completed-row.tsx` on main)

- `LeadingMark`: issue and rollup rows show `ProjectMark` (project monogram, "8C", "8B"); goal rows `RectangleStackIcon`; release rows `TagIcon`; rows with no project `HashtagIcon`.
- `RowMeta`: left, relative time then `ModelName` (logo + name, `+N` for more models); right, `ContributorStack` (up to three 18 px avatars, `+N`) or `TeamMark`, then a truncating label (team name, else first person's name).
- Row types from `RecentlyCompleted['rows']`: `issue`, `rollup` (with optional `goal`), `goal`, `release`. Attribution: `people` (≤3) + `peopleCount`, `models` (≤3) + `modelCount`, `team`, `teamCount`.
- Logo-only model mark: `AiBrandIcon` from `@/ai/branding/react/ai-brand-icon` with a key from `resolveModelLogoKey` (`@876/projects/shared/ai-branding/identity`); see how `src/ai/catalog/model-name.tsx` resolves `resolvedIconKey` and renders the icon, and reuse that path.

## Requirements

1. `LeadingMark` shows the row TYPE, for every row, in a 32 px rounded tile (light tint of the type colour, icon in the type colour, both from design tokens or Tailwind palette classes that pass 3:1 for the icon in light and dark):
   - goal row: a target icon (concentric circles);
   - rollup row (any group of three or more issues, with or without a goal): a stacked-layers icon;
   - issue row: a circle-with-tick icon;
   - release row: a tag icon.
   Use existing icons from `@/components/ui/icons` where they fit (search it); otherwise an inline stroke SVG in the row file. Each tile has `role="img"` and an `aria-label`: "Goal completed", "Issues completed", "Issue completed", "Release published". Remove the `ProjectMark` and `HashtagIcon` use from this file. The project name stays in the context line (unchanged).
2. `RowMeta`: left, the relative time only. Right, flush right: the avatar stack (as today, no label), then the model logos: one `AiBrandIcon` per distinct logo key (two Claude models show one logo), at most three, then `+N` when `modelCount` exceeds those shown. No person name, team name or model name as visible text. When there are no people but a team, the `TeamMark` stays in the avatar position with no name.
3. Accessibility: the right-hand group has `role="img"` and an `aria-label` naming everyone and every model, e.g. "Raheem McDonald and 2 others, with Claude Opus 5.6 and Claude Sonnet 5.6"; the same text as `title`. Logos are `aria-hidden` inside it.
4. The meta line never wraps at 390 px; avatars and logos never shrink.
5. Tests in `recently-completed-card.test.tsx`: each row type renders its labelled type tile and no `ProjectMark`; no person or model name appears as visible text in the meta line; the right-hand group's `aria-label` names the people and models; two models sharing a logo render one logo; `modelCount` 4 renders `+N`.

## Verification

`pnpm exec vitest run src/features/home` on powerhouse (after rsync) passes; the root typecheck there passes or you report its errors. Report the commands and results.

## Deliverables

The code above and `plans/recently-completed-type-icons/reports/01-type-icons-and-face-then-logo-attribution.md` with Summary, Changed files, Verification and anything left.

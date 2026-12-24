# Report: type icons and face-then-logo attribution on Recently completed

Issue PROJ-1237. Brief `01-type-icons-and-face-then-logo-attribution.md`. Nothing committed or pushed.

## Summary

- Every row now starts with a 32 px rounded tile showing what kind of thing finished. The tile is `role="img"` and carries `data-slot="row-type"`:
  - goal: a target icon, drawn as an inline SVG, violet tokens, labelled "Goal completed";
  - rollup, with or without a goal: a stacked-layers icon, drawn as an inline SVG, blue tokens, labelled "Issues completed";
  - issue: `CheckCircleIcon`, green tokens (`good`), labelled "Issue completed";
  - release: `TagIcon`, amber tokens, labelled "Release published".
  Each tile uses the `bg-*-soft` / `text-*-fg` token pairs from `theme.css`, which have light and dark values. `ProjectMark` and `HashtagIcon` are no longer used in the row. The project name still appears in the context line.
- The meta line has the relative time on the left. On the right, pushed to the edge with `ml-auto`, is one `role="img"` group: the avatar stack, or the `TeamMark` when there are no people, followed by the model logos. There is no visible name text.
  - Logos use the same lookup as `ModelName`: `resolveModelLogoKey({ model: key })`, then `{ model: name }`, rendered with `AiBrandIcon` at 16 px.
  - Logos are de-duplicated by key, so two Claude models show one logo. At most three are shown, then `+N`, where N is `modelCount − models.length`.
- The group's `aria-label` and `title` hold the same text, for example "Raheem McDonald and 2 others, with Claude Opus 5.6 and Claude Sonnet 5.6". Models past the listed ones are named as "N other model(s)". With no people, the team name or "N teams" is used. With no people and no team, the text starts "With …". The avatars and logos inside the group are `aria-hidden`.
- The line uses `flex-nowrap whitespace-nowrap`. The time, the group, the avatars, each avatar and each logo are all `shrink-0`.

## Changed files

- `src/features/home/recently-completed-row.tsx`
- `src/features/home/recently-completed-card.test.tsx`. I updated the existing assertions to the new labels and to no visible names, and added the "Row type tiles" (5 cases) and "Row meta line" (4 tests) suites. These replace the old phone test for the model name and label.
- `recently-completed-row.css` and `home-dashboard.test.tsx` are unchanged.

## Verification

All of these ran on powerhouse after `rsync -a --delete --exclude node_modules --exclude .git --exclude .next --exclude 'sdk/dist' /root/wt/rc-type-icons/ powerhouse:/root/wt/rc-type-icons/`:

- `pnpm exec vitest run src/features/home`: 2 files and 47 tests passed. The run prints React `act(...)` warnings from the asynchronous preference fetch. Existing tests such as "titles a project rollup…" and "pins and sets a default…" show them too, so they are not caused by this change.
- `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit -p .`: no errors.

## Left open

- Nobody has looked at it on a real 390 px screen. Only the class-level no-wrap and no-shrink checks have been run.
- A model whose logo can't be resolved shows `AiBrandIcon`'s initials fallback. It is de-duplicated by model name.

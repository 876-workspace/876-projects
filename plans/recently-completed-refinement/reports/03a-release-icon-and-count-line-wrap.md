# Release icon and count line wrap

## Summary

Release rows now use `TagIcon`, the icon release pages use. The count line wraps
only between its parts, so a number stays with its word. With no completed issues
but a goal or release, it reads "Completed in the last 24 hours · 1 goal" (or
"… 7 days"). Spaces inside each part are non-breaking, and each dot stays with
the part after it. Scoped tests pass. The card was not looked at in a browser.
Nothing is committed.

## Changed files

- `src/features/home/recently-completed-row.tsx`: `ArchiveBoxIcon` replaced by
  `TagIcon`
- `src/features/home/recently-completed-card.tsx`: count line
- `src/features/home/recently-completed-card.test.tsx`: the count line cases now
  compare exact text, including the non-breaking spaces, and cover zero issues
  with a goal and with releases

## Verification

| Command | Result |
| --- | --- |
| `pnpm exec vitest run src/features/home` | 2 files, 39 tests passed |
| `pnpm exec prettier --check` on the three source files | passed |
| `pnpm exec eslint` on the three source files | exit 0 |
| `pnpm exec tsc --noEmit -p .` | exit 2: one TS2307 in `.next/dev/types/validator.ts` for `src/app/dev/recently-completed/page`, which is not in the tree. No source errors |
| `git diff --check` | exit 0 |
| Browser check of the card at 390 px | not run |

## Known limitations

- The first part, such as "119 issues completed in the last 24 hours", can no
  longer break. It was not measured in columns narrower than a 390 px phone.
- No test asserts which icon a release row draws.

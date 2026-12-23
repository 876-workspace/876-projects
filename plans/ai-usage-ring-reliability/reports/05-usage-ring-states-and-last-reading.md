# Usage ring states and last reading report

## Summary

The ring takes its place in the header at once and keeps it while usage loads or cannot be read. It shows the viewer's last reading from the past day, muted, and tries again after 2, 5, 10 and 20 seconds.

## Changes

- **Retries:** `LiveRefreshController` takes `retryDelaysMs` and counts failures in a row. Without the option its timing is unchanged.
- **Settling:** `settleUsageSummary` removes the percentage of a limit that has reset and works out the ring, order and headline again.
- **Older readings:** without a fresh reading the ring shows the most-used older one and says its age.
- **Last reading:** kept in `localStorage` for each organization and user for 24 hours, checked against its shape, and cleared on sign-out and on a refusal.
- **Hook, ring, sheet and Home tile:** all read one `phase`. The sheet has placeholders, a retry and an offline message.

## What a signed-out person sees

An ended session answers 401. The hook treats it as a failed read, so the last numbers stay, muted, and the sheet says "Could not refresh". Nothing in the hook sends anyone to sign in. The signed-in layout does that: `src/app/(app)/layout.tsx` redirects to the sign-in page on the next page load or navigation. Signing out with the menu clears every stored reading.

## Changed files

- `.changeset/usage-ring-stays.md`
- `sdk/src/usage-summary.test.ts`
- `sdk/src/usage-summary.ts`
- `src/components/shell/account-sheet.test.tsx`
- `src/components/shell/account-sheet.tsx`
- `src/components/shell/shell-chrome.tsx`
- `src/components/shell/shell.tsx`
- `src/components/shell/sidebar.test.tsx`
- `src/components/shell/sidebar.tsx`
- `src/design-system/adaptive/pwa/offline-banner.tsx`
- `src/design-system/adaptive/pwa/use-online.ts`
- `src/features/agents/polling/live-refresh-controller.test.ts`
- `src/features/agents/polling/live-refresh-controller.ts`
- `src/features/agents/polling/use-live-snapshot.ts`
- `src/features/usage/last-usage-summary.test.ts`
- `src/features/usage/last-usage-summary.ts`
- `src/features/usage/usage-control.test.tsx`
- `src/features/usage/usage-control.tsx`
- `src/features/usage/usage-fixtures.ts`
- `src/features/usage/usage-ring.test.tsx`
- `src/features/usage/usage-ring.tsx`
- `src/features/usage/usage-sheet-body.tsx`
- `src/features/usage/usage-sheet-status.tsx`
- `src/features/usage/usage-sheet.test.tsx`
- `src/features/usage/usage-sheet.tsx`
- `src/features/usage/usage-widget.test.tsx`
- `src/features/usage/usage-widget.tsx`
- `src/features/usage/use-usage-summary.test.tsx`
- `src/features/usage/use-usage-summary.ts`
- `src/types/agent-session-polling.ts`
- `src/types/usage.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/usage-summary.test.ts` | 22 passed in 1 file |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm exec vitest run --config vitest.config.ts src/features/usage src/features/agents/polling src/components/shell` | 203 passed in 21 files |
| `pnpm exec tsc --noEmit` | No errors |

## Deviations

- `ring.readAt` and `limits[].readAt` are new, so that the client can keep an older reading's age right.
- The hook also returns `refreshFailed`, because `old` alone cannot tell a stored reading from a failed refresh.
- A refusal holds until the next good answer. A failure after it does not bring the earlier numbers back.
- The Home tile gets its viewer from the shell's context.
- `useOnline` was moved out of the offline banner so that both use it.

## Known limitations

- If a request finishes in the same moment as a sign-out, it can store a reading after the clear. The key belongs to that user, and the reading expires within a day.

## Follow-up actions

None.

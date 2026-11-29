Implement PROJ-196 (read it with projects_read resource issue ref PROJ-196). It holds the owner's exact requirements for the live view card; follow them item by item.

Work only in /root/wt/proj193 (branch fix/proj-193-expire-access-requests; Phase 1 changes are already there, keep them). Do not commit; the orchestrator reviews and commits.

Files to start from: src/features/agents/presence/live-scope-card.tsx (header time, StageTrack + MilestoneBadges rows, SessionFleetLine, rollup, CurrentTaskLine), agent-row.tsx, execution-list.tsx, row-status.ts / row-status-ui.tsx, stage-track.tsx, milestone-badges.tsx, adapter.ts, types.ts. Find where "Waiting for the next prompt" and the "Observed" pill / "Source …" text are produced and change them at the source.

Rules: read .agents/rules/frontend/index.md first and only the rows that match. Keep the existing visual style (owner likes it). Copy is sentence case, short and plain. UI-only; don't change API shapes. Another worker (PROJ-193) is changing access-request filtering in apps/api and the adapter's pendingAccessRequests; don't touch that logic.

Verify: pnpm typecheck (or the repo's equivalent), the presence tests (src/features/agents/presence/*.test.*), and screenshots of the card at 390px and 1280px, before and after, using the existing test fixtures or a storybook/dev route with fixture data (no production data). Use the pre-installed Playwright/Chromium; do not install browsers. Put screenshots in /tmp/proj196-shots/ and list them in your report.

Final report: files changed, what changed on the card face vs the expanded details, test/typecheck output, screenshot paths.

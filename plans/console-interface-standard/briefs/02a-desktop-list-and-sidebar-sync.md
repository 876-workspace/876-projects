# Desktop list footer, rows, search and sidebar from current Console

Issue: PROJ-1296 · Plan: Console interface standard in Projects, Phase 2a · Report: `reports/02a-desktop-list-and-sidebar-sync.md`

## Objective

The desktop part of Phase 2, in small saved steps. Read `00-worker-rules.md`, section 2 and section 3 of `02-adaptive-layer-sync.md`, and D02. Nothing else in the plan is needed.

## Where to work

- Worktree `/root/wt/pcs-02-adaptive-sync`, branch `feature/console-interface-standard-02-adaptive-layer-sync`. It holds Phase 1.
- `export PATH=/root/.local/share/fnm/node-versions/v22.23.2/installation/bin:$PATH CONSOLE_REPO=/root/projects/876`
- `node_modules` is a link to the main checkout. Do not install or change packages.

## Steps

Do them in this order. Each is one commit.

1. Primary buttons readable on hover in dark mode (Console commit `3b2c45a14`)
2. List rows as rounded tiles on hover (`data/list-row.tsx`)
3. List footer pinned to the bottom (`layout/list-footer.tsx`, `data/data-table-pagination.tsx`, `layout/page.tsx`, `layout/list-detail-shell.tsx`, and the `list-footer` rule in `components.css`)
4. Sidebar resize and hidden scrollbar (`components/shell/sidebar-resize.tsx`, `.ds-sidebar-resize`, `.ds-sidebar-scroll`). The sidebar is inset by 8px since Phase 1, so check the handle's position
5. Search row in the list header (`ResourceList.Search`, `components/patterns/query-search-bar.tsx`, `forms/inline-search-input.tsx`)

## Saving

This Brief allows commits, unlike the shared rules. After each step, run the tests beside the files and ESLint on them, then commit with a conventional message (no Issue key, no AI attribution) and push to this branch. Never leave a step half done in a commit. Do not open a pull request.

## Limits

- Usage on this account is short. Read one file's difference at a time. Do not explore beyond the files named.
- This machine is small: no full typecheck, dev server or browser. Mark them "Not run".
- Do not start other agents.

## Out of scope

Phone changes, the More sheet, removal of the pills, the header chip row, `SOURCE.md` tables beyond the files you copied. Those are Phase 2b.

## Verification

Tests beside each changed file, and ESLint. Write the report last, commit it and push. If you run short, write it early with What remains.

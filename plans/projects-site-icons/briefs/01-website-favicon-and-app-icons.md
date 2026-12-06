# Add the website favicon and app icons to 876 Projects

Phase: 1
Issue: PROJ-379
Report: `plans/projects-site-icons/reports/01-website-favicon-and-app-icons.md`
Depends on: nothing.

Read `plan.md` first.

## Objective

The 876 Projects website serves the new 876 Projects icon as its favicon, installed-app icon, maskable icon and Apple
touch icon.

## Scope

Worktree `/root/wt/projects-site-icons`, branch `feature/projects-site-icons`, repository `raheemja/876-projects`.
Do not commit.

## Current code (verified 2026-12-06 at origin/main, rc.21)

- `src/app/` has `manifest.ts` and no `favicon.ico` or `icon.*`; that is why browsers show a globe.
- `src/app/layout.tsx` sets `metadata.icons.apple` to `/pwa/apple-touch-icon.png`.
- `public/pwa/` holds old placeholder `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`,
  `icon-maskable-512.png`, `icon-source.svg` and `offline-recovery.js` (keep that one).
- `src/app/manifest.ts` already lists `/pwa/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and
  `apple-touch-icon.png`.
- Sources, read only, in the 876 workspace repository: `/root/projects/876/assets/application-icons/876-projects.svg`
  (rounded tile) and `876-projects-maskable.svg` (full bleed, letter group at 80%), and the 512 px PNG
  `/root/projects/876/packages/core/assets/application-logos/876-projects.png`. The SVGs have the letters as paths and
  no `<text>` or font references.

## Requirements

- Replace `public/pwa/icon-source.svg` with the content of `876-projects.svg` (same file name).
- Export `icon-512.png` (512) and `icon-192.png` (192) from the rounded SVG, `icon-maskable-512.png` (512) from the
  maskable SVG, and `apple-touch-icon.png` (180) from the maskable artwork at 100% scale. Install the rasteriser
  (for example `@resvg/resvg-js` or `sharp`) in a scratch directory under `/tmp/projects-icon-tools/`, never in the
  repository. Check `/tmp/app-icons-tools/` first; it may already hold one. Keep each 512 px PNG under 60 KB.
- Add `src/app/icon.svg` (the rounded SVG) and `src/app/favicon.ico` containing 16, 32 and 48 px PNG images (an ICO
  with embedded PNG is valid; a small Node script in the scratch directory can write the header). Render 16 and 32 px
  without the inner edge stroke if the SVG has one.
- Do not change the manifest unless a path or size there is wrong after the export.
- Look at a contact sheet of every icon at 512, 180, 64, 32 and 16 px on a white and a `#1b1b1d` background, compare
  with the 512 px PNG in Core, and fix anything off-centre, clipped or blurry.

## Constraints

- pnpm only; no new dependencies in any `package.json`; no edits to `pnpm-lock.yaml`.
- No heavy commands on this machine (hz-main is shared): no build, no full typecheck, no full test suite. If an
  existing test asserts the old icon files, run only that test.
- No version fields, no compatibility aliases, no docs files. Do not touch the 876 workspace repository.

## Out of scope

Project logos inside the app; releasing or deploying.

## Verification

- `git status` lists only the paths above.
- Each PNG and the ICO have the expected type and size (read the header bytes; the `file` command is not installed).
- `rg -n "<text|font-family" public/pwa/icon-source.svg src/app/icon.svg` returns nothing.

## Deliverables

The files above and a report at the Report path: Summary, Changes, Changed files, Verification (table), the exact
generation steps and tool versions, Deviations, Known limitations.

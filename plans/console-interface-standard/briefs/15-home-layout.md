# Personal Home layout and project overview tiles

Issue: PROJ-859 · Plan: Console interface standard in Projects, Phase 15 · Report: `reports/15-home-layout.md`

## Objective

People arrange Home and project overviews with the tiles and editor that Projects dashboards already have.

## Check first

- `src/features/insights/` already has a catalog sheet, layout editing, tile menus and renderers for `/dashboards`. Saved dashboards use the `dashboard` saved-view type, which stays (D03).
- `home-dashboard.tsx` is a fixed layout. `/settings/dashboard` manages custom-module widgets shown under it.
- The loading plan's Phase 6 (PROJ-1196) makes Home sections independent. Merge it first if it is on `main`. If it is still open, a fleet worker waits for the orchestrator. A cloud agent goes ahead, keeps each Home section behind its own boundary, and says so in the pull request.

## Requirements

Requires Phase 2.

1. Home is a dashboard with a built-in default layout that shows what Home shows today, in the same order: active work, recently completed, projects, agents, custom-module widgets.
2. **Customize** in the page's menu starts editing: add from the catalog, remove, resize and reorder by drag or by keyboard, then Save, Cancel or Reset to default.
3. A layout is personal. Someone with `settings.edit` can set the organization's default. A person who never customized follows it.
4. The present Home sections become catalog tiles with the same data and live updates. Each tile loads and fails by itself.
5. A person sees and can add only tiles their permissions and modules allow. The server checks this for each tile. A saved tile that is no longer allowed is left out and stays saved.
6. Project overviews use the same grid with project tiles, and one default layout per organization.
7. On a phone, tiles are one column in the saved order, and editing is a list with handles.
8. Move the module-widget choices from `/settings/dashboard` into the layout, then delete that page and its manager. Include the one-time conversion as a dry-run script, as in Phase 3.

## Out of scope

New metrics, My Work, sharing dashboards.

## Verification

- A test that a tile without permission is refused by the API, not only hidden
- A failed tile leaves the others working
- Number of requests for the default Home is not higher than before
- Keyboard-only editing in the browser
- Screenshots of Home, editing, the catalog and a project overview, light and dark, desktop and phone

# Console colours, sidebar and table look applied

## Summary

Projects has Console's Mist colours, tinted cards, floating glass sidebar with coloured icons, small-capital table headers, striped rows and 12.5px desktop body text. The values are in the token and component stylesheets (D01).

## Changes

- Light tokens in `tokens.css` and `tokens.json`. The card is `#fbfcfe`, which is Console's 30% frame tint worked out.
- Desktop body, small and caption text are 12.5, 11.5 and 10.5px and still follow the text size setting. Phone sizes are unchanged.
- Tables: striped rows with rounded ends, a tinted hover in place of the lift, and an accent fill for selected rows.
- Sidebar: inset card with a shadow. Glass in light mode, the raised surface in dark mode. Icon colours repeat in Console's order.
- Phone list icons are line icons in their tone, without the solid tile.
- The light browser theme colour and the manifest's background match the new frame.
- The sidebar's collapse button has no ring, and the custom accent picker starts from the new accent.

## Changed files

- `src/design-system/theme/tokens.css`, `tokens.json`, `components.css`, `sidebar.css`
- `src/design-system/data/data-table-column-header.tsx`
- `src/design-system/navigation/destination-icon.tsx`
- `src/app/layout.tsx`, `src/app/manifest.ts`, `src/app/(app)/settings/theme/page.tsx`

## Verification

| Check                                                                      | Result                                                                        |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Vitest: theme, data table, sidebar and account sheet files                 | 199 passed                                                                    |
| ESLint on the changed TypeScript files                                     | Passed                                                                        |
| Contrast of body text                                                      | 9.70 on the card, 9.28 on a stripe                                            |
| Contrast of muted text                                                     | 5.46 on the card, 5.22 on a stripe, 5.14 on the frame, 4.95 on a selected row |
| Contrast of white on the accent                                            | 6.29                                                                          |
| Typecheck of the web app, on powerhouse with the first two Phase 2 changes | Passed                                                                        |
| `/dev/adaptive` lists and shell, desktop light and dark, phone light       | Rendered. New colours and headers show; dark is unchanged                     |
| Comparison with Console and signed-in pages                                | Not run. Phase 16 does it                                                     |

## Deviations

- Icon colours follow the row order, as in Console, not a fixed colour for each destination.
- The older `sidebar.css` geometry stays. Phase 2 compares it with Console's.

## Known limitations

- Pinned cells do not exist yet. Phase 5 makes them opaque on both stripes.
- A custom personal theme and Extra large text were not checked in a browser.

## Follow-up actions

The sidebar is not in the gallery, so nobody has seen it in a browser yet. Phase 2 adds it to the gallery and checks it, light and dark, expanded and collapsed.

## Corrections after review

Made on the Phase 2 branch, because Phase 1 was already merged:

- The manifest's background is the new frame colour, as the Brief asks. It was left dark.
- The collapse button lost its ring, as in Console's floating sidebar.
- The custom accent picker still started from the old blue.
- The comment above the table rules described the removed hover lift, and the changeset was missing.

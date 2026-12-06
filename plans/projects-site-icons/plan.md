# Website favicon and app icons for 876 Projects

Project: PROJ
Issue: PROJ-379
Goal: Project appearance
Related: PROJ-374, INV-376

## Summary

The 876 Projects website has no favicon, so browsers show a generic globe, and its app icons in `public/pwa` are the
old placeholders. The new 876 Projects icon already exists as SVG sources in the 876 workspace repository. This plan
gives the website its favicon and replaces its PWA icons with the new ones.

## Phases

1. Website favicon and app icons. Brief `briefs/01-website-favicon-and-app-icons.md`.

## Risks

- The change reaches users only with a Projects Cloud release. Release timing is the release owner's decision.
- Browsers cache favicons for a long time; a new icon can take a reload to appear.

## Verification

- `/favicon.ico` and the icon route return the new icon files; the manifest lists the new PNGs.
- Each exported PNG is checked visually at 512, 180, 32 and 16 px.

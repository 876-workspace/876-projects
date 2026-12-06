## Summary

Added the 876 Projects website favicon and replaced the installed-app icons with the supplied artwork.

## Changes

The rounded SVG supplies the website icon, the 192 and 512 px PNGs and the favicon. The favicon's 16 and 32 px images omit the two edge strokes. The full-bleed maskable SVG supplies the maskable and 180 px Apple icons. The manifest and layout already reference the correct paths and sizes.

## Changed files

- `public/pwa/icon-source.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`
- `src/app/icon.svg`, `src/app/favicon.ico`
- This report in the existing plan folder.

## Verification

| Check | Result |
| --- | --- |
| `node /tmp/projects-icon-tools/verify.cjs` | Observed: PNG headers and dimensions correct; ICO has three embedded PNGs at 16, 32 and 48 px. The 512 px files are 31,310 and 22,565 bytes. |
| `cmp public/pwa/icon-source.svg /root/projects/876/assets/application-icons/876-projects.svg && cmp src/app/icon.svg public/pwa/icon-source.svg` | Observed: both copies match the source. |
| `rg -n '<text\|font-family' public/pwa/icon-source.svg src/app/icon.svg` | Observed: no matches (exit 1). |
| `rg -n 'icons:\|/pwa/(icon\|apple)' src/app/manifest.ts src/app/layout.tsx` | Observed: manifest and Apple metadata reference the exported files; manifest sizes match. |
| `node /tmp/projects-icon-tools/contact.cjs` and visual inspection of `/tmp/projects-icon-tools/contact.png` | Observed: source SVG, all PNGs, each ICO entry and Core PNG on white and `#1b1b1d` at 512, 180, 64, 32 and 16 px. Artwork matches Core; no clipping or centering defect seen. Enlarged small raster images blur as expected; native sizes are legible. |
| `git status --short --untracked-files=all` | Observed: only the seven icon assets and the pre-existing untracked plan folder; this report was added afterward. |
| `docs.check` on the seven assets | Observed: nothing required; initial call without project ID failed, retry with project and Run IDs passed. |
| Build, full typecheck and full test suite | Not run: excluded by the Brief. No existing icon-file test was found with `rg -n 'icon-(192\|512)\|apple-touch-icon\|icon-source' --glob '*test*' .`. |

## Generation steps

Node v22.23.2, pnpm 11.3.0 and `@resvg/resvg-js` 2.6.2. `/tmp/app-icons-tools/` did not exist. Ran `mkdir -p /tmp/projects-icon-tools && pnpm --dir /tmp/projects-icon-tools add @resvg/resvg-js`, then saved the following as `/tmp/projects-icon-tools/generate.cjs` and ran `node /tmp/projects-icon-tools/generate.cjs`:

```js
const fs = require('fs');
const { Resvg } = require('@resvg/resvg-js');
const root = '/root/wt/projects-site-icons';
const rounded = fs.readFileSync('/root/projects/876/assets/application-icons/876-projects.svg', 'utf8');
const maskable = fs.readFileSync('/root/projects/876/assets/application-icons/876-projects-maskable.svg', 'utf8');
const small = rounded.replace(/^.*<rect x="3".*\n/gm, '');
function render(svg, size) { return new Resvg(svg, {fitTo:{mode:'width',value:size}}).render().asPng(); }
fs.writeFileSync(root+'/public/pwa/icon-source.svg', rounded);
fs.writeFileSync(root+'/src/app/icon.svg', rounded);
for (const [name,svg,size] of [['icon-512.png',rounded,512],['icon-192.png',rounded,192],['icon-maskable-512.png',maskable,512],['apple-touch-icon.png',maskable,180]]) fs.writeFileSync(root+'/public/pwa/'+name,render(svg,size));
const images = [16,32,48].map(size=>render(size<48?small:rounded,size));
const header = Buffer.alloc(6+16*images.length); header.writeUInt16LE(1,2); header.writeUInt16LE(images.length,4);
let offset=header.length;
images.forEach((img,i)=>{const p=6+i*16; header[p]=[16,32,48][i]; header[p+1]=header[p]; header.writeUInt16LE(1,p+4); header.writeUInt16LE(32,p+6); header.writeUInt32LE(img.length,p+8); header.writeUInt32LE(offset,p+12); offset+=img.length;});
fs.writeFileSync(root+'/src/app/favicon.ico',Buffer.concat([header,...images]));
```

## Deviations

No implementation deviations. No native todo tool was available in this harness; the plan and progress were recorded with `projects_session update`.

## Known limitations

The browser route and live browser tab were not exercised; a build was prohibited and the icon becomes visible in production after the next release. Browser favicon caching may delay the change.

# Recovered Shared Dependencies

Source repository: 876-workspace/876
Source commit: eba9ad6f69c6e3e2484984567236feed07653169
Source tag: portfolio-split-2026-10-20

At the October 2026 extraction, these direct shared dependencies were intentionally absent. They were recovered into this standalone workspace on 2026-10-22 from the pinned source commit:

- `@876/access-ui`
- `@876/account`
- `@876/billing`
- `@876/core`
- `@876/editor`
- `@876/settings`
- `@876/storage`
- `@876/time`
- `@876/time-ui`
- `@876/ui`
- `@876/work`
- `@876/workspace`

This list comes from manifests and is not a complete runtime dependency inventory. Provider dependencies, environment names and deployment configuration remain in the preserved source. Never copy secret values into this document.

The recovered transitive closure also includes `@876/device`, `@876/types`, `@876/sdk`, `@876/platform`, `@876/work-ui`, `@876/reports`, `@876/documents` and `@876/widgets`: 20 packages and 1,458 files in total. Content matches the extraction snapshot; 75 golden HTML files have trailing-newline normalization only. Root tooling and the pnpm lockfile were recovered and reconciled for the standalone workspace.

These are local source copies, with no submodules, subtrees or cross-repository workspace bridges. Future platform contract updates must be explicit. Historical extraction metadata above remains unchanged.

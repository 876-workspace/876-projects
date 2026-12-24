# Visibility for every row type

Extends the feed plan's D02 (only issues the viewer can read).

## Decision

Issue rows, rollup previews, faces, team names and every count come from the same visibility-filtered query. Goal rows apply goal and project read access; release rows apply project read access and the releases module check. Each type has its own leak test: a hidden project never appears in rows, faces or counts.

Hiding Everyone from members is tidiness, not security: a member who can read an organization-visible project can find its issues in Issues anyway.

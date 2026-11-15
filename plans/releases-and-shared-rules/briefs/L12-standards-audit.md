# L12: releases built under a rule revision

**Trigger:** a compliance or security question needs it. D19 (I32). Text: `guidance/later.md` § L12.

## Do

`GET /organizations/:organizationId/guidance/:guidanceId/releases?revision` lists Releases whose `standardsSnapshot`
contains the slug, with the revision each was built under and whether it was behind the latest at the time. Tab
"Releases" in the shared rule drawer; `release_get` shows the snapshot with behind/edited marks.

## Tests

Reverse lookup over JSON snapshots with an index on the slug (GIN or a derived table if the query is slow on 10k
releases; measure first).

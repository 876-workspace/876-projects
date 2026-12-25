# URL parameters for lists

## Decision

| Parameter | Meaning |
| --- | --- |
| `view` | `system:<id>` or `saved:<id>`. Absent means the person's default, else the list's default |
| `filter` | Unsaved conditions, base64url JSON |
| `sort` | `field` or `-field`, up to three, comma-separated |
| `columns` | Field IDs in order |
| `group` | Group-by field |
| `q` | Search text |
| `layout` | `table`, `list`, `board` or `cards`, where the list offers them |
| `starting_after`, `ending_before` | Page cursors |

Changing `view`, `filter`, `sort`, `group` or `q` clears the cursors. On a standard view, `filter` adds conditions. On a saved view it replaces them, and the page shows the view as modified.

`status`, `f`, `cursor`, `teamId`, `ownerUserId` and the other per-list parameters are removed. Links inside the app are updated in the same phase. No redirects are added.

## Rationale

These are the parameters Console and Invoice use, so the copied code works unchanged.

# List view contract and storage in Projects

## Context

876 Views is a contract package (`packages/views`), a storage service (Personalization) and a shared interface (`packages/ui/src/views`). Projects is standalone, so it cannot call the 876 Personalization service. Its `projects_saved_views` table holds six unrelated shapes: issue, project, initiative and plan lists, saved reports, and dashboards.

## Decision

- The contract is copied to `sdk/src/views/` and exported as `@876/projects/views`. The web app and the API share it.
- List views get their own table, `projects_list_views`, with the same record shape as 876: resource key, name, description, definition, visibility, owner and revision. A nullable `project_id` keeps views that belong to one project.
- `projects_saved_views` keeps reports and dashboards only. The `issue`, `project`, `initiative` and `plan` subject types are removed from it.
- A one-time script copies existing rows with their IDs, so favourites and defaults that point at `saved:<id>` keep working. It never deletes. The old rows are removed only after the counts match, as a separate runbook step.
- Visibility is `private` or `organization`. The owner edits, shares and deletes a view. People with `projects.edit` may edit or delete shared ones (`canEditProjects`, as today). Anyone who can see a view may duplicate it.
- An update sends `expectedRevision`. A mismatch returns 409, and the page offers Reload latest or Save as new.

## Rationale

The interface code can be copied almost unchanged when the record shape matches. Splitting lists from reports removes the per-type schema switch.

## Alternatives considered

- Keep the `filters` and `display` columns and translate: two shapes to maintain on every read.
- Role sharing: Projects has no stable role keys to share with.

## Consequences

`savedViewFilterSchemaFor` loses four cases. The plan and initiative view routes are deleted.

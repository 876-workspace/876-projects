# Harness installations as records, and machine facts as columns

## Context

`projects_machines` keeps operating system facts in `facts` JSON and installed tool versions in `inventories`
JSON. `projects_account_instances` names a harness by key and config folder. Reports cannot ask which
harnesses, versions or operating systems each person runs.

## Decision

- `projects_machines` gains columns: `platform`, `os_name`, `os_version`, `arch`, `kernel`, `cpu_model`,
  `cpu_count`, `total_memory_bytes`, `disk_total_bytes`, `facts_source`. The migration copies them from
  `facts`, then drops `facts`. Live metrics stay in `snapshot`.
- New `projects_harness_installations`: one row per machine, harness and binary path, with version, MCP state,
  hook state, `source`, `last_seen_at`, `last_check_at`, `last_check_result`, `last_check_detail`.
- `projects_account_instances` gains `harness_installation_id`.

## Rationale

These are the facts the owner wants in reports; columns and a table make them queryable.

## Alternatives considered

- Keep JSON and add views: hides the shape and leaves agent updates unvalidated.

## Consequences

The daemon publishes installations from its inventory; the fleet API returns them with each machine.

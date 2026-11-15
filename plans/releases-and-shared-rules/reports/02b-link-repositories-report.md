# Report 02b: Link repositories to Projects and re-send bindings

## 1. Result

Done with two limitations: (a) the old label-only bindings could not be removed, so each entity now holds both the old and the new binding; (b) `projects-web` has no `.` path binding. No entity was retired or deleted. Nothing was committed, pushed or deployed.

## 2. Repository links (17 of 17 linked, 0 failed)

Method: SDK `projects.delivery.repositories.linkProject(organizationId, repositoryId, projectIdOrKey)` (route `POST /v1/organizations/:org/delivery/repositories/:repositoryId/projects`), called from a throwaway script in the scratchpad using the SDK build in `sdk/dist` and the service credential from `~/.config/876/credentials.json`. The script is not committed.

- `repo_e90bfd2bed1643e48fb52884d4881b5e` (876) linked to CORE, BILL, DOC, WORK, TIME, CRM, COMM, STOR, WID, PERS, UI, ENT, ACCT, INV, CONS, CLOUD.
- `repo_bf1c77fa5ffa497c9db606618674a128` (876-projects) linked to PROJ.
- Read back with `delivery.repositories.listByProject` for CORE and PROJ: the link rows exist (rootPath empty).

## 3. Bindings re-sent

All 46 entities from report 02 now have repository-bound bindings, same kind, locator and role as the originals, with `repositoryId` set, `label` null, `evidenceSource` repository, `confidence` high, `verificationState` observed. 85 bindings were added (core-api path 1, a bulk pass of 78, and 6 for projects-web and projects-api).

Path of the call: the `software_entity_upsert` MCP tool is `software.upsert` followed by `software.bind` per binding; bindings were sent through `software.bind` directly (the entities already exist, so the upsert step would only bump the revision). Bind needs the entity id, not the key.

Read back with `software.detail` (the MCP `software_entity_get` returns only the id): every entity lists its repository-bound bindings, for example `core-api`: path `apps/api`, package `@876/api`, deployment-unit `apps/api` on repository 876; PROJ entities are on 876-projects.

## 4. Failures and exact errors

- `projects-web` path `.`: `projects/software-binding-invalid` ("The source binding is invalid for this project."), same as in report 02. Bound `src` (entry-point) instead. Deployment-unit `.` was accepted this time (previously rejected), so projects-web now has path `src`, package `@876/projects-app`, deployment-unit `.`. The old `netlify.toml` deployment-unit binding is still present, label-only.
- First call of the first test used the entity key and failed with `projects/software-entity-not-found`; entity ids are required.

## 5. Deviations and findings

- No unbind exists (SDK, API or MCP). A binding's identity includes the repository, so a bind with `repositoryId` creates a new binding and link instead of updating the label-only one. The old label-only bindings (about 85, label `repository 876` or `repository 876-projects`) are still attached to the same entities. Removing them needs a new unbind or retarget operation (a follow-up issue); until then each entity shows duplicate bindings, one unrepositoried and one repository-bound.
- My first bulk pass paginated with the wrong response field (`hasMore` instead of `has_more`), so it covered only the first 50 entities per Project; the label filter also missed the compound labels on projects-web and projects-api. A second pass and a direct bind covered the rest; the script skips bindings that already exist, so nothing was bound twice.
- `unit-*` entities in CONS and PROJ were not touched.

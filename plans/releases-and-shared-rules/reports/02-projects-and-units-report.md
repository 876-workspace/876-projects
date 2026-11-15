# Report 02: Projects, Software entities and repositories in 876

## 1. Result

Done, with two limitations: (a) bindings carry no `repositoryId` and (b) `projects-web` has no `.` bindings (details under Deviations). Both repositories are registered, 13 Projects were created and 4 existing ones reused, 46 Software entities exist, and 131 relations were added.

## 2. Changes (876 records only, no repository edits)

Repositories:
- `876-projects` = `repo_bf1c77fa5ffa497c9db606618674a128`
- `876` = `repo_e90bfd2bed1643e48fb52884d4881b5e`

Projects created (id):
- CORE `prj_d318b1c093be4abfb39338225fb4c355`
- BILL `prj_edb466c85e114a63ad666ee42f21d010`
- DOC `prj_fc45a3ef8e90452c95616e8683d4f91a`
- WORK `prj_1c6c28b7d7c741aaaca4841f09487f97`
- TIME `prj_7ac40886dbe24e2794c8428b20f75563`
- CRM `prj_0acebf4868cd453b8e4c414596e7aef7`
- COMM `prj_f4af9d8aaf504f4fa85f208a1cbefe92`
- STOR `prj_7956557eae2746208fefb0e77374cb5b`
- WID `prj_16812133091a438cb2bc9c672d02f8f0`
- PERS `prj_d7b2b2cd282d4abc9f96c6b0c0fc30cf`
- UI `prj_408e94ad66f14bcb97ba455e34e37b63`
- ENT `prj_608462d8e8694408b8a25009ea371efa`
- ACCT `prj_1b25e3a3a32c42ea865b811993a67d5b`

Projects reused (already existed, not in step 2): INV `prj_eb70eaae0d5e4f429d92a5def6862d14` (876 Invoice), CONS `prj_c01a2f97ac244eae94c07d9562928c31` (876 Console), CLOUD `prj_40fea2c11da247aa95e442485daefa80` (Projects Cloud), PROJ `prj_bfa90a3524b5431a8a1afb3126ac59fa` (Projects Community). No key was taken for the 13 created.

Software entities (key = id), all `accepted`, `repository`, `high`, `observed`, `stub`:
- CORE: core-api `swent_e6ea249bb2254659a42cd3ed89df945c`; pkg-core `swent_491da1684e674e278fd8d950d0df7887`; pkg-account `swent_e6ab83bbc98247a1bd92b438006531e8`; pkg-platform `swent_3822029f9feb4adab0ff74d0f529a6a9`; pkg-server `swent_0ee4f107d5774308a3962e97e2a33280`; pkg-telemetry `swent_59d9e339e8af4523bbefe2a2eb62b340`; pkg-data-protection `swent_536a12f97b0e4b8d8ab3309b9274ecca`
- BILL: billing-api `swent_e7c3073d755e492dab64d8341df1c8d5`; billing-worker `swent_313d2f9bf0bd4dbc9320f2601eec8904`; pkg-billing `swent_3d455bc3c3d24d98b5f7305a4cc2230e`
- DOC: documents-api `swent_e649b5f602764d1d941f717d57b22271`; pkg-documents `swent_f175942af99445ff88f23b7d97d2bf65`
- WORK: work-api `swent_d8b35a77f97849edbce20e95311d02cc`; pkg-work `swent_e6478be7d11f4594be45a25448f56d86`; pkg-work-widget `swent_09a45ed2fbcc46df9cda890a9ebe5476`
- TIME: time-api `swent_0893baf037544017973c49e115b0e7da`; pkg-time `swent_8b3355a041fd4afe812e378eeeb3f2f7`
- CRM: crm-api `swent_efbba9c7b9bb463a9182da796cc6b6fc`; pkg-crm `swent_7c23170ac3b443c59a8778197fcadae0`
- COMM: communications-api `swent_50053e61f3c54b12aef5f70fab72cdb0`; pkg-communications `swent_c87762fcdf2b4fcc8c3263581b30f3e6`
- STOR: storage-api `swent_7de62ca518f942e99e171555c8e34f2f`; pkg-storage `swent_c76ae60d4746426e936efa8b8d62afb7`
- WID: widgets-api `swent_66ff716d5c6f4c1ba889c0fd4db57a0c`; pkg-widgets `swent_cdf3d51de4fe40928e12277e36abc7ae`
- PERS: personalization-api `swent_0d8f4f5855f94d8095bb6181ef56befb`; pkg-personalization `swent_383182d7bc78487dac56af7e5e6ab4b9`
- UI: pkg-ui `swent_1457f676e121435780c4ce980ba8a121`
- INV: invoice-app `swent_28f444b7ab234be184b9809f3fb6e8d2`; pkg-invoice `swent_caa40a7e193040fca9fbc4da11c03d66`
- CONS: console-app `swent_e3d73f445f974f9ba61b10787db3e73e`; pkg-console `swent_f413f12e18b64c51bad9e17be883669f`
- ENT: enterprise-app `swent_6e5de18adeeb49e58f880e5fc3e2a9d8`
- ACCT: account-app `swent_d624efad8c2c4640800fef1054e75e0a`
- CLOUD: cloud-host `swent_a87885b0589848edb13b38fa4a116a93`; pkg-projects-hosted `swent_d1597d1828c64dcda5abd2ceb24ba81d`; pkg-projects-customers `swent_370807c09bc34e0cbfc2870ff7cd5eb6`; pkg-projects-delivery-library `swent_6afa1e2b6d244f18a9c9d8e6e5cec633`; pkg-projects-finance `swent_03dec5f0d6ba4ddc892353ae50264147`; pkg-projects-portal `swent_5309763a74194c4faaccf12bbb0c2400`; pkg-projects-time `swent_7171d11f04b8484ea2d1f7789b95adae`
- PROJ: projects-web `swent_843f2898d12440749d034ed181ddf86e`; projects-api `swent_47fbbfc4e9ee471fa67797734de18e30`; pkg-projects `swent_e92fafa5f2d1409a97ea5e017e064cc5`; pkg-projects-mcp `swent_926d14e8f3be4eed95a08b264cc75a85`; pkg-agent-runtime `swent_b1a57bf40f924dd098b392078c6dc567`

Relations added (131 in total): 
- `uses` for every "A depends on B" row of the evidence "Package graph" where both ends are entities (cross-Project ends carry `toProject`). Packages, services and apps were all covered. Examples: invoice-app 16, console-app 17, core-api 9, billing-api 8, pkg-ui 7, pkg-projects-hosted 7, pkg-platform 6.
- `consumes` on each SDK to its service API: pkg-core to core-api, pkg-billing to billing-api, pkg-documents, pkg-work, pkg-time, pkg-crm, pkg-communications, pkg-storage, pkg-widgets and pkg-personalization to their APIs, and pkg-projects to projects-api. Nothing was added on the API side.
- Edges to targets with no entity were skipped (for example `@876/projects-ai*`; `@876/server` and `@876/telemetry` have no outgoing edges).

## 3. Checks

- `repositories_list` before create -> empty -> observed.
- `projects_list` (incl. archived) before create -> only CLOUD, CONS, INV, PROJ, TRI existing -> observed.
- `software_entities_list` per Project in CORE/BILL.. after creation -> `core-api` listed; path filter `packages/account` returns pkg-account after a relation-only update -> observed (bindings preserved).
- A full read of bindings per entity: `software_entity_get` returns only the id -> could-not-run-here.

## 4. Deviations

- Repository links: `software_entity_upsert` rejects a `repositoryId` ("repository is not linked to this project") and no available tool links a repository to a Project. All bindings were therefore written without `repositoryId`, with `label` "repository 876" or "repository 876-projects". The repository ids above are registered but not attached to bindings.
- `projects-web`: path `.` and deployment-unit `.` were rejected (`software-binding-invalid`). Used path `src` (entry-point), package `@876/projects-app`, deployment-unit `netlify.toml`, labelled "repository root".
- `core-api` was created by a failed first call (entity without bindings), then completed by update; final state matches the brief. Revision counter is higher as a result.
- Package binding role is `implementation`, deployment-unit role `config`; the brief did not name roles for them.
- Extra `packages/projects-*` for CLOUD: customers, delivery-library, finance, portal, time (and hosted, listed in the table). `packages/projects-ai` and `packages/projects-ai-contracts` hold only `src`/`node_modules`/README, no `package.json`, so no entity was made. I read the monorepo directory listing (read-only) to find the package names.
- Summaries for packages follow "<What it is>. Released as <package>."; where the brief gave no description I wrote a short one (for example "Calendar widget package.").

## 5. TODO(guidance)

None (no agent-facing text was needed).

## 6. Findings

- CONS contains about 25+ stray entities that belong elsewhere, with `unit-<hash>` keys and names such as `@876/core`, `@876/api (Core API)`, `@876/billing-api (Billing API)`, `@876/invoice-app`, `@876/platform`, `@876/telemetry`, `@876/ui`, `@876/enterprise`, `@876/work-api`, `@876/projects-hosted` (list had more pages). They overlap with the entities created here; consider archiving them or moving them to the right Projects.
- PROJ also holds many `unit-*` entities (for example `@876/projects SDK overview`, `@876/agent-runtime CLI overview`) that overlap with `pkg-projects` and `pkg-agent-runtime`.
- The Projects Cloud description says Community work is tracked in PROJ; the brief's PROJ rows are consistent with that.

# S3: extract a product into its own repository (procedure)

**Owner:** orchestrator with the user (creates a repository; outward-facing). D16 Stage 3. Example: Invoice.

1. Preconditions: S2 done for the product for two releases; the product's packages it owns (`@876/invoice`) released;
   L08 and L09 merged.
2. `git clone --no-local /root/projects/876 /tmp/876-invoice && cd /tmp/876-invoice && git filter-repo --path apps/invoice
   --path packages/invoice --path <root config files from S0 list> --commit-callback` (keep `filter-repo`'s
   `commit-map`).
3. Add a root `package.json`/`pnpm-workspace.yaml`, the vendored or registry versions from S2, `.changeset/`, and run
   `eight76 guidance sync` (shared rules arrive with the lock file).
4. Create `876-workspace/876-invoice` (user approval), push, register it in 876 (`repositories_create`).
5. `eight76 release transfer-repo invoice-app pkg-invoice --to-repo <new> --path . --commit-map <file>` (L09).
6. Remove `apps/invoice` and `packages/invoice` from the monorepo in one PR; consumers of `@876/invoice` (Console) switch
   to its released version.
7. Deploy wiring: `ReleaseUnit.deployConfig` and the Vercel project's repository connection move to the new repository.
8. Renovate config (L08) in the new repository.

# L05: deployment webhooks

**Trigger:** Vercel resumes and deploys happen outside `eight76 deploy`. D19 (I18). Text: `guidance/later.md` § L05.

## Do

1. Inbound routes under the webhooks or integration module, one per provider, each verifying the provider signature
   with a per-organization secret stored like other integration secrets: Vercel (`x-vercel-signature`, HMAC-SHA1 of the
   body), Netlify (`x-webhook-signature`, JWS HS256), GitHub (`x-hub-signature-256`). **Confirm each scheme against the
   provider's current docs before coding.**
2. Map events to Deployments: Vercel deployment events by `meta.githubCommitRef` (`release/<app>`) and commit sha;
   Netlify deploy succeeded/failed by site id (from `ReleaseUnit.deployConfig`) and commit; GitHub `deployment_status`
   and `release` (published) by tag. Upsert by `(tenantId, provider, providerDeployId)` (add the unique index).
3. A deployment whose commit matches no release is recorded against no release as `unmatched` in the activity log
   only, never as a Deployment.

## Tests

Signature valid/invalid per provider, idempotent upsert, unmatched commit.

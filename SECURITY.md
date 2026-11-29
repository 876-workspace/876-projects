# Security Policy

## Reporting a vulnerability

Report vulnerabilities privately through this repository's GitHub Security
Advisories page: **Security → Report a vulnerability**. That opens a private
advisory visible only to you and the maintainers.

Do not open a public issue, discussion or pull request that describes a
vulnerability.

Please include:

- What the vulnerability is and what an attacker gains.
- Step-by-step reproduction instructions or a proof of concept.
- The affected surface: web app, API, SDK, MCP server or CLI.
- The commit, tag or version where you observed it.
- Any configuration that matters, such as a provider selector or an
  authentication mode.

We aim to acknowledge a report within three working days, agree a fix timeline
with you, and credit you in the advisory unless you prefer otherwise. Please
give us a reasonable window to ship a fix before publishing details.

## Supported versions

| Version        | Supported |
| -------------- | --------- |
| `main`         | ✅        |
| latest release | ✅        |
| older releases | ❌        |

Fixes land on `main` and in the next release. Run the latest release, or a
commit from `main`, to receive them.

## Scope

In scope:

- Authentication and session handling in the web app and API.
- Authorization on every API route, SDK resource and MCP tool, including
  organization, project and portal scoping.
- Upload handling, storage keys and signed URL generation.
- Template rendering, Markdoc rendering and generated documentation surfaces.
- The MCP server and CLI: credential storage, command execution boundaries and
  anything that runs on a user's machine.
- Secret handling in logs, error envelopes, agent captures and transcripts.

Out of scope:

- Vulnerabilities in dependencies that are already publicly known and fixed
  upstream; report those upstream and open a normal issue here for the upgrade.
- Findings that require a compromised host, an already-authenticated
  administrator, or physical access.
- Missing hardening headers on a deployment you configured yourself, unless
  the defaults in this repository are unsafe.
- Rate limiting or denial of service against your own installation.

## Self-hosting safely

- Generate `LOCAL_AUTH_SECRET` and `LOCAL_SERVICE_KEY` with at least 32 random
  bytes each, and keep them out of source control.
- Serve the web app and API over TLS, and keep the API off the public internet
  unless it is behind the same trusted proxy configuration as the web app.
- Treat `LOCAL_SERVICE_KEY` and any provider credentials as full operator
  access. Rotate them if they leak; rotating `LOCAL_AUTH_SECRET` invalidates
  sessions and signed URLs.
- Keep S3 credentials and any external provider keys server-side only. Nothing
  secret belongs in `NEXT_PUBLIC_*` variables.
- Apply pending migrations with `pnpm db:migrate:deploy` before starting a new
  release, and keep database backups outside the web root.

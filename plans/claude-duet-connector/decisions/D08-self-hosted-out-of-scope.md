# Self-hosted installs out of scope; the 876 token check sits behind the hosted provider seam

Issue: PROJ-776

## Context

Self-hosted (Community) Projects has local sign-in and can sign in through any OpenID provider, but is
not an OAuth server. The hosted build plugs 876 identity, billing and storage in through
`PROJECTS_PROVIDERS_ENTRY` in `packages/projects-hosted`.

## Decision

The first release supports hosted installs only. The HTTP entry and a small "who is calling" interface
live in 876-projects; the 876-specific token check is a hosted provider in `packages/projects-hosted`,
so the open-source repo doesn't depend on 876.

## Alternatives considered

Self-hosted support now: needs a minimal OAuth server (PKCE plus CIMD) on top of local sessions.

## Consequences

A later self-hosted connector plugs a different provider into the same interface.

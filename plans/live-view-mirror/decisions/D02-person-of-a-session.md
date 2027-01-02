# Person of a session

Status: agreed

## Context

Two rules name the person behind a session. `ownerOf` uses the claim, the parent and the private machine, and says that the creator of a Run must not count, because another member can start a session on that Run. `resolveAgentLauncher` uses exactly that creator for the rights. A Run without a creator takes all rights from a session, and a Run of another person lends theirs.

## Decision

Each session stores its own person, set at its start and never changed by a move to another Run. Rights and ownership both read it.

It comes from the first of these that names one: a verified person, the session that launched it, the person who enrolled the private machine it runs on, the member whom the saved login of the tools names. The last one is only stated and not proven. It gives no new right, because the server already grants the rights of that person to each call with the same credential and header (PROJ-1692). It never replaces a person that is stored, and never applies to a worker. A session without a person can be reported by its machine, and has no rights in any Project.

## Consequences

Changed on 2027-01-02: the stated member was first left out. Our machines have no recorded owner, so each new chat would have had no rights after the release.

Rows from before get their person once, from the claim, the parent, the private machine, and last the creator of their Run.

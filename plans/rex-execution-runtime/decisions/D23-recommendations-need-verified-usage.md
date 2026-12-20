# D23: Recommendations need independently verified usage

State: agreed (owner, 2026-12-20)

Candidate recommendations (PROJ-1030) are enabled only after Goal "Accurate usage readings for every account" passes its accuracy verification (PROJ-1048), measured against independent provider observations, not the collector's own parser. Accounts whose usage cannot be verified independently are labelled unverified in candidates.

Usage collection, usage verification, refresh and recommendation failures never prevent an otherwise authorized delegation (D17, D18). Usage accuracy gates recommendations, not launching workers through Rex.

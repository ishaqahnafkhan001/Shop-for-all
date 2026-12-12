# Identity and authorization boundaries

Account owns the password, verified contacts, platform designation and global state. A tenant actor requires one active User with matching account and email, its own active ShopMembership pointing back to exactly that User, identical role and shop, and an eligible Shop. Guests have no login authority. VendorStaff additionally requires a current StaffPermission bound by all four identifiers. Retained User permission fields cannot confer access. Tenant actors have platformRole None.

Platform login requires one active platform User, the same Account role, no shop or membership, and no contradictory support profile. Profiles, if present, must match and be active. No platform token grants a tenant workspace. A vendor subject to billing or verification suspension can authenticate for supported recovery, with operational eligibility evaluated separately. Customers cannot use recovery to obtain seller powers.

## Entry and transitions

- Password verification precedes workspace selection. Admin selection returns eligible workspace names and subdomains only. A second login repeats verification and linkage checks. A tenant supplied during selection constrains the lookup.
- No fallback by email, no guest conversion, and no legacy account synthesis. The former migration command stops before importing the database client. Review unlinked rows under a separate case with proof of account ownership, tenant authorization, history and a second reviewer. Do not auto-transfer history or grants.
- Customer suspension is local to that shop. Staff status and support role/state changes require explicit targets and guard conflicting revisions. Account, membership and User revocation are distinct. Raw database changes outside the application must be prohibited operationally.
- Migration 006 adds the verified canonical phone constraint and staff invitation indexes. Prior checksums remain pinned. Run the guarded migration CLI in inspection mode on a separately approved replica first. Its identity review returns counts, checks reciprocal joins and fails closed on unresolved links. Noncanonical or duplicate verified contacts block rollout. No live scan, repair or ownership reassignment occurred. Back up before any separately approved migration. Keep the new index protections on application rollback and force reauthentication.

## Checkpoint evidence

Node 22 backend and admin regression runs passed 866 and 67 tests before the retirement regression was added. Of 42 focused Mongo cases, one support fixture initially omitted a current profile. A six-case rerun after switching to real support login passed, including stale grants, logout across devices, historical conflicts and multi-shop selection. Earlier focused plan, order privacy, reconciliation and finance suites passed 21 cases. The consolidated run in 11 supersedes overlapping counts. Identity adjudication and independent sign-off remain open.

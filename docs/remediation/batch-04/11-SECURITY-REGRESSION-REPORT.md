# Local security regression report

Tested implementation **16adb08** on codex/production-remediation. The [machine-readable record](verification-results.json) lists exact test titles, initial failures, partition membership, build log digests, source hashes, schema checksums and changed paths. Entry comparisons use the published Batch 3 report plus fresh backend and admin reruns at 5ad589c. The tests used Node 22, Chrome, Playwright, ephemeral MongoDB 7.0.14 replicas, local origins and provider doubles.

|Check|Entry|Batch 4 local result|
|---|---:|---:|
|Backend|866|879/879|
|Admin|67|67/67|
|MongoDB integration|228|276/276|
|Original P0 subset|13|13/13|
|Browser journeys|13|17/17|
|Three-member replica scenarios|2|2/2|
|Empty replica model initialization|76|78/78|
|Secondary indexes|432|437|
|Checkout workload|1|1/1|
|Frontend lint|2|2/2|
|Optimized builds|3|3/3|
|Restricted role rehearsal|No server-level proof|4 authenticated roles, 22 permission denials, 2 runtime checks|

The P0 cases are included in the Mongo total. The two previous backend titles that changed are documented in the JSON. One now tests reset proof scope through key retirement, with actual concurrent consumption in the replica tests. The other checks invitation secrecy after retiring raw queued links. The previous integration and browser titles are present. No skipped or pending cases count as passes. Storefront builds verified both bundled local font fixtures. The active test checkout matched all 248 changed non-report file digests. The deployment build inputs matched storefront and shared package changes.

## What ran

- Authorization, identity and worker cases used current linked actors and separate shops. Negative tests include missing links, old grants, overlapping roles, foreign nested references, cash evidence mismatches, revoked makers, unauthorized proof requests, cross-shop media, forged imports and stale queued recipients. Selected denials compare every collection. Other tests assert the affected records, presentation contracts and provider calls. This evidence does not cover all possible mutations of all routes.
- The previous checkout, refund, finance, shipment, cancellation, migration recovery and replica election cases ran alongside new coverage. The checkout exercise used 100 single-line, 30 maximum-width, 30 sale and coupon and 40 shared-stock purchases. Shared-stock contention caused 19 HTTP retries in the local sample. No production latency inference is warranted.
- Chrome covered multi-shop selection, explicit state transitions, staff acceptance and subsequent revocation, cross-origin CSRF rotation, authenticated evidence downloads and all prior journeys. HTTP tests used loopback. Browser results do not qualify a deployed TLS or CDN boundary.
- [Server-enforced role tests](11A-RESTRICTED-ROLES.md) used a disposable authenticated replica. [Offline review](11B-SCANNING-READINESS.md) found five synthetic matches and retained the scanner’s nonzero status. The final implementation snapshot covered 1,153 eligible tracked text files, 656 exclusions and no unreadable files. No advisory database was available offline. Daybreak was disconnected. No cloud scan occurred.

## Failures and retests

The expanded checks exposed stale fixture credentials, missing current profile claims, verification writes on denied requests, and a courier fixture that lacked the shop, provider field and environment binding. The corrections preserve stale-session denial and independently test fresh permitted access. Static tests now locate the extracted policies. Six courier containment failures were followed by 52 passing finance, shipment and cancellation cases.

A Windows Mongo connection reported EADDRINUSE during the staff file on two large partitions. The isolated staff file passed 12/12. The affected file set was divided across fresh replicas, and the final four disjoint file lists cover every integration file exactly once. A scratch output collision during repartitioning was discarded and rerun under a separate name.

The first combined browser pass was 14/17. The Next fixture advertised an internal hostname on rewrites and the interrupted checkout test lost the original Host. A controlled checkbox also awaited the server response before rendering its new state. The fixture now preserves the local public host and the staff test waits for the authorized write and checks both the rendered state and 401 on the previous session. Three affected storefront journeys and the invitation journey passed independently. Final browser partitions passed 9 and 8 cases.

## Reproduction

Use a fresh, environment-file-free checkout with the four locked dependency trees. Run scripts/verification/check.cjs under Node 22 for backend, admin, lint-admin, lint-storefront, build-admin and build-storefront. Build build-deployment in a separate clean storefront tree. In the backend use the guarded runIsolatedMongo.cjs with the recorded integration filenames, --indexes, --workload and --browser in separate runs. The browser runner requires local Playwright and Chrome paths and isolated production builds. Use runCheckoutElection.cjs and runRestrictedMongo.cjs with the approved local binary. Never pass application database credentials or run destructive fixtures against an existing database. Hosted CI and independent review remain unobserved.

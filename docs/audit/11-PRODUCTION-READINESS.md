# Production readiness and operations

**Critically Unsafe for Production.** Do not enable live payments, paid onboarding, real courier dispatch or identity-document collection until the applicable gates are satisfied. A source scan cannot certify the deployed environment.

## Deployment topology

| Component | Repository evidence | Operational decision |
|---|---|---|
| API | Root Railway descriptor selects `ecommerce-backend/backend/Dockerfile`. Two-stage Node 22 Alpine build uses root context, local theme package and runtime user node. Docker exposes 4000. `app.js:190-200` falls back to 5000. | Declare PORT and routing explicitly. Test the exact image, native Sharp library, linked theme package and an empty database in authorized isolation. |
| Backend alternative | Nested Railway descriptor adds a health path and retry policy. Backend Vercel rewrite points to app.js. Normal connect and plan sync happen under the main-module start path. | Confirm the authoritative deployment target. An imported serverless app needs its own verified connection initialization. No proof that this alternative is live. |
| Worker | Separate `npm run worker` entry, durable job store, schedules and shutdown flags. The default image command starts the API only. | Verify separate supervised processes and heartbeat evidence. EA-35 is suspected pending host inspection. Avoid scheduler starvation (PL-19, PL-31). |
| Dashboard | Vercel rewrite for SPA navigation, Vite build, VITE_API_URL. | Confirm deep links, allowed origin, credential partitioning and role-specific content against the real routing model. |
| Storefront | Next App Router, local shared packages, fixed platform host assumptions, proxy signing, SSR and image host policy. | Require environment-specific API and domain settings. Validate wildcard DNS, custom ownership renewal, HTTPS issuance, redirects and stale host removal. No DNS or TLS probe ran. |
| Persistence | Mongoose, Mongo transactions, optional Redis. Runtime also executes index work and plan synchronization. | Require tested replica-set behavior, schema migration gates, pool budget, encrypted backup and restore. Verify redis failure and eviction behavior across at least two instances. |

## Environment and supply chain

[Environment reference inventory](env.md) lists variable names and direct reference sites, with no values. Backend examples do not by themselves establish a complete deployment. Reconcile the root README examples with runtime requirements. Require validation of database targets, separate signing and encryption keys, proxy secrets, origin allowlists, worker configuration, cloud providers, email and SMS configuration, domain targets and AI limits. Record an owner, consumers, rotation interval and rollback for each secret. Keep server-only values outside browser build prefixes. Use synthetic configuration for preview builds. EA-30 and EA-33 are the principal rotation and environment risks.

`.dockerignore` excludes local environment files and dependency outputs. Review what is included in the backend runtime context, including maintenance scripts. Use least-privilege process identities. The [lock report](dependencies.md) is offline evidence only. Require a clean reproducible install from the existing lockfiles in approved CI, supported runtime parity, container and advisory scans, artifact checksums and retained previous versions. No package change is recommended without the resulting evidence.

## Monitoring and recovery gates

1. **Availability.** Separate liveness from routing readiness (EA-15). Monitor request volume, p50/p95/p99 latency, rejected writes, timeout rates, event loop lag, heap, Mongo pool waits, transaction conflicts, cache behavior and per-provider latency. Use bounded dimensions rather than raw customer identifiers. Verify alert delivery to an on-call owner.
2. **Correctness.** Alert on duplicate checkout intents, negative or divergent stock, a cancelled order with a live dispatch, delivery without required settlement evidence, unprocessed refunds, mismatched entitlement versions and duplicate domains. Reconcile order, shipment, payment, fact and movement counts for every release.
3. **Asynchronous recovery.** Track oldest due job, retry age, lease renewal, stalled outbox, backlog by work class, last successful lifecycle sweep, provider cost and AI pending reservations. Quarantine ambiguous external calls before retrying. Prove restart recovery during a long provider call and a busy queue.
4. **Evidence protection.** Redact path credentials (EA-08), review retention of historic logs and evidence, test attachment authorization, separate staff visibility and expiration, and document closure and reactivation rules (PL-24). No deletion should silently remove financial records needed for reconciliation.
5. **Restore.** Obtain business-approved recovery point and recovery time objectives. Capture consistent database, object manifest, configuration and key-version backups. Restore in a clean environment with delivery workers disabled. Verify hashes, domain uniqueness, membership links, order and stock balances, audit continuity and private asset retrieval. Record measured loss and elapsed recovery time.
6. **Rollback.** Use compatible schema changes first, a small isolated release cohort, and explicit stop conditions for cross-shop effects, duplicate charging, stock divergence or missing settlement. Freeze affected writers and provider replay, restore compatible application and worker versions, reconcile in-flight work, then resume under observation. Database restoration must be independently authorized.

## Launch evidence

| Accountable function | Evidence required before release |
|---|---|
| Security and platform | CO-01 and PL-10 fixed with negative role tests, approved identity recovery, redacted logs, separate credentials, media expiry and a signed tenant test matrix. |
| Commerce and finance | CO-05 contained, supported payment methods proven, tested quote precision, cancellation and refund lifecycle, historical reconciliation and approved definition of gross profit. |
| Data and infrastructure | EA-13–15 resolved, index postconditions verified, worker deployment demonstrated, capacity targets met and dated restoration and rollback drills. |
| QA and frontend | Green admin and backend suites, isolated integration, Next production build, two-tenant browser and theme parity, accessibility, provider failure and concurrency tests on the release commit. |
| Product and support | All 108 launch items fixed, disproven or explicitly removed from release scope with enforcement tests. Owners and follow-up dates for 45 deferred items. |

No provider, staging or production system was queried for its status. Missing operational evidence is an open gate, not an assertion that the organization has no backups or monitoring.

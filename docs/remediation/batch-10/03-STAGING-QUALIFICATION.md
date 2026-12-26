# Local staging qualification · 14 December 2026

**Staging BLOCKED. Production BLOCKED.** EA-31 remains IN_PROGRESS. EA-33 remains BLOCKED. No workflow was dispatched, no image was published and no hosted environment was contacted. This exercise checks a reserved synthetic configuration under local production-mode settings. A successful run confers no deployment authority.

## What the exercise checks

The [Batch 9 preflight](../batch-09/04-STAGING-QUALIFICATION.md) compared service declarations, public settings and compiled client literals. Batch 10 adds a runtime check to establish whether the compiled storefront actually redirects to the configured login and forwards the expected traffic. It also checks that the worker's declared readiness path changes state and that linked admin assets are present.

| Layer | Local checks | Remaining evidence |
| --- | --- | --- |
| API and worker descriptors | The [preflight](../../../scripts/verification/staging-preflight.cjs) checks the final image stage for the backend, installed dependency and shared theme copy instructions, final working directory, non-root user and API command. It rejects unexercised npm build or startup hooks and undeclared pre-deploy steps. | Inspect the built image, effective runtime and actual host overrides. A text comparison cannot establish image contents or the applied working directory. |
| Public configuration | The fixed public projection must agree across API, worker, administrator, Next build and runtime. Duplicate JSON keys, including alternate escaped spellings, fail before a later value can replace an earlier one. | Collect independent operator attestations for the configuration and service identities. Never supply a real environment dump. Follow the [environment checklist](../batch-08/09-ENVIRONMENT-CONVERGENCE.md). |
| Administrator | The drill checks the reserved public values, compiled module entry and nonempty local JavaScript and CSS files linked by the generated Vite index. It records the output identity. | Verify hosted asset delivery, fallback rewrites, deep links and real browser behavior. Local file checks cannot prove CDN correctness. |
| Storefront | A temporary Next production server loads the compiled output. The root login must return 307 to the synthetic admin login. The drill follows no redirects. Three requests cover a root subdomain check and two quote requests for a platform merchant and a custom hostname. | Verify real ingress, TLS, custom ownership, mapping and plan eligibility. No account was authenticated and no order was submitted. |
| API forwarding | The drill passes the actual Next proxy output to the API HTTP policy in memory. Each operation must preserve method, host, path, query and fixture payload. Requests use manual redirect handling and uncached fetches. Client responses must remain private and uncached even when the upstream fixture labels a response public. An unrelated origin and a root-only operation on a tenant host both return 403 without upstream work. | Verify ingress attribution, clock agreement, browser cookies, CSRF, route resolution, quotas, private caching and service boundaries on the intended topology. The HTTP policy runs here with synthetic ingress metadata and a fresh ephemeral forwarding key. There is no live API, customer, database or provider behind it. |
| Worker | The production probe runs on its own loopback port. An injected readiness function causes 503 → 200 → 503 on the declared path, all with no-store. Liveness remains 200. | Verify separate worker supervision, database readiness, lease loss, alerting and takeover. This drill changes an injected value and does not run the scheduler. |

## Repeat in a disposable checkout

Use Node 22.23.5, the locked backend, admin and storefront dependencies and a fresh local archive with no environment files or existing build outputs. Run from its root. Keep the existing offline network restrictions. Do not use the loopback-only build profile for this pair of reserved synthetic outputs.

```sh
node scripts/verification/staging-preflight.cjs --synthetic
node --require ./scripts/verification/local-only.cjs --test ecommerce-backend/backend/tests/staging-preflight.test.js
node scripts/verification/check.cjs build-admin --synthetic-staging
node scripts/verification/check.cjs build-deployment --synthetic-staging
node scripts/verification/staging-qualification.cjs --synthetic
```

The [runtime drill](../../../scripts/verification/staging-qualification.cjs) accepts only its fixed profile. It discards inherited application settings, refuses local environment files, applies the repository's local-only preload and limits Node TCP connections to its temporary loopback listeners. The replacement fetch handles only the expected synthetic calls in memory. Requests have ten-second deadlines and the CLI has a 45-second limit. A failed check must stop qualification. On success retain the two output hashes with the source revision, lock hashes and test record. Both artifacts have fixture URLs and must never ship.

## Local evidence

The initial repeat used a private archive of 6dcac56 with the changed verification files, locked dependencies and copies of the previous Batch 9 synthetic outputs. It preserved the originals. The initial [focused test file](../../../ecommerce-backend/backend/tests/staging-preflight.test.js) passed five of seven cases against the prior preflight. The prior checks accepted a wrong runtime working directory and silently accepted a duplicate key. After correction, all seven passed with zero failures, cancellations or skips. The additional descriptor mutations and projection checks ran in the same file.

The compiled smoke matched all three admin and both storefront settings. Seven linked admin assets existed. Login, the three signed requests, both refusals, worker readiness and liveness matched the expected results. The normalized focused test log SHA-256 was `f30331b5a820a771aa355333599a1e3e626de2574076df97c81eade50e50c359`. The normalized initial drill output SHA-256 was `2ad26ae41de4b320d22d425f3e34297ec0f98f631dbd18369431fa8c9049d6c5`. This earlier artifact exercise and the focused tests do not increase the batch regression count.

## Fresh Batch 10 builds

The separate clean verification tree used the locked offline dependencies, an updated administrator build and a new deployment-mode Next build. Both font files matched the bundled fixtures. Preflight and the compiled drill passed. The administrator matched three literals and all seven referenced assets. Next matched both literals. Login returned 307, all three forwarded calls reached the fixture and both refused calls stopped before forwarding. Worker readiness returned 503, 200 and 503 in sequence. The drill output digest is `8dcb5b1a15d9b140166ebec7c5dab1fa8e061bb414dfa55992f1f503faf639fb`. The [release manifest](release-manifest.json) records the builds. Neither output is deployable.

## Decisions still outstanding

1. **EA-31** requires an authorized private hosted run on the reviewed revision. Confirm required status checks, runner isolation, action provenance, resource budgets, protected branches and deliberate failed or skipped prerequisites. The [workflow](../../../.github/workflows/ci.yml) does not run this compiled smoke automatically. The existing backend test glob includes the focused cases.
2. **EA-33** requires operators to witness effective settings, DNS, certificates, actual proxy behavior, private evidence handling and artifact provenance. Obtain separate staging authorization and qualify rollback, restore, service ownership, quota replicas and workload limits before allowing traffic. Preserve all provider, payment, paid AI and historical-data holds.

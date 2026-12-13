# Local staging qualification · Batch 11

**Staging BLOCKED. Production BLOCKED.** EA-31 and EA-33 still require independent operator evidence. The [drill](../../../scripts/verification/staging-qualification.cjs) accepts only the synthetic profile. Its outputs contain fixture settings and cannot ship.

## What changed

The [previous drill](../batch-10/03-STAGING-QUALIFICATION.md) checked the JavaScript and CSS files linked directly from the administrator entry page. A missing route chunk could still leave the login page available while orders or reconciliations failed to load.

The [admin checks](../../../scripts/verification/staging-admin.cjs) use the built Vite output and an isolated Express static server. The local server models the exact administrator rewrite declaration. It listens on a temporary loopback port. Three paths must return the built entry page byte for byte under the configured administrator host.

- The login path comes from the compiled storefront redirect setting.
- `/dashboard/orders` exercises the merchant deep link.
- `/super-admin/reconciliations` exercises the platform deep link.

Starting with the linked assets, the drill uses the locked Vite parser to trace imports, re-exports, literal lazy imports and generated preload references. It follows local font references from the stylesheets. Each discovered asset must be nonempty and available over HTTP with the expected bytes and media type. A missing script cannot pass by returning the HTML entry page. The drill reads the bundles without evaluating the administrator application. Expressions that compute an import path at runtime are outside this check.

The compiled Next server still exercises root, merchant and custom hostname forwarding into the API HTTP policy. The API fixture now also replies to successive merchant quote requests with 429, 503 and 200. The client must see the exact statuses, request identifiers, private no-store responses and retry guidance on each temporary failure. Recovery must clear that guidance. The fixture counts every forwarded request. Two separate refused requests must stop before forwarding.

This sequence tests response handling. The fixture produces the temporary failures itself. It cannot establish shared limiter behavior or API recovery. No login, order, hosted asset delivery, actual edge rewrite, DNS, certificate or provider operation occurs. Worker readiness still uses an injected callback on the real local probe. Process replacement and queue recovery need separate evidence.

## Reproduction

Use Node 22.23.5 in a disposable, offline checkout with the locked dependencies and no environment files or previous build outputs. Run these commands at its root.

```sh
node scripts/verification/staging-preflight.cjs --synthetic
node --require ./scripts/verification/local-only.cjs --test ecommerce-backend/backend/tests/staging-preflight.test.js
node scripts/verification/check.cjs build-admin --synthetic-staging
node scripts/verification/check.cjs build-deployment --synthetic-staging
node scripts/verification/staging-qualification.cjs --synthetic
```

The [focused fixtures](../../../ecommerce-backend/backend/tests/staging-preflight.test.js) cover missing route chunks, absent font bytes, cyclic references and drift in the rewrite rule. They supply the import list directly so backend tests can run without the administrator parser. The compiled exercise uses the actual parser. The [run ledger](verification-results.json) and [output identities](release-manifest.json) record batch evidence. A partial run or failed command gives no qualification.

## Preliminary check with prior artifacts

A private archive of 72eca39 used the new scripts with separate copies of the [Batch 10 fixture outputs](../batch-10/release-manifest.json) and the existing locked dependency directories. The two output hashes matched the previous record. This check passed on Node 22.23.5. It supplies no new build identity and is excluded from regression counts.

| Local observation | Result |
| --- | --- |
| Administrator delivery | 3 deep links, 141 JavaScript modules, 2 stylesheets, 4 fonts and 64 distinct lazy targets. The entry page linked only 7 scripts and stylesheets directly. |
| Storefront | Login returned 307. Six signed forwards returned 200, 200, 200, 429, 503 and 200. Two requests stopped before forwarding. |
| Worker probe | Readiness returned 503, 200 and 503 in sequence. Liveness returned 200. |
| Decision | Staging and production remained BLOCKED. Both fixture outputs remained ineligible for deployment. |

## Fresh Batch 11 results

A second archive started with empty output directories and offline locked dependencies. Both the Vite administrator build and the Next deployment-profile build succeeded with synthetic settings. The preflight and compiled exercise passed. After synchronizing all 22 implementation paths at `ca44412`, both checks passed again with identical output. The [output identities](release-manifest.json) cover 151 administrator files and 597 storefront files after build exclusions.

The observations in the table above were reproduced in both fresh runs. The drill found 64 distinct lazy targets among 141 modules, verified the three deep links and observed recovery through the 429, 503 and 200 sequence. Staging and production both returned BLOCKED. The builds are disposable and ineligible for promotion. Both administrator profiles contained the revised COD review notice. The later checkout correction in `48f9716` changed only the billing service and its integration tests. See the [operator checklist](05-OPERATOR-EVIDENCE.md) for the remaining work on the intended infrastructure.

## Evidence still needed

- Release engineering must witness protected private CI on the same source revision, resource use, required checks, failure propagation and signed artifact provenance. The [CI workflow](../../../.github/workflows/ci.yml) does not run this synthetic drill.
- The staging owner must verify the applied configuration, actual edge and browser navigation, protected routes, origin behavior, DNS, TLS, cache controls, private evidence handling and rollback with independently authorized artifacts. The local fallback is a simulation.
- Operations must witness quota and database failover, worker restart, queue drain, replica capacity and safe recovery under approved budgets. No local pass can override a checkout stop or authorize production.

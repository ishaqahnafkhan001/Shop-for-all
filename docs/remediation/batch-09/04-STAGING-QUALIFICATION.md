# Staging qualification

**Staging entry BLOCKED. Production BLOCKED.** EA-31 remains IN_PROGRESS. EA-33 remains BLOCKED. These checks use local descriptors and synthetic settings. There was no push, dispatch, deployment, customer data access, DNS lookup or provider call.

## Local preflight

Run from the repository root with the verification Node 22.23.5 runtime.

```sh
node scripts/verification/staging-preflight.cjs --synthetic
node scripts/verification/staging-preflight.cjs --example
```

The [preflight](../../../scripts/verification/staging-preflight.cjs) reads the repository's public build and service descriptors. The example prints the required JSON shape with reserved fixture hosts. To compare a separately approved set of public settings, pass only the reviewed JSON projection on standard input with `--stdin`. Never pipe an environment dump, address containing credentials, token, provider configuration or key. No CLI argument selects a file. Only section names and the pass or fail decision appear in a check result. Missing, inconsistent, unknown or oversized inputs stop the check. The input limit is 8 KiB. The operator must supply a single unambiguous value per key and confirm the projection against actual settings. The tool cannot attest its source, detect credentials omitted from the projection or authorize the destination.

This proposed topology uses one domain, one API host, one administrator origin, one custom-domain target and one trusted ingress address. Other topologies need their own qualification. Use a separate target namespace and approval record. The target section declares the independently reviewed root domain, custom DNS target and proxy IP. Populate the five service sections independently to detect drift. Do not copy target-derived example values into the evidence as a substitute for collecting them.

| Check | Required relationship |
| --- | --- |
| Services | Root, API and worker point to the same Dockerfile. The checked default command starts the API as a non-root user. Worker overrides the command. Health probes are /api/health and /ready respectively, with bounded restart policies. The check compares declarations. It cannot prove an image digest or applied service override. |
| API and worker | Both use production mode, PLATFORM_ROOT_DOMAIN and STOREFRONT_DOMAIN, an explicit HTTPS ADMIN_APP_URL and an identical PUBLIC_API_URL ending in /api. Product campaigns now use the configured platform root and eligible verified custom domains. Remove conflicting legacy aliases. No extra CORS origin is included in this profile. |
| Administrator | Vite builds to dist with SPA fallback. VITE_API_URL points to the API. VITE_API_DOMAIN is the bare storefront root. The custom-domain target matches the API. |
| Storefront | The [URL helpers](../../../ecommerce-storefront/src/lib/deployment.mjs) validate the suffix and server API. Build and runtime must agree on API_URL, platform and signup roots, admin origin and direct /login destination. Rebuild on any public value change. |

## Reproduced evidence

The [backend test file](../../../ecommerce-backend/backend/tests/staging-preflight.test.js) is picked up by the existing backend test glob. A private archive of 96156c3 with the script and tests overlaid and offline backend dependencies ran the following command from ecommerce-backend/backend.

```sh
node --require ../../scripts/verification/local-only.cjs --test tests/staging-preflight.test.js
```

At the initial preflight checkpoint all four tests passed with zero skipped, cancelled or failed. LF-normalized SHA-256 of the focused TAP output was `86a126b0a8671463942f2f0e589a4fa602544a28166a85fed36134e25527206e`. The synthetic CLI check returned passed=true and retained both BLOCKED decisions. The focused tests overlap the backend suite.

The tests perturb the descriptors, delete each projected field, mismatch build, worker and admin links and check redaction of invalid input. In memory, storefront signing and API middleware agreed on the host, method and exact query. Changed hosts, an altered URI, unapproved browser origin, an untrusted proxy and an invalid health host were refused. Synthetic worker links resolved to the expected store, dashboard and unsubscribe route. This exercise did not start a service, deliver a message, inspect a built client, authorize a tenant, test live TLS or qualify custom-domain ownership.

## Compiled settings and tenant routing at d1da70e

A second review found that account checks, password resets and analytics still interpreted browser hostnames using the old platform domain. On the synthetic merchant host that would send the full hostname as the tenant, which did not match the API's signed-host interpretation. The three clients now share the [tenant helper](../../../ecommerce-storefront/src/lib/storefrontTenant.mjs). It uses the configured platform root, distinguishes reserved names and retains complete custom hostnames. Host ownership, plan and API checks remain server-side.

The final focused run passed 12/12 across the staging, tenant hint and custom domain suites. It tested the browser hint, signed GET query, API policy and actual tenant resolver up to a stubbed shop lookup. The correct merchant label reaches the intended lookup and the absent shop returns 404. Mismatched hints return 403 without lookup. The suite also tests the product campaign URL. SHA-256 of the normalized focused log was `be53bee4b32045e88c41c06e99687f9fdf5dfe48f2580bc456d29076bc4a7318`.

In two isolated fresh build directories the following independent tasks compiled the reserved profile.

```sh
node scripts/verification/check.cjs build-admin --synthetic-staging
node scripts/verification/check.cjs build-deployment --synthetic-staging
```

The build switch accepts only the built-in synthetic profile. A verifier reads emitted public JavaScript. It required the exact API URL, platform domain and DNS target in Vite output. It required the platform domain and direct administrator login URL in Next.js and checked for absence of the literal server API URL there. The original verifier rejected Vite template literals. A test now covers that syntax, and a fresh rebuild passed. The final Vite and Next checks matched three and two required settings respectively. Both retained BLOCKED decisions. The standard admin and Webpack storefront builds used separate default loopback settings for regression. These checks establish the presence or absence of particular literal strings. They cannot prove every runtime branch or attest real configuration, ingress, service identity or a managed deployment.

## Evidence still required

1. **Private CI.** Inspect the [workflow](../../../.github/workflows/ci.yml) in the authorized private repository. The branch codex/production-remediation is outside the current push filter. Confirm the reviewed event and merge SHA, branch protection and no silent bypass. Require Backend tests, Admin build, Storefront build, Dependencies and tracked credentials and Required release checks. Witness a successful hosted run and deliberately failed or skipped prerequisites preventing acceptance. Check actual time, memory, disk and isolation under the [budget](../batch-08/08-HOSTED-CI-READINESS.md). Confirm action provenance, trusted toolchain and Mongo binary, current advisory review and protected evidence retention.
2. **Artifact and configuration.** Have independent operators compare public builds, effective host settings, DNS, certificate, proxy attribution, CSRF and cookie boundaries, private cache policy and tenant routing. Prove signed provenance for a new non-fixture artifact and compatible rollback image. Retain the configuration digest, operator identity, UTC timestamp and exceptions privately. The [environment checklist](../batch-08/09-ENVIRONMENT-CONVERGENCE.md) covers separate principals and key custody.
3. **Controlled entry.** Require a dedicated transactional database and quota service, separate recovery target, compatible 010 writers only, private supervision and monitoring, explicit workload limits, stop criteria and written scope. Preserve provider egress denial, no real financial approvals, no paid AI and synthetic tenants only. Obtain separate authorization before using a staging environment. During qualification witness [cutover](../batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md), [restore](../batch-08/11-BACKUP-AND-DISASTER-RECOVERY.md), [worker recovery](../batch-08/12-WORKER-SUPERVISION-AND-MONITORING.md), multi-replica quota behavior, browser/device checks and sustained workload acceptance. Unresolved exceptions keep release blocked.

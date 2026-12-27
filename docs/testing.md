# Verification

Use a clean checkout, Node 22 and one `npm ci` in each of `ecommerce-backend/backend`, `ecommerce-admin` and `ecommerce-storefront`. Keep the two local shared packages linked to this checkout. Do not copy local environment files. Run each gate separately so failures remain visible.

```bash
node scripts/verification/check.cjs backend
node scripts/verification/check.cjs admin
node scripts/verification/check.cjs lint-admin
node scripts/verification/check.cjs lint-storefront
node scripts/verification/check.cjs build-admin
node scripts/verification/check.cjs build-storefront
```

Build tasks require fresh output directories. Run `node scripts/verification/check.cjs build-deployment` in a separate clean checkout. This runs the same default `next build` command as the storefront deployment script. The Webpack output above is for browser verification. Both use local font fixtures and synthetic loopback API URLs. Discard these verification artifacts after testing.

## MongoDB integration and index checks

Set `SFA_TEST_MONGOD` in the calling shell to the absolute path of a trusted MongoDB 7 executable. CI uses 7.0.14. Unset `MONGO_URI_TEST`. A database connection string, Docker service, Atlas, external provider or .env file is never required. Older instructions to supply a URI or start a shared server are obsolete.

```bash
cd ecommerce-backend/backend
npm run test:integration:local
npm run test:integration:indexes
node scripts/runCheckoutElection.cjs
# Run a single suite by its basename
npm run test:integration:local -- tenant-isolation.integration.test.js
```

The runner starts a loopback-only disposable replica, verifies ownership before use and rechecks it before collection cleanup. It passes synthetic credentials to isolated processes, prevents external transports and removes its own temporary database directory at exit. Do not run fixture helpers against a separate server. On an ownership failure, stop and inspect the runner. Never bypass the checks.

The index gate must pass independently. It checks every model against the cumulative manifest. The election runner creates and verifies three new loopback members, forces a primary change after a majority commit and checks recovery. Never supply a URI to either runner.

## Browser journeys

Install `npm ci --ignore-scripts` in `scripts/verification/browser` and use the Webpack build from the first checkout. Set `SFA_TEST_PLAYWRIGHT_MODULE` to the absolute path to its installed `node_modules/playwright` directory and `SFA_TEST_CHROME` to the absolute path to a sandbox-capable Chromium or Chrome executable. Use a non-root account. From the backend run `node scripts/runIsolatedMongo.cjs --browser`. The runner also accepts individual journey basenames. Direct execution without the ownership checks fails closed.

Set `CI=true` to keep browser captures inside the disposable fixture. The Linux CI wrapper sets this automatically. The runner removes these files on exit so the release identity check can verify a clean checkout. For a manual gallery refresh in a disposable checkout, leave `CI` unset. The gallery suites then write images and JSON under `reports/classic`, `reports/premium` and `reports/journeys`, replacing existing captures.

The [CI workflow](../.github/workflows/ci.yml) provisions dependencies before using Linux network namespaces to isolate checks. The [browser report](remediation/batch-02/06-BROWSER-VERIFICATION.md) describes the local safeguards and the [release gates](remediation/08-RELEASE-GATES.md) describe remaining verification.

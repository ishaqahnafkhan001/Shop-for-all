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

Build tasks require fresh output directories. Use a fresh checkout for repeats. The verifier supplies local API URLs, a Node network guard and local font fixtures for a webpack production build. Discard the output. These are verification artifacts.

## MongoDB integration and index checks

Set `SFA_TEST_MONGOD` in the calling shell to the absolute path of a trusted MongoDB 7 executable. CI uses 7.0.14. Unset `MONGO_URI_TEST`. A database connection string, Docker service, Atlas, external provider or .env file is never required. Older instructions to supply a URI or start a shared server are obsolete.

```bash
cd ecommerce-backend/backend
npm run test:integration:local
npm run test:integration:indexes
# Run a single suite by its basename
npm run test:integration:local -- tenant-isolation.integration.test.js
```

The runner starts a loopback-only disposable replica, verifies ownership before use and rechecks it before collection cleanup. It passes synthetic credentials to isolated processes, prevents external transports and removes its own temporary database directory at exit. Do not run fixture helpers against a separate server. On an ownership failure, stop and inspect the runner. Never bypass the checks.

The index gate must pass independently. Some HTTP fixtures exercise application behavior even when existing index declarations conflict. Their warnings do not waive a failed index gate. The eight browser scripts remain blocked pending a browser-specific isolated runner and dependency setup. See [recorded results and limitations](remediation/05-REGRESSION-BASELINE.md) and the [Store Builder contract](store-builder-architecture.md).

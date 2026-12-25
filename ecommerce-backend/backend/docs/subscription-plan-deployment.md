# Subscription plan deployment

Subscription capability definitions are security-sensitive and live in
`config/subscriptionPlans.js`.

Production remains blocked. API and worker startup check credentials, migration receipts, indexes and checkout guard coverage. They never synchronize plans. Keep all older writers offline during any future coordinated schema and application cutover, including old operators' copies of the synchronization script. An old writer could change terms without invalidating current checkout guards.

On a disposable or separately authorized environment, first verify the cumulative `011-store-builder-assets` release, including the checkout fences introduced in 010, and a working backup. Inspect without writing using `npm run sync:plans -- --dry-run`. This lists planned operations. Separately review aliases, feature changes, legacy revisions, unresolved rollouts and active term decisions. Leave existing plan and checkout data untouched until authorized.

An authorized operator can run `npm run sync:plans` in a maintenance window. Synchronization preserves current commercial overrides, applies versioned defaults and coordinates updates with enrolled checkout guards inside each plan transaction. It advances the administrative edit version, keeping the rollout revision and cursor. If any plan fails, earlier plans may already have committed. Stop, inspect persisted versions and guard coverage, and reconcile before retry. Normal edits go through the audited plan endpoint. Never write a definition or reconstruct missing guards by hand.

See the [checkout qualification notes](../../../docs/remediation/batch-07/04-SHARED-PLAN-CHECKOUT.md) for guard activation, conflicts and rollback constraints.

The worker runs subscription lifecycle processing automatically. Optional tuning:

```text
BILLING_LIFECYCLE_INTERVAL_MS=900000
BILLING_LIFECYCLE_BATCH_SIZE=100
BILLING_LIFECYCLE_LOCK_TIMEOUT_MS=600000
```

The defaults are 15 minutes, 100 subscriptions per transition batch, and a
10-minute stale-lock timeout.

# Backup And Restore

## MongoDB

Recommended minimum:

- Daily automated backup.
- 7 daily restore points.
- 4 weekly restore points.
- Monthly restore drill before major launches.

Restore drill:

1. Follow the [managed recovery procedure](../remediation/batch-08/11-BACKUP-AND-DISASTER-RECOVERY.md). Restore into an authorized isolated replica with the correct database identity, stopped writers and blocked outbound effects. Never copy a receipt to a renamed database.
2. Verify the snapshot against its original schema, receipt and indexes. Before starting this release, use the [cutover procedure](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md) to verify `011-store-builder-assets` and its 449 secondary indexes on the restored target. Validate all 64 slots per enrolled plan, historical keys, unresolved jobs and acknowledged obligations against the snapshot. Stop on drift. Never synthesize missing slots or receipts.
3. Use only a rehearsed compatible API and worker. Reconcile later accepted orders, inventory, financial facts and provider actions before recovery. Test tenant login, products, orders, Store Builder and checkout on a disposable qualification target.
4. Record actual restore timing and recovery point. Keep secrets and personal data out of staging logs. A synthetic local restore does not qualify the managed service.

## Cloudinary

Review product media, branding, banners and historical document locations alongside private asset records.

- Keep account recovery and billing contacts up to date.
- Do not expose NID public URLs from app APIs.
- Confirm controlled private delivery, revocation, retention and recovery of the correct asset keys.
- Inventory legacy direct URLs and cache copies with the storage and privacy owners. Verify withdrawal explicitly before release.

## Environment Variables

- Store env values in the hosting provider secret manager.
- Keep a secure offline inventory of required variable names, not secret values.
- Rotate secrets after suspected exposure.

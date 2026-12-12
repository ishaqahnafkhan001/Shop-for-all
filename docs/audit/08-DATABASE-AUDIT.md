# MongoDB schema, concurrency and recovery

[All schema files and indexes](models.md) · [Operation-level matrix](persistence.md) · [Handler cross-reference](handler-traces.md) · [Findings](02-MASTER-ISSUE-REGISTER.md)

An offline inspection loaded **73 exported Mongoose models** with **422 declared index specifications**, including inline indexes. The 74th model file, `models/checkout.js`, has no exported model. A count of declarations is not a deployed index count. The 1,433 static persistence candidates include transactions, model construction, populate, document saves and helper call sites. They do not count database round trips. MongoDB connection state stayed 0 during introspection. Paths below are backend-relative.

## Integrity findings

**EA-13 requires action before routing domains.** `models/Shop.js:796-800` combines sparse and partial options and uses a nonempty-string exclusion. `models/VendorPlan.js:111-117` uses the same exclusion. The installed ODM retains those options. MongoDB disallows combining sparse with partial and does not list $ne as a supported partial filter expression in its [partial index documentation](https://www.mongodb.com/docs/manual/core/index-partial/). Determine what actually exists before making changes. The audit observed no production index or duplicate record.

**EA-14 requires a migration boundary.** `config/db.js:6-23` drops a legacy global email constraint before creating its per-shop replacement. Both application processes use that connector. There is no transaction linking boot, index availability and plan synchronization. The initial index-list operation also needs a fresh-database rehearsal. `app.js:192-200` awaits plan sync before serving. `scripts/sync-subscription-plans.js:15-51` preserves some existing settings and resets selected defaults on version change. Treat changes to this version as migrations.

| Model family | Evidence and invariant | Follow-up |
|---|---|---|
| Account, User, ShopMembership, StaffPermission | Account email is global. User email is unique within shop when the field exists. One membership per shop and account, unique legacy user link. Role and permissions have multiple representations. | Check orphan, role, account, phone and status drift, plus explicit null vs absent platform shop fields. EA-02–05, EA-20, EA-23–25 and CO-31. |
| Shop, VendorPlan, Subscription, Invoice, PaymentTransaction | Domain identity, billing term and latest review state drive behavior. Alternate plan writers and reconciliation cross records. | Enforce one current entitlement decision. Compare payment references and invoice terms inside transactional writes. PL-01–17. |
| Product, CatalogImport, CatalogOperation, InventoryMutation and InventoryLog | Embedded variant identities, nested and legacy stock fields, conditional decrements and optional idempotency. Tenant-scoped partial slug index and nonunique SKU. | Define blank SKU and duplicate policy. Check duplicate lines, archived references, edit undo and missing movements. CO-12, CO-24–28, CO-44 and EA-36. |
| Order, ReturnRequest and FinancialFact | Snapshot product terms, delivery dates and fact evidence. Partial unique checkout key covers shop, customer and nonempty key. Return eligibility and receipt have different concurrency controls. | Assert one completed intent, cap cumulative per-line returns and correct financial facts by compensating event. CO-04, CO-15–18, CO-45 and CO-49. |
| Builder drafts, revisions, assets and slug redirects | Ownership, version and retention are separate. Asset retirement via stored IDs also depends on present references. | Require compare-and-set for every draft deletion, preserve prior assets until no retained snapshot needs them and reconcile failed provider operations. EA-17, FE-09, FE-27–32. |
| Jobs, worker leases, event logs and outboxes | Lease and deduplication keys coordinate workers. TTL, retention and conditional completion implement different durability rules. | Check every queue producer for tenant-qualified keys, lease recovery and duplicate handling. PL-15, PL-18–22 and CO-35. |
| Support and messaging | Ticket parent anchors messages and assignment history. Recipient records, subscriptions, proofs and provider events have independent retention. | Test parent deletion, internal notes, membership changes, repeated events and foreign recipient references. EA-08, EA-11, EA-23, PL-30. |
| Analytics and AI | Tenant and time based reads, raw events, generation receipts and retained drafts. | Verify event provenance, reconcile reservations, enforce retention and prune deleted references. EA-18–19 and PL-25–29. |

## Transactions and query behavior

- Use a transaction-capable Mongo deployment. Checkout uses explicit sessions. Inventory adjustment uses withTransaction. The driver may retry a callback, so provider calls need durable intent and stable operation keys. CO-39 and CO-44 cover long transactions, conflicting writes and parallel reads on one session. Stock checks are guarded. A successful pure-function check cannot establish actual replica-set isolation.
- Mongoose validators and pre-save hooks do not replace matching predicates on other write paths. Compare product save, direct array updates, import and bulk code for money, inventory, visibility and ownership. Check raw historical data against current defaults before enforcing a new invariant. Soft deletion and physical deletion have different obligations.
- Existing order indexes include shop, deletion, status and date, and a separate customer/date pair (`models/Order.js:492-503`). Profile a bounded order history ordered by shop, customer, date and ID. Measure event, job and report query selectivity first. Avoid adding every possible combination to 422 declared indexes. Investigate redundant single-field indexes only after collecting usage data.
- CO-37–39, CO-48 and EA-21 identify full scans, serial line work and unbounded fan-out. Run representative explain plans outside production, recording documents examined per result, returned bytes, memory spills, blocking sorts, lock waits and pool saturation. No explain or production query ran.

## Required migration rehearsal

1. Capture a consistent encrypted backup including media metadata and the corresponding key versions. Restore into an approved isolated environment. Record restore duration and reconcile tenant, stock and ledger totals.
2. Inventory actual indexes, versions, duplicates, invalid domains, phone ownership, missing membership links, historical price precision, duplicate facts and orphaned assets. Do not silently select a winner for conflicting tenant identities.
3. Make repairs resumable with a dry run, explicit ownership, checkpoints and count reconciliation. Stage supported constraints before retiring old protections. Test concurrent old and new writers and a rollback with partially applied changes.
4. Re-check domain routing, subscription plan identity, customer login, stock balances, delivered margins, job uniqueness and retained revision media. Restrict normal process credentials after separating migrations.

The repository does not prove the deployed backup schedule, recoverability, replication topology, point-in-time restore, encryption key escrow or deletion compliance. See PL-24 and report 11.

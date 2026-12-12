# Subscription lifecycle

The authoritative record is Subscription. A shop's plan fields are a display projection. No access check or platform switch can manufacture a missing subscription, infer a paid interval from the shop or extend an old trial. Missing records require controlled review. Enrollment retains the 45-day Beginner trial and the selected paid tier as intent.

|Input|Effective access and transition|
|---|---|
|Trial|Requires a known plan, start and future end. Suspension stores the prior status. Reactivation returns to that same trial only before its original end.|
|Paid|Requires a recognized plan and bounded period. Legacy dated periods can predate invoice IDs. New purchases require a matched invoice. A status alone grants nothing.|
|Pending review|Review state is separate. Existing valid coverage remains. Legacy pending rows require bounded trial evidence or a paid interval with activation evidence.|
|Trial or paid deadline|An elapsed term alone cannot authorize a sale. The worker can grant the existing three-day grace or past-due window, measured from the original deadline. New sales require that explicit state and a remaining window. A delayed run cannot extend the window.|
|Grace deadline|An explicit billing hold stops new commercial activity while preserving the independent shop and identity state.|
|Payment rejection|Only review fields change. Cancellation, paid dates and grace dates survive.|
|Renewal or upgrade|Approve once in the invoice transaction. Carry an existing paid-through date into the purchased period. A changed tier queues plan work.|
|Scheduled downgrade|Preserve its operation, date and product choices. Resolve it before another commercial edit. See [plan reconciliation](06-PLAN-RECONCILIATION.md).|
|Cancellation|The existing immediate action remains the default. An explicit atPeriodEnd request binds to the existing trial or paid deadline. Authorization observes that date even before the worker projects the cancellation.|
|Manual suspension|A manual subscription hold stores the original term state. Expired or ambiguous suspended terms require review.|
|Administrative extension|A current paid interval and a later date within the existing 365-day maximum are required. A pending cutover prevents extension.|
|Shop controls|Verification, manual and security holds are independent. Commercial changes never release these holds. Verification recovery cannot clear a separate shop hold.|

## Consistency and compatibility

The resolver and term predicate live in services/billing/subscriptionAccessResolver.js. Subscription saves use optimistic concurrency. Administrative actions require the observed version. A worker matches the selected subscription ID, tenant, version, plan, receipt and deadlines inside a transaction with the shop projection and audit intent. A conflicting transition becomes a stale no-op. Each expiry class advances its own cursor through a fixed upper bound in the scheduler lease. Audit materialization can recover from the durable outbox.

No legacy suspension reason is parsed as authority. Existing text-only holds, missing dates, inconsistent links and missing subscriptions require human adjudication before restoring access. No historical inference or repair ran. Limits, pricing, trial length and grace duration are unchanged. The existing duration policy for monthly and yearly purchases remains 30 and 365 days.

## Local evidence

The isolated lifecycle integration file exercises trial pause and resume, stale revision rejection, expiry racing renewal, repeated approval, cancellation, independent holds, overdue windows, bounded progress and audit rollback. An initial race exposed that a worker winning first could lose paid days. Renewal now uses the evidenced paid-through date even when the corresponding expiry worker won the transaction. The expanded focused set passed 27 of 27 after correction. The unit policy matrix exercises the four tiers, unsupported states and unknown actions. See [final regression results](12-REGRESSION-VERIFICATION.md) for the combined run. Independent release review is outstanding.

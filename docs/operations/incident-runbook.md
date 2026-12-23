# Incident Runbook

## Checkout Failure

1. Check API health.
2. Search logs by `x-request-id`.
3. Check MongoDB connectivity.
4. Check stock decrement errors and payment/courier failures.
5. Disable risky promotions if totals are wrong.

## Database Down

1. Confirm provider status.
2. Stop non-essential workers if they add load.
3. Preserve logs and request IDs.
4. Use the [isolated recovery procedure](backup-restore.md). Preserve the failed target and reconcile all commitments before any switch.

## Email Failure

1. Check provider status and env variables.
2. Verify OTP/password-reset direct mail first.
3. Check queued vendor notification jobs.
4. Reconcile the provider handoff, consent and duplicate window. Hold ambiguous outcomes. Retry only a confirmed eligible failure through the guarded workflow.

## Courier Failure

1. Check Pathao credentials and provider status.
2. Check the shipment record, custody, acceptance cutoff and independently verified provider history.
3. Keep live dispatch closed pending qualification. Reconcile uncertain submissions before any replacement or stock credit. Never blindly retry a handoff.

## Data Leak Suspicion

1. Freeze affected access paths.
2. Rotate exposed secrets.
3. Review `PlatformAuditLog` and request IDs.
4. Check NID document access logs.
5. Prepare customer/vendor notification with legal guidance.

## Store Suspension Mistake

1. Inspect shop `approvalStatus`, `isActive`, and `suspensionReason`.
2. Verify whether suspension was manual or verification-related.
3. Unsuspend only with a reasoned Super Admin action.
4. Confirm storefront loads after cache invalidation.

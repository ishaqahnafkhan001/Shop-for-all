# Production Checklist

**Production BLOCKED.** A local build, a synthetic rehearsal or a green health probe cannot authorize release. Obtain independent acceptance on the exact candidate and close the [mandatory holds](../remediation/batch-11/01-HOLD-REVIEW.md). Keep the existing deployment isolated from these checks.

## Prepare a candidate

Run `npm run check:release` from the backend in a private environment with the proposed production configuration. It checks configuration locally without connecting to any service. Fix each error and keep optional features closed until their warnings and independent checks are resolved. The API health endpoints check database and quota availability. They do not test provider delivery, the worker, tenant data, or checkout. Production startup separately validates signing and guest recovery keys.

1. Freeze the proposed source, lockfiles, runtime versions and service descriptors. Confirm every imported file is included. Require a protected CI run with backend unit, disposable MongoDB, index, browser and recovery suites, both frontend builds and lint, and the operator evidence in the [staging checklist](../remediation/batch-11/05-OPERATOR-EVIDENCE.md).
2. Compare deployed settings privately against the [API and worker](../../ecommerce-backend/backend/.env.example), [admin](../../ecommerce-admin/.env.example) and [Next](../../ecommerce-storefront/.env.example) examples. These are development placeholders. Never copy development logins, keys, loopback addresses, mock flags or local startup exceptions into production.
3. Set `NODE_ENV=production` for both backend services. Check actual HTTPS host forwarding, shared quota capacity and the separate service probes in the [Railway runbook](railway-backend-deployment.md). Match public URLs across builds and runtime. Rebuild both frontends after public settings change. Keep private settings outside all browser bundles.
4. Compare the actual public settings using `node scripts/verification/staging-preflight.cjs --stdin` at the repository root. Use `--example` for the JSON shape and replace each field from the intended environment. Include only the specified public fields. Vercel builds reject local API addresses and invalid storefront links. Discard local `dist` and `.next` outputs. Rebuild the admin and storefront from their respective project directories with the sibling `packages` directory available.
5. Submit the frozen branch as a pull request to the reviewed base and require the [five hosted checks](../remediation/batch-08/08-HOSTED-CI-READINESS.md) on the exact revision. A feature branch push alone does not start them. The current registry check requires a private repository. A public run fails before sending the audit request. Resolve repository policy with the owner before running the release workflow.

## Check product photo storage

From the backend package, provide `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` through the approved environment. This command does not load a local `.env`. Leave SDK account URL and proxy overrides unset.

- With authorized read access, `npm run check:cloudinary -- --ping` verifies the API response without writing an asset. This alone cannot qualify uploads.
- Only in an approved sandbox, set `NODE_ENV=test` and explicitly set `SFA_CLOUDINARY_SANDBOX_CLOUD_NAME` to that sandbox's cloud name. Run `npm run check:cloudinary -- --sandbox-upload`. This consumes provider quota. It generates one small image, tests the draft product uploader, checks the returned WebP image and requests deletion of the exact new asset. Capture the test ID and result. If the outcome is uncertain, reconcile that ID in the sandbox before retrying. Never use a live customer account for this exercise.
- Verify the API and cleanup worker use the same authorized media account. Roll out the compatible API and worker before the admin. On authorized staging, repeat the seven-photo edit through the real ingress with an interrupted upload, confirm one retry and verify that saved photos survive stale-draft cleanup.

## Check credentials and feature dependencies

- Keep independent JSON key rings for sessions (`SFA_SESSION_KEYS`), proofs (`SFA_PROOF_KEYS`), guest recovery (`SFA_CHECKOUT_KEYS`), private files (`SFA_ASSET_KEYS`) and merchant integrations (`SFA_COURIER_KEYS`). Each ring identifies an active key and retains up to three prior keys. Each value is 64 lowercase hexadecimal characters. Preserve historical key IDs and material. Prove old records remain readable on an authorized restore before retiring any key.
- Set independent `CSRF_SECRET` and `STOREFRONT_PROXY_SECRET` values of at least 32 bytes. Match the proxy key between API and Next server. Use the [edge attribution procedure](storefront-quota-attribution.md) before opting into a separate ingress signature.
- Confirm registration, reset, order and welcome senders, `SUPER_ADMIN_EMAIL` or `PLATFORM_OWNER_EMAIL`, `SUPPORT_EMAIL`, working SMS credentials, `SMS_MOCK_MODE=false`, signed Resend webhook delivery where enabled, and retained marketing unsubscribe keys. Run `npm run check:notifications` with production-mode settings. Follow the [delivery procedure](../../ecommerce-backend/backend/docs/operations/notification-delivery-cutover.md). Test approved destinations only.
- Keep new customer orders COD-only. Delivery is independent of collection. Use separate `COD_EVIDENCE_KEYS` and a stable `COD_EVIDENCE_DEDUP_KEY`. Preserve any required historical key. Only the authorized issuer may provision `COD_FINANCE_GRANTS` for two distinct verified platform actors with recent authentication and private evidence. Require independent review of mismatches. The production evidence verifier is disabled. No grant or configuration permits bypassing it.
- Confirm media storage, privacy, scanning, retention and revocation. Keep live carriers, outbound campaigns, paid AI and historical processing closed until individually qualified. Paid AI requires the [accounting cutover](ai-accounting-cutover.md) and an independently approved cumulative spending policy.

## Rehearse the data upgrade

1. Follow the [cutover runbook](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md) and [restore procedure](backup-restore.md). Verify an isolated restore, a writable replica-set primary with snapshot transactions, matching database identity and a complete inventory of writers. Stop competing writers before an approved change. Production startup never initializes an empty database.
2. From the backend package, use dedicated inspection credentials and explicit `SFA_MIGRATION_URI` and `SFA_MIGRATION_DATABASE` for `npm run migrate:schema -- --dry-run`. Read every missing, blocked, retained and expiry finding even on exit zero. Escalate unresolved identities for individual review. Only a separately authorized migration principal may apply the reviewed version.
3. Verify `012-storefront-journeys`, the database-bound verified receipt, all 452 secondary indexes across 81 collections, no writer lease and all 64 slots per enrolled plan at the proper revision. Check API and worker logins separately with runtime-only privileges. Keep inspection, migration and runtime grants separate.
4. Inspect `npm run sync:plans -- --dry-run` on the approved replica. Check stored prices, entitlements, positive integer revisions, active BDT Beginner and every intended offering through `/api/public/plans`. Inspect subscription IDs and slugs together. Plan synchronization can change existing terms and leaves missing legacy revisions or links unresolved. Require a reviewed repair before enabling signup or sales.

## First Super Admin on a fresh database

Open an interactive terminal in the deployed backend service and run `npm run bootstrap:super-admin` from the backend package directory. The command displays the connected database host and name. Check that target before entering the administrator's email, full name, and a new password of at least 12 characters. Password entry is hidden. The command uses the backend's MongoDB connection and requires transaction support.

Sign in on the production admin site's `/login` page. To add another administrator, use **Roles & Permissions → Invite a Super Admin**. The bootstrap command stops if a Super Admin already exists, including a suspended or legacy Super Admin.

## Qualify on authorized staging

- Check API `/api/health` and `/api/ready`, worker `/ready`, and API `/api/worker-ready`. Observe real queue completion, age, held jobs, service loss and recovery. Prevent unreviewed jobs from being claimed.
- Run the matching backend worker release for Store Builder schedules. The `store-builder-publication` queue uses the existing worker polling interval (three seconds by default). Verify the worker can apply the same transactional changes as manual publication, including revision, draft, audit and asset writes. On a staging shop, schedule a saved draft, close the editor and verify exactly one new live revision. Repeat with an edited draft and confirm the worker skips it. Pending jobs survive restarts and can run late after downtime.
- Verify signup, CSRF, OTP, login and session recovery across tenant and admin domains. Confirm one trial, one membership, working first listing, publication, checkout, order status and cancellation. Reconcile receipts, stock, discounts and totals in paisa. Verify replay after an interrupted reply creates no duplicate order. Repeat the concurrent checkout qualification at 100 submissions with all existing stop conditions.
- Record independent witnesses, revision, protected artifact references, results and rollback timing. Production checks stay non-mutating. Never use live accounts, customer data or provider spending for a synthetic test.

## Rollback

Close ingress, drain writers and preserve accepted orders, unresolved provider actions, queue history and keys. After cutover, retain `012-storefront-journeys` and complete plan guards. Switch the API and worker together to a rehearsed build that verifies schema 012 and supports the same guards, receipts and key versions. Repeat the [cutover checks](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md) before reopening. If no compatible build exists, keep maintenance mode and qualify a forward fix. Never downgrade the schema, fabricate a migration receipt or retry an unknown payment or delivery.

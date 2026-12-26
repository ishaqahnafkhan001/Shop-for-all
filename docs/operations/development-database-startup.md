# Starting the local API with MongoDB

Run `npx nodemon` from `ecommerce-backend/backend`. The [API](../../ecommerce-backend/backend/app.js) binds to `127.0.0.1` when `NODE_ENV=development` and `SFA_ISOLATED_DEV=1`. Only for that listener and the connected database named exactly `test`, the [connection check](../../ecommerce-backend/backend/config/db.js) requires a single authenticated MongoDB user and skips the restriction on its effective grants.

This applies even when the database is remote. The API retains all permissions of its MongoDB account, so prefer a dedicated development identity. The worker has a separate, narrower exception for the saved login described below. Maintenance scripts, other database names, public listeners and production retain the strict role check.

## First start with an empty database

Check that the connection selects the intended development cluster and database `test`. Keep other writers stopped for the first start. The API automatically initializes an empty database only under the local development conditions above. This runs on API startup, including a restart triggered by nodemon. No additional environment variable is required.

The API first attempts normal schema verification. If the schema is missing, initialization requires a complete catalog listing with zero entries. Even an empty collection, a view or a migration ledger prevents automatic setup. Before writing, the API checks the migration preview, identity review and effective install permissions. The account needs full collection listing, reads, index inspection, collection and index creation, plus insert, update and remove access on `_schemaMigrations`. Use a writable replica set.

The [migration](../../ecommerce-backend/backend/migrations/schema.js) acquires an exclusive lease, rechecks the catalog and installs the current manifest. The lease coordinates migration processes only. Wait for `MongoDB connected. Schema verified.` before editing files or restarting. The first run can take several minutes on Atlas. Release `012-storefront-journeys` creates 452 secondary indexes across 81 application collections and records the verified version. It does not seed accounts, plans or demo data. Subsequent starts verify the installed schema without rewriting it.

## Existing development database on schema 011

The loopback development API and the loopback worker using the saved development login can still start against a verified `011-store-builder-assets` database named `test`. Startup checks both the migration history and the actual indexes. It requires all 449 original indexes, valid checkout fences, no migration lease, no 012 receipt, no `chapterpages` collection and exactly the three missing indexes defined in [012](../../ecommerce-backend/backend/migrations/012-storefront-journeys.json). Startup leaves that database unchanged. A partial upgrade or a damaged catalog still stops startup.

CHAPTER text excerpts work on 011. Fixed-layout page uploads return HTTP 503 with `CHAPTER_STORAGE_UNAVAILABLE` because the automatic expiration index is absent. BOXLY can query delivery bookings without the additional delivery-date index. Use a verified 012 database for fixed-layout uploads and full release testing. After a [reviewed migration](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md), restart the API and worker to use 012. Production, public listeners and maintenance commands continue to require the current schema.

## Startup errors

- `DATABASE_ROLE_REVIEW_REQUIRED` means the connection failed the account check. Check the selected database, listener, environment and authenticated identity. First setup also requires the install permissions above.
- `SCHEMA_REVIEW_REQUIRED` on an existing or partially initialized database means the [schema verifier](../../ecommerce-backend/backend/migrations/schema.js) could not confirm the current database version and indexes. The API does not resume, repair or upgrade it. Keep the database unchanged until a separate [schema and backup review](../remediation/batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md).

## Atlas role for startup review

For a dedicated development user, the following proposed custom role, `sfaTestStartup`, covers the read-only startup checks for release `012-storefront-journeys`. It grants no application writes, migration rights or cluster administration. Check that the user is restricted to the intended development cluster. Do not change the existing account or assign this role alongside broader roles. Atlas combines permissions granted to the user, including inherited permissions. See [MongoDB custom roles](https://www.mongodb.com/docs/atlas/security-add-mongodb-roles/) and [Atlas actions](https://www.mongodb.com/docs/atlas/reference/custom-role-actions/).

| Action | Database | Collection | Purpose |
| --- | --- | --- | --- |
| `LIST_INDEXES` | `test` | All collections in this database | Inspect the application indexes and migration catalog |
| `FIND` | `test` | `_schemaMigrations` | Verify the installed release, receipts and migration lock |
| `FIND` | `test` | `vendorplans` | Read the plan revisions in one snapshot |
| `FIND` | `test` | `plancheckoutfences` | Check coverage for those plan revisions |

The [Atlas CLI privilege list](https://www.mongodb.com/docs/atlas/cli/current/command/atlas-customdbroles-create/) for review is

```text
LIST_INDEXES@test,FIND@test._schemaMigrations,FIND@test.vendorplans,FIND@test.plancheckoutfences
```

This role is for diagnosing startup and API health only. For login, orders or other application work, the database owner must separately review collection-specific read and write access against the [runtime policy](../../ecommerce-backend/backend/migrations/privileges.js). In particular, database-wide writes, updates or deletes on financial facts and entries, and writes to the migration ledger are disallowed. Never use a migration account for the API.

## Earlier verification on schema 010

The API started with these four permissions on fresh authenticated loopback replicas using MongoDB 7.0.14, Node 22.23.5 and Node 24.12.0. A separate fixture identity installed the schema for 80 collections and 448 indexes. A second rehearsal used an identity with a grant outside `test`. The strict runtime check rejected it and the local development API allowed it on `test`. The API returned HTTP 200 for `/api/live`, `/api/ready` and `/api/health`. No Atlas role was installed.

## Use an existing development account without editing the local file

Atlas CLI login and API database authentication are separate. The API loads dotenv without overriding existing variables. An optional nonempty `MONGO_URI` in the shell takes precedence over the saved connection. Use a private connection string for the intended development cluster with `test` selected.

Stop the existing nodemon watcher with Ctrl+C. In PowerShell 7.1 or later, run this from `ecommerce-backend/backend`. Enter the URI only at the [masked prompt](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/read-host). The value is available to the local process and its children while the watcher runs. Keep it out of chat, command history and logs.

```powershell
$previousUri = $env:MONGO_URI
try {
    $env:MONGO_URI = Read-Host 'Restricted MongoDB URI for test' -MaskInput
    if ([string]::IsNullOrWhiteSpace($env:MONGO_URI)) { throw 'No URI entered.' }
    .\node_modules\.bin\nodemon.cmd app.js
} finally {
    $env:MONGO_URI = $previousUri
    Remove-Variable previousUri
}
```

After startup, verify `http://127.0.0.1:4000/api/live` and `http://127.0.0.1:4000/api/ready` both return HTTP 200.

## Check a local worker without running jobs

From `ecommerce-backend/backend`, run `npm run worker:check`. This uses the same login checks as `npm run worker`, verifies the schema, briefly binds the health port and exits before starting the scheduler. It never initializes the database. A pass confirms startup prerequisites. It does not prove that every background task has the permissions it needs.

The worker tries the restricted role first. A broader account may start only when all of the following are true.

- The worker starts in the backend directory with `NODE_ENV=development`, `SFA_ISOLATED_DEV=1` and the health listener on `127.0.0.1`.
- Its connection string matches the one saved in the backend `.env`, and MongoDB reports the database name as exactly `test`. A different shell connection must pass the normal role check.
- Exactly one identified account is authenticated. It has effective find, insert and update privileges on both `jobs` and `workerleases`. All schema checks still pass.

The warning about broader access is expected with that login. It keeps its existing MongoDB permissions. When ready for background processing, run `npm run worker` in a separate terminal. Unlike the check, this can send messages, publish changes and perform scheduled writes against the selected development database.

With `NODE_ENV=development` and `SFA_ISOLATED_DEV=1`, the API keeps `PORT`. The worker uses `127.0.0.1:5001` by default, or 5002 if the API uses 5001. An explicit `WORKER_HEALTH_PORT` takes precedence. Hosted services keep their existing port selection.

| Local failure reason | Next step |
| --- | --- |
| `DATABASE_ROLE_REVIEW_REQUIRED` | Check the saved development connection, shell overrides and effective permissions, or use a separate restricted worker account. |
| `SCHEMA_REVIEW_REQUIRED` | Check that the URI selects the intended development database. Follow the schema review process before making changes. |
| `EADDRINUSE` | Check for an existing worker first. If a different program owns the port, set `$env:WORKER_HEALTH_PORT` to a free port in the worker terminal. |

### Optional dedicated worker login without editing the API's .env

1. Ask the database administrator for a [separate Atlas database user](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) restricted to the intended development cluster and a [custom role](https://www.mongodb.com/docs/atlas/security-add-mongodb-roles/) scoped to `test`. Do not assign inherited administrative or database-wide write privileges. Keep the API account unchanged.
2. Include the four startup reads listed above and review the enabled [worker tasks](../../ecommerce-backend/backend/workers/index.js) against the [runtime permission checks](../../ecommerce-backend/backend/migrations/privileges.js). The worker needs collection-specific permissions, including reading and updating jobs, writing its heartbeat in `workerleases`, and the actions needed by each handler. The four startup reads alone cannot run a worker. Keep schema changes and writes to `_schemaMigrations` out of the worker role.
3. In a **new PowerShell 7.1+ terminal** in the backend directory, enter the worker's URI privately with the database path `/test`. Keep the API in its own terminal. The worker process inherits this value instead of the saved API connection.

```powershell
$env:MONGO_URI = Read-Host 'Restricted worker URI for test' -MaskInput
if ([string]::IsNullOrWhiteSpace($env:MONGO_URI)) { throw 'No URI entered.' }
npm.cmd run worker:check
```

4. Look for `worker_startup_check_passed`. Only when the runtime grants and pending work are reviewed and you intend to process jobs, run `npm.cmd run worker` in that same terminal. Check `/live` and `/ready` on the reported health port. A running worker can send messages and perform scheduled writes. Close the dedicated terminal when done to discard the temporary environment.

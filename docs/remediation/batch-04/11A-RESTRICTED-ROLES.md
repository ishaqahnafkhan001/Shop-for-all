# 11A · Authenticated replica role rehearsal

A real local MongoDB 7.0.14 single-member replica passed the scoped role rehearsal under Node 22.23.5. This checks server-enforced privileges against synthetic collections. It does not establish deployed role equivalence or release acceptance.

## Reproduce in isolation

From `ecommerce-backend/backend`, set only `SFA_TEST_MONGOD` to the absolute path of a trusted local MongoDB 7 executable. Run `node scripts/runRestrictedMongo.cjs` with no arguments. The runner refuses production mode, inherited MongoDB connection strings, external migration targets and existing fixture ownership. It never reads dotenv or accepts database, endpoint or account arguments. `node --test tests/restricted-mongo-guard.test.js` checks the input boundary without launching a database.

The first short-lived loopback process creates only the new replica, private run marker and generated bootstrap administrator. Before initialization the harness checks the actual listener, PID, MongoDB major version, temporary directory and random replica name. It stops that process and starts the same disposable data directory with authentication and a new temporary member key. It verifies the restart, new process identity, single local primary and retained ownership marker. The administrator sets up and checks the fixture. All four role probes use separate SCRAM-SHA-256 credentials. Credentials remain local and output is limited to counts or a failed stage. Cleanup stops the owned process and checks directory identity and path before removing its temporary files.

## Observed results

Two successive successful executions reported `007-private-assets`, **4 authenticated roles**, **437 secondary indexes**, **22 server denials with code 13** and **2 runtime readiness checks**. The initial development run exposed a duplicate synthetic finance event identity. The fixture now provides distinct operation, event, shop and order identifiers. No unique constraint changed.

| Identity | Successful operations | Server-denied operations |
|---|---|---|
| Anonymous | Primary handshake | Application read |
| Inspection | Privilege check and dry-run inventory of missing indexes | Ledger insert and index creation |
| Migration | Privilege check, full guarded apply, zero-build reapply, identity review | Inserting a business user |
| API | Runtime privilege and schema verification, scoped notification CRUD, inserts and reads on both financial collections | New collection, index, ledger mutation, account insertion, foreign database read, updates and deletes against both financial collections |
| Worker | Runtime privilege and schema verification, scoped job CRUD, inserts and reads on both financial collections | Same nine denial checks as the API role |

The application's own privilege guard also rejected the bootstrap administrator and migration identity as runtime credentials. These application-level rejections are excluded from the count of server denials.

## Remaining gates

These deliberately small synthetic grants exercise the migration runner, the shared runtime checks and representative operations. They are not a deployment role template. Establish the complete required action set for each actual workload independently. Verify the effective inherited privileges, cluster restrictions, private networking, failover, operational overhead, receipt drift checks and supported authentication method in the approved environment. No external cluster, historical data, production role or provider was used.

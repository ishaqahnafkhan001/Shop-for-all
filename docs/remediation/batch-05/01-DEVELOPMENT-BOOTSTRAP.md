# Disposable development bootstrap

A clean install at f85ae4d reproduced an immediate backend exit without a database URI. The process reported a generic database error. There was no evidence about the contents of the owner's environment or the original nodemon session. The missing URI now gets its own diagnostic. A watcher cannot create a replica, a restricted role or a schema receipt.

## Reproduce locally

Use a clean checkout without any local environment files, a trusted MongoDB 7 mongod binary, Node 22, npm and enough local disk for a disposable replica. Keep the application and package directories together. The bootstrap deliberately refuses production mode, incoming MongoDB URLs, test ownership variables and occupied development ports. The existing working directory can keep its private settings. Do not copy those settings into this checkout.

From the repository root in PowerShell, install the locked dependencies and run the smoke test. Substitute the absolute path to your local executable.

```powershell
foreach ($directory in 'ecommerce-backend/backend','ecommerce-admin','ecommerce-storefront','scripts/verification/browser') {
    Push-Location $directory
    try {
        npm.cmd ci --no-fund --no-audit
        if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    } finally { Pop-Location }
}
$env:SFA_TEST_MONGOD = 'C:\local-tools\mongodb-7\bin\mongod.exe'
Set-Location ecommerce-backend/backend
npm.cmd run dev:smoke
npm.cmd run dev:isolated
```

The last command keeps the services running until stopped. The plain Node API uses the same entry point as npm start. The smoke test runs the API entry point, Vite development server, Next development server with webpack and separate worker. No nodemon watch process is required. To change backend code restart the launcher. Every run generates a fresh database. Use this setup only on a trusted local workstation.

|Service|Loopback address|Expected signal|
|---|---|---|
|API|http://127.0.0.1:14000/api|/live for liveness, /ready and /health for database readiness, /worker-ready for the scheduler|
|Worker|http://127.0.0.1:14001|/live and /ready|
|Admin|http://127.0.0.1:15173|Vite HTML entry|
|Storefront|http://127.0.0.1:13000|Compiled Next HTML and local API plan reads|

## Isolation and diagnostics

The launcher starts a loopback replica from an empty temporary directory, verifies the PID, topology and nonce, restarts with authentication, then creates a restricted migrator and a separate runtime user. Only the fresh replica can receive automatic schema installation. The migrator first inspects all missing indexes and rejects conflicting or retained definitions. Runtime checks still validate privileges and migration receipts. The runtime user cannot alter the migration ledger or update or delete financial facts. API and worker share a disposable runtime identity here. Deployment requires separate grants.

All service secrets and distinct key rings are generated in memory. Synthetic plans and a demo shop use the existing 45-day trial. The launcher passes only the required application settings to each process. It supplies local font fixtures, a network guard, mock SMS, no mail, storage or courier credentials, no AI credentials and no finance approvals. Never use production data for this setup. The browser harness supplies authorized synthetic identities separately.

If startup stops, check the binary, ports and Node version first. DATABASE_ROLE_REVIEW_REQUIRED means the connection's effective grants failed review. SCHEMA_REVIEW_REQUIRED requires migration inspection with the designated credentials. Do not grant broad database access, bypass readiness or use the development launcher on persistent data. Migration 008-capacity is additive. The prior seven receipts remain mandatory. A persistent rollout needs a separately authorized inspection, duplicate preflight, backup, restore rehearsal and restricted migration procedure.

## Observations

The first ports tried were occupied by other development processes. That frontend observation was discarded. A rerun used the reserved ports above after checking all listeners. An intermediate fixture without a configuration revision returned no purchasable plans. Supplying a versioned synthetic plan fixed the fixture. The complete 008 smoke test passed, including a 503 worker check before startup, worker liveness and readiness, a 200 heartbeat check, the API catalog and both frontend responses. No existing database or local secrets were used.

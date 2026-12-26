'use strict';

const isolatedDevelopment = env => env.NODE_ENV === 'development' && env.SFA_ISOLATED_DEV === '1';

function probeOptions(env = process.env) {
    // The local API and worker share one .env. Hosted services have separate PORTs.
    const fallback = isolatedDevelopment(env)
        ? (Number(env.PORT) === 5001 ? 5002 : 5001)
        : env.PORT || 5001;
    return {
        port: Number(env.WORKER_HEALTH_PORT || fallback),
        host: env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
    };
}

// Never forward driver messages, connection strings, unknown codes or stacks.
const hints = new Map([
    ['DATABASE_ROLE_REVIEW_REQUIRED', 'Use a restricted worker login or check the saved development connection to test, shell overrides and job permissions.'],
    ['SCHEMA_REVIEW_REQUIRED', 'Check the selected database and verified schema. The worker cannot initialize or migrate it.'],
    ['EADDRINUSE', 'The worker health port is busy. Check for another worker or set WORKER_HEALTH_PORT to a free port.'],
    ['EACCES', 'The worker cannot bind its health port. Check WORKER_HEALTH_PORT and local permissions.'],
    ['ERR_SOCKET_BAD_PORT', 'Use a valid numeric WORKER_HEALTH_PORT.']
]);

function startupFailure(error, env = process.env) {
    const info = { code: 'WORKER_STARTUP_FAILED' };
    if (!isolatedDevelopment(env)) return info;
    const { port } = probeOptions(env);
    if (Number.isInteger(port) && port > 0 && port <= 65535) info.healthPort = port;
    const hint = hints.get(error?.code);
    if (hint) return { ...info, reason: error.code, hint };
    return { ...info, hint: 'Check MongoDB configuration, connectivity and worker startup settings.' };
}

module.exports = { probeOptions, startupFailure };

const unsafe = new Set(['post', 'put', 'patch', 'delete']);
const exempt = new Set(['/auth/login', '/auth/forgot-password', '/auth/verify-reset-otp', '/auth/reset-password']);
const changesSession = new Set(['/auth/login', '/auth/logout', '/auth/step-up', '/auth/register',
    '/auth/register-customer', '/auth/update-password', '/auth/reset-password']);
const pathOf = config => String(config?.url || '').split('?')[0];
const scope = token => token?.split('.')[0];

// Each browser API instance owns one refresh. Only the CSRF middleware may
// authorize a retry, before the route or any external side effect was entered.
export function bindCsrf(api, readToken, headerName) {
    let cached;
    let pending;
    let revision = 0;
    function reset() {
        revision++;
        cached = pending = undefined;
    }
    async function token() {
        if (cached) return cached;
        if (!pending) {
            const generation = revision;
            pending = readToken().then(value => {
                if (generation !== revision || !value) throw new Error('Session changed. Review the request.');
                return cached = value;
            }).finally(() => { if (generation === revision) pending = undefined; });
        }
        return pending;
    }
    api.interceptors.request.use(async config => {
        if (typeof window !== 'undefined' && unsafe.has(config.method) && !exempt.has(pathOf(config))) {
            const fresh = await token();
            if (config.csrfScope && scope(fresh) !== config.csrfScope) throw new Error('Session changed. Review the request.');
            config.headers[headerName] = fresh;
            config.csrfScope = scope(fresh);
        }
        return config;
    });
    api.interceptors.response.use(response => {
        if (changesSession.has(pathOf(response.config))) reset();
        return response;
    }, error => {
        const config = error.config;
        if (error.response?.status !== 403 || error.response.data?.code !== 'INVALID_CSRF' ||
            !config?.csrfScope || config.signal?.aborted || config.csrfRetried) return Promise.reject(error);
        if (cached === config.headers[headerName]) cached = undefined;
        config.csrfRetried = true;
        return api.request(config);
    });
}

// Explicit identity changes supersede every outstanding restoration, including
// one scheduled by an idle callback before the user signed in.
export function sessionSequence() {
    let sequence = 0;
    let mutation = false;
    return {
        invalidate() { sequence++; mutation = false; },
        read() { return mutation ? null : ++sequence; },
        change() { mutation = true; return ++sequence; },
        current(ticket) { return sequence === ticket; },
        finish(ticket) { if (ticket === sequence) mutation = false; }
    };
}

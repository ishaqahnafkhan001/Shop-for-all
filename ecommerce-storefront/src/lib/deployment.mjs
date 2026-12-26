// API_URL is server-only. A browser must stay on its tenant's /api route.
export function backendApiUrl(env = process.env) {
    const value = env.API_URL || (env.NODE_ENV !== 'production' && (env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'));
    let target;
    try { target = new URL(value); } catch { throw Error('Configure API_URL'); }
    const local = ['localhost', '127.0.0.1'].includes(target.hostname);
    if (!(target.protocol === 'https:' || (local && target.protocol === 'http:')) ||
        !/^\/api\/?$/.test(target.pathname) || target.username || target.password || target.search || target.hash) {
        throw Error('Invalid API_URL');
    }
    return target.origin + '/api';
}

// Next inlines this value into client bundles. Set it before building.
export function platformDomain(value = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN, mode = process.env.NODE_ENV) {
    const domain = value || (mode !== 'production' ? 'scaleup.codes' : '');
    if (domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
        throw Error('Configure NEXT_PUBLIC_PLATFORM_DOMAIN');
    }
    return domain;
}

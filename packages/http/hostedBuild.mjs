// Build-time validation only. Don't echo configuration values in build logs.
function host(value, name) {
    if (typeof value !== 'string' || value.length > 253 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value) ||
        /\.(?:localhost|local|lan|internal|invalid|test|example)$/.test(value)) {
        throw Error('Configure a public hostname for ' + name);
    }
}

function endpoint(value, name, path) {
    let url;
    try { url = new URL(value); } catch { throw Error('Configure ' + name); }
    host(url.hostname, name);
    if (value !== 'https://' + url.hostname + path) throw Error('Invalid HTTPS endpoint for ' + name);
}

export function validateAdminBuild(env) {
    endpoint(env.VITE_API_URL, 'VITE_API_URL', '/api');
    host(env.VITE_API_DOMAIN, 'VITE_API_DOMAIN');
    if (env.VITE_CUSTOM_DOMAIN_DNS_TARGET) host(env.VITE_CUSTOM_DOMAIN_DNS_TARGET, 'VITE_CUSTOM_DOMAIN_DNS_TARGET');
}

export function validateStorefrontBuild(env) {
    endpoint(env.API_URL, 'API_URL', '/api');
    host(env.NEXT_PUBLIC_PLATFORM_DOMAIN, 'NEXT_PUBLIC_PLATFORM_DOMAIN');
    if (env.NEXT_PUBLIC_BASE_DOMAIN !== env.NEXT_PUBLIC_PLATFORM_DOMAIN) {
        throw Error('NEXT_PUBLIC_BASE_DOMAIN must match NEXT_PUBLIC_PLATFORM_DOMAIN');
    }
    endpoint(env.NEXT_PUBLIC_ADMIN_URL, 'NEXT_PUBLIC_ADMIN_URL', '');
    if (env.NEXT_PUBLIC_ADMIN_PANEL_URL !== env.NEXT_PUBLIC_ADMIN_URL + '/login') {
        throw Error('NEXT_PUBLIC_ADMIN_PANEL_URL must point to the admin login');
    }
    if (env.NEXT_PUBLIC_API_URL) throw Error('Use server-only API_URL for the deployed storefront');
}

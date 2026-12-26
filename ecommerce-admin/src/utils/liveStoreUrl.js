// The API origin is separate from the storefront root. Never make up a
// destination for an unknown shop or send production merchants to localhost.
export function liveStoreUrl(subdomain, env = import.meta.env) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain || '')) return '';
    const root = String(env.VITE_API_DOMAIN || (env.DEV ? 'localhost:3000' : ''))
        .trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (env.DEV && /^localhost(?::\d{1,5})?$/.test(root)) return `http://${subdomain}.${root}`;
    if (root.length > 253 || root.endsWith('.localhost') ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(root)) return '';
    return `https://${subdomain}.${root}`;
}

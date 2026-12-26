import { platformDomain } from './deployment.mjs';

const reserved = new Set(['www', 'api', 'admin', 'shop', 'scaleup']);
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// Match the proxy's tenant hint. The API still checks the signed host and
// resolves ownership for every custom domain.
export function getCurrentSubdomain(hostname = typeof window === 'undefined' ? '' : window.location.hostname) {
    if (!hostname || hostname.length > 253) return '';
    const host = hostname.toLowerCase();
    const labels = host.split('.');
    if (labels.length < 2 || !labels.every(part => label.test(part)) || /^\d+$/.test(labels.at(-1))) return '';
    if (host.endsWith('.localhost')) {
        return labels.length === 2 && labels[0] !== 'localhost' ? labels[0] : '';
    }

    const root = platformDomain();
    if (host === root) return '';
    if (!host.endsWith('.' + root)) return host;
    const tenant = host.slice(0, -root.length - 1);
    return tenant.includes('.') || reserved.has(tenant) ? '' : tenant;
}

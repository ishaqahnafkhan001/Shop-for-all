import { NextResponse } from 'next/server';

import { platformDomain } from './lib/deployment.mjs';

const PLATFORM_DOMAIN = platformDomain();
const RESERVED_HOSTS = new Set([
    PLATFORM_DOMAIN,
    `www.${PLATFORM_DOMAIN}`,
    `shop.${PLATFORM_DOMAIN}`,
    `admin.${PLATFORM_DOMAIN}`,
    `api.${PLATFORM_DOMAIN}`,
    'localhost',
    '127.0.0.1'
]);
const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'admin', 'shop', 'scaleup']);

export const config = {
    matcher: [
        '/((?!api|_next/static|_next/image|favicon.ico).*)',
    ],
};

const getHostname = (host = '') => String(host || '').toLowerCase().split(':')[0].replace(/^\.+|\.+$/g, '');

export default function proxy(req) {
    const url = req.nextUrl;
    const hostname = getHostname(req.headers.get('host') || '');
    const requestHeaders = new Headers(req.headers);
    // Preserve the public path for server-layout redirects after tenant rewrites.
    // Always replace a caller-supplied value.
    requestHeaders.set('x-storefront-pathname', `${url.pathname}${url.search}`);
    const options = { request: { headers: requestHeaders } };
    const rewrite = (tenant) => {
        // Use the original internal origin, never a client-supplied host.
        // Keep search parameters and avoid a trailing-slash redirect on /.
        const destination = new URL(req.url);
        destination.pathname = `/${tenant}${url.pathname === '/' ? '' : url.pathname}`;
        return NextResponse.rewrite(destination, options);
    };

    if (!hostname || RESERVED_HOSTS.has(hostname)) {
        return NextResponse.next(options);
    }

    if (hostname.endsWith('.localhost')) {
        const subdomain = hostname.slice(0, -'.localhost'.length);
        if (subdomain && !subdomain.includes('.')) {
            return rewrite(subdomain);
        }
    }

    if (hostname.endsWith(`.${PLATFORM_DOMAIN}`)) {
        const subdomain = hostname.slice(0, -`.${PLATFORM_DOMAIN}`.length);
        if (subdomain && !subdomain.includes('.') && !RESERVED_SUBDOMAINS.has(subdomain)) {
            return rewrite(subdomain);
        }

        return NextResponse.next(options);
    }

    return rewrite(hostname);
}

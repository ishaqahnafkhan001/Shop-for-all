import { NextResponse } from 'next/server';
import { projectHeaders, projectResponse, proxyTarget, signedHost } from '../../../lib/storefrontProxy.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function proxyRequest(request, { params }) {
    try {
        const api = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL ||
            (process.env.NODE_ENV === 'production' ? 'https://api.scaleup.codes/api' : 'http://localhost:4000/api');
        const operation = proxyTarget(request, (await params).path, api);
        if (!operation) return NextResponse.json({ error: 'Request denied.' }, { status: 403 });
        const { target, hostname } = operation;
        const { method } = request;
        const headers = projectHeaders(request.headers);
        headers.set('x-storefront-host', hostname);
        const signature = signedHost(hostname, target, method, process.env.STOREFRONT_PROXY_SECRET);
        for (const [key, value] of Object.entries(signature)) headers.set(key, value);
        const result = await fetch(target, {
            method, headers, body: method === 'GET' ? undefined : request.body,
            duplex: 'half', cache: 'no-store', redirect: 'manual', signal: request.signal
        });
        return new NextResponse(result.body, { status: result.status, headers: projectResponse(result.headers) });
    } catch {
        return NextResponse.json({ error: 'Storefront service unavailable.' }, { status: 502 });
    }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;

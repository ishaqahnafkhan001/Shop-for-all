import { backendApiUrl } from '../../../lib/deployment.mjs';
import { reserveUpload } from '../../../lib/uploadAdmission.mjs';
import { NextResponse } from 'next/server';
import { projectHeaders, projectResponse, proxyTarget, proxySignature } from '../../../lib/storefrontProxy.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function proxyRequest(request, { params }) {
    let admission;
    try {
        const api = backendApiUrl();
        const { path } = await params;
        const operation = proxyTarget(request, path, api);
        if (!operation) return NextResponse.json({ error: 'Request denied.' }, { status: 403 });
        const signature = proxySignature(request, operation);
        if (!signature) return NextResponse.json({ error: 'Request denied.' }, { status: 403 });
        const { target, hostname } = operation;
        const { method } = request;
        admission = reserveUpload(request, path);
        if (admission?.status) {
            return NextResponse.json({ error: 'Upload unavailable.' }, { status: admission.status });
        }
        const headers = projectHeaders(request.headers);
        if (admission) headers.set('content-length', admission.size);
        headers.set('x-storefront-host', hostname);
        for (const [key, value] of Object.entries(signature)) headers.set(key, value);
        const result = await fetch(target, {
            method, headers, body: method === 'GET' ? undefined : request.body,
            duplex: 'half', cache: 'no-store', redirect: 'manual', signal: admission?.signal || request.signal
        });
        return new NextResponse(result.body, { status: result.status, headers: projectResponse(result.headers) });
    } catch {
        return NextResponse.json({ error: 'Storefront service unavailable.' }, { status: 502 });
    } finally {
        admission?.release?.();
    }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;

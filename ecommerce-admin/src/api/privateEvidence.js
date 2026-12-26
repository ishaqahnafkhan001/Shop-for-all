import API from './api';
import toast from 'react-hot-toast';

const extensions = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'application/pdf': 'pdf', 'video/mp4': 'mp4'
};

// Redeem only a grant from our API. Full provider URLs never become a link
// or receive the user's credentials, even if an older server returns one.
export async function readPrivateEvidence(url) {
    if (typeof url !== 'string' || !/^\/api\/auth\/private-assets\/[a-zA-Z0-9_-]{1,24}\.[a-f0-9]{24}\.[0-9]{13}\.[a-f0-9]{64}$/.test(url)) {
        throw new Error();
    }
    const base = new URL(API.defaults.baseURL || '/', window.location.origin);
    const response = await fetch(new URL(url, base.origin), {
        credentials: 'include', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw new Error();
    const data = await response.blob();
    if (!(data instanceof Blob) || !Object.hasOwn(extensions, data.type)) throw new Error();
    return data;
}

export async function downloadPrivateEvidence(url, filename = 'evidence') {
    try {
        const data = await readPrivateEvidence(url);
        const blobUrl = URL.createObjectURL(data);
        try {
            const anchor = document.createElement('a');
            anchor.href = blobUrl;
            anchor.download = filename.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 100) + '.' + extensions[data.type];
            anchor.click();
        } finally {
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        }
    } catch {
        toast.error('Evidence unavailable. Refresh the record and try again.');
    }
}

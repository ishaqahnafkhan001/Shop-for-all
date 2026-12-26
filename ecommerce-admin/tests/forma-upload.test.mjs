import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { artworkBlob } from '../../packages/storefront-renderer/studio/artworkFile.mjs';

test('WebKit file inputs can omit the MIME of a valid WebP without losing any original bytes', async () => {
    const data = await readFile(new URL('./fixtures/journeys/forma/4.webp',import.meta.url));
    for (const type of ['', 'application/octet-stream', 'image/webp']) {
        const input = new File([data],'back.webp',{type});
        const upload = await artworkBlob(input,500);
        assert.equal(upload.type,'image/webp');
        assert.deepEqual(Buffer.from(await upload.arrayBuffer()),data);
    }
    await assert.rejects(artworkBlob(new Blob([data],{type:'image/jpeg'}),500),/Cannot read/);
    await assert.rejects(artworkBlob(new Blob([data]),1),/up to 1 KB/);
});

test('declared types, file extensions and non-WebP RIFF headers alone never authorize an upload', async () => {
    for (const raw of ['not a PNG', 'RIFF1234WAVE', '<svg/>', 'WEBP']) {
        const file = new File([raw],'cover.png',{type:'image/png'});
        await assert.rejects(artworkBlob(file,500),/Cannot read/);
    }
});

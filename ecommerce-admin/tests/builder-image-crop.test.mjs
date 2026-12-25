import test from 'node:test';
import assert from 'node:assert/strict';
import { cropBox, cropDimensions, cropRatios, dragCrop } from '../src/pages/dashboard/StoreBuilder/media/imageCrop.js';

test('image editor keeps every crop inside the source and limits output without enlarging small images', () => {
    for (const size of [{ width: 300, height: 900 }, { width: 5100, height: 1800 }, { width: 256, height: 256 }]) {
        for (const ratio of Object.keys(cropRatios)) {
            for (const zoom of [1, 2, 4]) {
                const box = cropBox(size, { ratio, zoom, x: 100, y: 0 });
                assert.ok(Math.abs((box.w / box.h) - (cropRatios[ratio][1] || size.width / size.height)) < 1e-6);
                assert.ok(box.left >= 0 && box.top === 0);
                assert.ok(box.left + box.w <= size.width + 1e-6);
                assert.ok(box.top + box.h <= size.height + 1e-6);
                const output = cropDimensions(box, 2000);
                assert.ok(output.width <= Math.min(2000, size.width));
                assert.ok(output.height <= Math.min(2000, size.height));
            }
        }
    }
});

test('dragging moves the correct source region, preserving locked axes and clamping to edges', () => {
    const size = { width: 600, height: 300 };
    const position = { ratio: 'square', zoom: 1, x: 50, y: 50 };
    const box = cropBox(size, position);
    assert.deepEqual(box, { left: 150, top: 0, w: 300, h: 300 });
    assert.deepEqual(dragCrop(position, size, box, -0.25, 1), { ...position, x: 75 });
    assert.equal(dragCrop(position, size, box, 3, 0).x, 0);
    assert.equal(dragCrop(position, size, box, -3, 0).x, 100);
    assert.deepEqual(cropBox(size, { ...position, zoom: 2 }), { left: 225, top: 75, w: 150, h: 150 });
});

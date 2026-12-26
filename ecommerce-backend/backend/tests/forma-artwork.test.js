'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { renderArtwork } = require('../services/assets/printArtwork');

test('protects personalized fields if checkout metadata reaches structured logs or public summaries', () => {
    const { publicSelection } = require('../services/orderPrivacyService');
    const { redact } = require('../services/logger');
    const marker = 'PRIVATE_PRINT_FIXTURE';
    const items = [
        { selection: { kind: 'boxly', role: 'box', message: marker, recipient: marker } },
        { selection: { kind: 'forma', role: 'design', proof: marker, design: {
            layers: [{ text: marker }], files: [{ assetId: marker }]
        } }, previews: [{ src: marker }] }
    ];
    const logged = redact({ message: 'checkout_event', items, order: items[0].selection,
        design: items[1].selection.design, layers: [{ text: marker }], assetId: marker });
    assert.equal(logged.message, 'checkout_event');
    assert.ok(!JSON.stringify(logged).includes(marker));
    for (const item of items) {
        const summary = publicSelection(item.selection);
        assert.equal(summary.kind, item.selection.kind);
        assert.ok(!JSON.stringify(summary).includes(marker));
    }
});

const front = { id: 'front', name: 'Front', x: .2, y: .3, w: .6, h: .4, widthMM: 127, heightMM: 101.6, dpi: 120, fee: 11.55 };
const template = {
    fonts: ['Noto Sans Bengali', 'Noto Serif Bengali'], colors: ['#003355'],
    textOnly: false, minDpi: 20, maxKB: 500,
    surfaces: [front, { ...front, id: 'back', name: 'Back', fee: 4.55 }]
};
const title = { side: 'front', x: .5, y: .5, w: .65, h: .25, rotation: 0, type: 'text',
    text: 'আমার ঢাকা', color: '#003355', font: 'Noto Sans Bengali' };
const illustration = { side: 'back', type: 'image', x: .5, y: .5, w: .5, h: .5, rotation: 0 };
const uri = bytes => 'data:image/png;base64,' + bytes.toString('base64');
const square = color => sharp({ create: { width: 120, height: 120, channels: 4, background: color } }).png().toBuffer();
const at = (bytes, left, top) => sharp(bytes).extract({ left, top, width: 1, height: 1 }).raw().toBuffer();

test('two surfaces preserve Bengali lettering, sizes, order, native density and separate production files', async () => {
    const src = uri(await square('#ff9933'));
    const result = await renderArtwork(template, [title, { ...illustration, src }]);
    assert.equal(result.fee, 16.1);
    assert.deepEqual(result.layers[0], { ...title, fontSha256: 'dcd42978094e584a849c84a51450eeac40c8826057d566ea6d4b9627a403a05a' });
    assert.equal(result.layers[1].original, 0);
    assert.equal(Object.hasOwn(result.layers[1], 'src'), false);
    assert.equal(result.files.length, 5);
    const production = result.files.filter(f => f.kind === 'production');
    assert.deepEqual(production.map(f => f.side), ['front', 'back']);
    for (const { bytes } of production) {
        const meta = await sharp(bytes).metadata();
        assert.deepEqual([meta.width, meta.height, meta.density, meta.hasAlpha], [600, 480, 120, true]);
        assert.equal((await at(bytes, 4, 4))[3], 0);
    }
    assert.deepEqual([...(await at(production[1].bytes, 300, 240))], [255, 153, 51, 255]);
    const second = await renderArtwork(template, [title]);
    assert.ok(production[0].bytes.equals(second.files[0].bytes));
    const serif = await renderArtwork(template, [{ ...title, font: template.fonts[1] }]);
    assert.equal(production[0].bytes.equals(serif.files[0].bytes), false);
});

test('mixed physical sizes retain millimetres, per-side DPI, sRGB and transparent production output', async () => {
    for (const [a,b] of [[[127,101.6,240],[127,101.6,72]],[[117,82.5,144],[94.5,120,300]]]) {
        const surfaces = [a,b].map(([widthMM,heightMM,dpi],i)=>({...template.surfaces[i],widthMM,heightMM,dpi}));
        const result = await renderArtwork({...template,surfaces}, [title, {...title,side:'back',text:'Garden 12'}]);
        for (const {id,widthMM,heightMM,dpi} of surfaces) {
            const surface = result.surfaces.find(s => s.id === id);
            assert.deepEqual([surface.widthMM,surface.heightMM,surface.dpi],[widthMM,heightMM,dpi]);
            const bytes = kind => result.files.find(f => f.side===id && f.kind===kind).bytes;
            const meta = await sharp(bytes('production')).metadata();
            assert.deepEqual([meta.width,meta.height,meta.density],[Math.round(widthMM*dpi/25.4),Math.round(heightMM*dpi/25.4),dpi]);
            assert.deepEqual([meta.space,meta.hasProfile,meta.hasAlpha,meta.orientation],['srgb',true,true,1]);
            const preview = await sharp(bytes('preview')).metadata();
            assert.ok(Math.max(preview.width,preview.height)<=320);
        }
    }
});

test('honors image orientation, rotation and stacking inside a transparent print rectangle', async () => {
    const image = await sharp({ create: { width: 120, height: 60, channels: 3, background: '#ff0000' } })
        .composite([{ input: await square('#00ff00').then(bytes => sharp(bytes).resize(60, 60).png().toBuffer()), left: 60, top: 0 }])
        .withMetadata({ orientation: 6 }).jpeg({ quality: 100 }).toBuffer();
    const src = 'data:image/jpeg;base64,' + image.toString('base64');
    const input = { ...illustration, src };
    const upright = await renderArtwork(template, [input]);
    assert.deepEqual([upright.files[0].width, upright.files[0].height], [60, 120]);
    assert.ok(upright.files[0].bytes.equals(image));
    assert.ok((await at(upright.files[1].bytes, 300, 170))[0] > 245);
    assert.ok((await at(upright.files[1].bytes, 300, 310))[1] > 245);
    const rotated = await renderArtwork(template, [{ ...input, rotation: 90 },
        { ...input, src: uri(await square('#0000ff')), w: .1, h: .1 }]);
    assert.equal(rotated.fee, 4.55);
    const print = rotated.files[2].bytes;
    assert.ok((await at(print, 220, 240))[1] > 245);
    assert.ok((await at(print, 380, 240))[0] > 245);
    assert.equal((await at(print, 300, 240))[2], 255);
});

test('invalid media, unsafe typefaces, placement and resolution fail before storage', async () => {
    const one = await sharp({ create: { width: 1, height: 1, channels: 4, background: 'red' } }).png().toBuffer();
    const valid = uri(await square('black'));
    const cases = [
        [template, { ...illustration, src: uri(Buffer.from('<svg/>')) }],
        [template, { ...illustration, src: valid.replace('png', 'webp') }],
        [template, { ...illustration, src: uri(one) }],
        [template, { ...illustration, src: uri(await square('transparent')) }],
        [{ ...template, textOnly: true }, { ...illustration, src: valid }],
        [{ ...template, maxKB: 0 }, { ...illustration, src: valid }],
        [template, { ...title, x: .2 }],
        [template, { ...title, x: NaN }],
        [template, { ...title, rotation: 70, x: .5, y: .15 }],
        [template, { ...title, font: '/unapproved.ttf' }],
        [template, { ...title, color: 'red' }],
        [template, { ...title, side: 'left sleeve' }],
        [template, { ...title, text: '\u0000' }],
        [{ ...template, surfaces: [{ ...front, widthMM: 400, heightMM: 400, dpi: 300 }] }, title]
    ];
    for (const [config, layer] of cases) await assert.rejects(renderArtwork(config, [layer]), { code: 'ARTWORK_INVALID' });
});

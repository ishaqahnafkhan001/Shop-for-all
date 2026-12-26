'use strict';

const sharp = require('sharp');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { parseTaka, toTaka } = require('@scaleup/storefront-theme/money');

const FONTS = new Map(['Noto Sans Bengali', 'Noto Serif Bengali'].map(family => [
    family, path.resolve(__dirname, '../../../../packages/storefront-theme/fonts', family.replaceAll(' ', '') + '.ttf')
]));
const fontVersions = new Map();
const clear = { r: 0, g: 0, b: 0, alpha: 0 };
const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const bad = message => { throw Object.assign(Error(message), { code: 'ARTWORK_INVALID' }); };
const inputLimits = { limitInputPixels: 16_000_000, failOn: 'warning' };
const escape = text => text.replaceAll('&', '&amp;').replaceAll('>', '&gt;').replaceAll('<', '&lt;');

// Reject non-raster formats before passing user bytes to a decoder.
async function decode(src) {
    const match = typeof src === 'string' && /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]{4,682668}={0,2})$/.exec(src);
    if (!match) bad('Choose one PNG, JPEG or WebP image within the upload limit.');
    const bytes = Buffer.from(match[2], 'base64');
    const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    const jpeg = bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
    const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    if (!({ png, jpeg, webp })[match[1]] || bytes.toString('base64') !== match[2]) {
        bad('The file does not match its image type.');
    }
    try {
        const image = sharp(bytes, inputLimits);
        const meta = await image.metadata();
        if (meta.format !== match[1] || (meta.pages || 1) !== 1) throw Error();
        const { data, info } = await image.autoOrient().png().toBuffer({ resolveWithObject: true });
        return { bytes, data, width: info.width, height: info.height, mime: 'image/' + meta.format };
    } catch {
        bad('Use a readable, single-frame image of at most 16 megapixels.');
    }
}

function position({ x, y, w, h, rotation }, { width, height }) {
    if (![x, y, w, h].every(n => within(n, 0, 1)) || !within(rotation, -180, 180) ||
        w * width < 2 || h * height < 2) bad('Check layer size, angle and placement.');
    const angle = rotation * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const projectedW = w * width * cos + h * height * sin;
    const projectedH = w * width * sin + h * height * cos;
    if (projectedW / 2 > Math.min(x, 1 - x) * width + 1e-6 ||
        projectedH / 2 > Math.min(y, 1 - y) * height + 1e-6) {
        bad('Move the entire rotated layer inside the outlined print area.');
    }
    return { width: Math.round(w * width), height: Math.round(h * height) };
}

async function textImage({ text, font, color }, template, box) {
    if (!FONTS.has(font) || !template.fonts.includes(font) || !/^#[a-fA-F0-9]{6}$/.test(color) ||
        !template.colors.includes(color)) bad('Choose an approved font and ink color.');
    if (typeof text !== 'string' || !text.trim() || text.length > 100 ||
        !/^[\u0020-\u007e\u0964\u0965\u0980-\u09ff\u200c\u200d\u2010-\u201f]+$/u.test(text)) {
        bad('Use one line of Bengali or English text, up to 100 characters.');
    }
    // Pango/HarfBuzz shapes the entire line before scaling. No user-supplied
    // markup, remote fonts, SVG, HTML or linked resources enter the renderer.
    // Read the actual file before rendering so missing fonts block production.
    if (!fontVersions.has(font)) {
        fontVersions.set(font, createHash('sha256').update(readFileSync(FONTS.get(font))).digest('hex'));
    }
    return sharp({ text: {
        text: '<span foreground="' + color + '">' + escape(text) + '</span>',
        ...box, font: font + ' 100', fontfile: FONTS.get(font), rgba: true, wrap: 'none'
    } }).png().toBuffer();
}

function surfaceSpec(surface) {
    const { id, name, x, y, w, h, widthMM, heightMM, dpi, fee } = surface;
    const width = Math.round(widthMM * dpi / 25.4);
    const height = Math.round(heightMM * dpi / 25.4);
    if (![x, y, w, h].every(v => within(v, 0, 1)) || w === 0 || h === 0 || x + w > 1.000001 || y + h > 1.000001 ||
        !within(widthMM, 5, 400) || !within(heightMM, 5, 400) || !Number.isInteger(dpi) || !within(dpi, 72, 300) ||
        width * height > inputLimits.limitInputPixels || !within(fee, 0, 100000)) {
        bad('This surface has invalid dimensions, resolution or fees. Contact the shop.');
    }
    return { id, name, x, y, w, h, widthMM, heightMM, dpi, fee, width, height };
}

// Inspect the encoded export itself. A successful compositor call alone does
// not establish that the resulting file matches the approved print settings.
async function checkExport(bytes, { width, height, dpi }) {
    if (bytes.length > 12 * 1024 * 1024) bad('The print file is too large to store. Simplify this design.');
    const png = sharp(bytes, inputLimits);
    const meta = await png.metadata();
    if (meta.format !== 'png' || meta.width !== width || meta.height !== height || meta.density !== dpi ||
        meta.space !== 'srgb' || !meta.hasProfile || !meta.hasAlpha || meta.channels !== 4 || (meta.orientation ?? 1) !== 1) {
        bad('The print file failed its size, orientation or color check. Keep your draft and contact this shop.');
    }
    const alpha = await png.stats();
    if (alpha.channels[3].max < 8) bad('This surface has no visible artwork.');
}

async function renderArtwork(template, layers) {
    if (!Array.isArray(layers) || !layers.length || layers.length > 12) bad('Add between one and twelve layers.');
    const surfaces = template.surfaces.filter(s => layers.some(l => l?.side === s.id)).map(surfaceSpec);
    if (!surfaces.length || surfaces.length > 2 || layers.some(l => !surfaces.some(s => s.id === l?.side))) {
        bad('Choose a configured print surface.');
    }
    const fee = toTaka(surfaces.reduce((total, s) => total + parseTaka(s.fee), 0));
    const files = [], clean = [];
    const overlays = new Map(surfaces.map(s => [s.id, []]));
    let imageCount = 0, bytesUsed = 0, pixelCount = 0;
    for (const layer of layers) {
        const { side, x, y, w, h, rotation, type } = layer;
        const surface = surfaces.find(s => s.id === side);
        const box = position(layer, surface);
        const saved = { side, x, y, w, h, rotation, type };
        pixelCount += box.width * box.height;
        if (pixelCount > 36_000_000) bad('Reduce the number or size of the largest layers.');
        let source;
        if (type === 'text') {
            source = await textImage(layer, template, box);
            Object.assign(saved, { text: layer.text, font: layer.font, fontSha256: fontVersions.get(layer.font), color: layer.color });
        } else if (type === 'image') {
            if (template.textOnly) bad('This product accepts text only.');
            if (++imageCount > 2) bad('A design supports up to two images.');
            const image = await decode(layer.src);
            bytesUsed += image.bytes.length;
            if (!within(template.maxKB, 1, 500) || bytesUsed > template.maxKB * 1024) bad('The combined images exceed the upload limit.');
            const effectiveDpi = Math.max(image.width / box.width, image.height / box.height) * surface.dpi;
            if (!Number.isFinite(template.minDpi) || effectiveDpi < template.minDpi) {
                bad('Upload a higher resolution image or reduce the printed size.');
            }
            source = image.data;
            saved.original = files.length;
            files.push({ kind: 'original', side, mime: image.mime, width: image.width, height: image.height, bytes: image.bytes });
        } else bad('Choose text or a supported image.');
        clean.push(saved);

        const fitted = await sharp(source).ensureAlpha().resize({ ...box, fit: 'contain', background: clear }).png().toBuffer();
        const { data, info } = await sharp(fitted).rotate(rotation, { background: clear }).png().toBuffer({ resolveWithObject: true });
        const left = Math.round(surface.width * x - info.width / 2);
        const top = Math.round(surface.height * y - info.height / 2);
        if (left < 0 || top < 0 || left + info.width > surface.width || top + info.height > surface.height) {
            bad('Leave a small margin around the rotated layer.');
        }
        overlays.get(side).push({ input: data, left, top });
    }
    for (const { id: side, width, height, dpi } of surfaces) {
        const bytes = await sharp({ create: { width, height, channels: 4, background: clear } })
            .composite(overlays.get(side)).withMetadata({ density: dpi }).png().toBuffer();
        await checkExport(bytes, {width,height,dpi});
        const thumb = await sharp(bytes).resize(320, 320, { fit: 'inside', withoutEnlargement: true })
            .png({ palette: true }).toBuffer({ resolveWithObject: true });
        files.push({ kind: 'production', side, mime: 'image/png', width, height, bytes },
            { kind: 'preview', side, mime: 'image/png', width: thumb.info.width, height: thumb.info.height, bytes: thumb.data });
    }
    return { surfaces, layers: clean, files, fee };
}

module.exports = { renderArtwork };

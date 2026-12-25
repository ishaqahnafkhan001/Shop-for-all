export const cropRatios = {
    desktop: ['Desktop · 16:9', 16 / 9],
    mobile: ['Phone · 4:5', 4 / 5],
    square: ['Square · 1:1', 1],
    wide: ['Wide · 3:1', 3],
    original: ['Original proportions', 0]
};

const percent = n => Math.min(100, Math.max(0, n));

// Coordinates are in original image pixels. Use the same box for the preview,
// pointer movement and exported image so resizing the editor never changes it.
export function cropBox({ width, height }, { ratio, zoom, x, y }) {
    const aspect = cropRatios[ratio][1] || width / height;
    const w = Math.min(width, height * aspect) / zoom;
    const h = Math.min(height, width / aspect) / zoom;
    return { left: (width - w) * percent(x) / 100, top: (height - h) * percent(y) / 100, w, h };
}

export function dragCrop(position, { width, height }, box, dx, dy) {
    return {
        ...position,
        x: width > box.w ? percent(position.x - dx * box.w * 100 / (width - box.w)) : position.x,
        y: height > box.h ? percent(position.y - dy * box.h * 100 / (height - box.h)) : position.y
    };
}

export function cropDimensions({ w, h }, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export async function exportCrop(image, box, maxSide, name) {
    const canvas = document.createElement('canvas');
    const { width, height } = cropDimensions(box, maxSide);
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(image, box.left, box.top, box.w, box.h, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.92));
    if (!blob) throw new Error('The browser could not export this image.');
    const base = (name || 'storefront').replace(/\.[^.]+$/, '').slice(0, 100);
    return new File([blob], base + '-crop.' + (blob.type === 'image/png' ? 'png' : 'webp'), { type: blob.type });
}

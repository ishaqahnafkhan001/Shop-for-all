import { useLayoutEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { BuilderButton, inputClass } from '../builderUi.jsx';
import { cropBox, cropDimensions, cropRatios, dragCrop, exportCrop } from './imageCrop.js';

function CoverPreview({ source, box, width, height, label }) {
    const canvas = useRef(null);
    useLayoutEffect(() => {
        const scale = Math.max(width / box.w, height / box.h);
        const w = width / scale;
        const h = height / scale;
        const ctx = canvas.current.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(source.current, box.left + (box.w - w) / 2, box.top + (box.h - h) / 2, w, h, 0, 0, width, height);
    }, [source, box, width, height]);
    return <div className="min-w-0">
        <canvas ref={canvas} width={width} height={height} aria-label={label + ' preview'} className="w-full rounded-md bg-slate-100" />
        <span className="mt-1 block text-center text-xs font-medium text-slate-600">{label}</span>
    </div>;
}

export default function CropEditor({ source, preset, target, saving, setSaving, onSave, onBack }) {
    const image = useRef(null);
    const drag = useRef(null);
    const [size, setSize] = useState(null);
    const [error, setError] = useState('');
    const initial = { ratio: preset, zoom: 1, x: 50, y: 50 };
    const [position, setPosition] = useState(initial);
    const box = size && cropBox(size, position);
    const maxSide = target ? 1200 : 2000;
    const output = box && cropDimensions(box, maxSide);

    const save = async () => {
        setSaving(true);
        setError('');
        try {
            const file = await exportCrop(image.current, box, maxSide, source.name);
            if (file.size > (target ? 2 : 10) * 1024 ** 2) {
                setError('The cropped image is too large. Zoom in or choose a smaller file.');
            } else if (!await onSave(file)) {
                setError('The upload failed. Check your connection and try again.');
            }
        } catch {
            setError('Unable to save this image. Open the original file from your device and try again.');
        } finally {
            setSaving(false);
        }
    };

    const range = (key, title, disabled, min = 0, max = 100, step = 1) =>
        <label className="block text-sm font-semibold text-slate-700">
            {title} <span className="float-right font-normal">{Math.round(position[key] * (key === 'zoom' ? 100 : 1))}%</span>
            <input type="range" aria-label={title} min={min} max={max} step={step} value={position[key]}
                disabled={disabled} className="block h-7 w-full accent-indigo-600"
                onChange={event => setPosition({ ...position, [key]: Number(event.target.value) })} />
        </label>;

    return <>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem]">
                <div className="min-w-0 space-y-2">
                    <div className="grid min-h-24 place-items-center rounded-xl bg-slate-900 p-3">
                        <div className="relative cursor-grab touch-none select-none overflow-hidden bg-white active:cursor-grabbing"
                            style={box ? { width: 'min(100%, ' + 38 * box.w / box.h + 'dvh)', aspectRatio: box.w / box.h } : {}}
                            onPointerDown={event => {
                                if (!box || saving || !event.isPrimary || event.button !== 0) return;
                                event.currentTarget.setPointerCapture(event.pointerId);
                                drag.current = { x: event.clientX, y: event.clientY, position };
                            }}
                            onLostPointerCapture={() => { drag.current = null; }}
                            onPointerMove={event => {
                                if (!drag.current || saving || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                                const { x, y, position: start } = drag.current;
                                setPosition(dragCrop(start, size, box,
                                    (event.clientX - x) / event.currentTarget.clientWidth,
                                    (event.clientY - y) / event.currentTarget.clientHeight));
                            }}>
                            <img ref={image} src={source.url} alt="Crop area" draggable={false} crossOrigin="anonymous" referrerPolicy="no-referrer"
                                className="pointer-events-none absolute max-w-none"
                                style={box ? { width: 100 * size.width / box.w + '%', height: 100 * size.height / box.h + '%',
                                    left: -100 * box.left / box.w + '%', top: -100 * box.top / box.h + '%' } : {}}
                                onLoad={event => {
                                    const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
                                    if (width && height) setSize({ width, height });
                                    else setError('No image dimensions were found. Try a different image.');
                                }}
                                onError={() => setError('This image cannot be opened for editing. Choose a file from your device instead.')} />
                        </div>
                        {!size && !error && <p className="text-xs text-white" role="status">Loading image…</p>}
                    </div>
                    {output && <p className="text-xs text-slate-600">Drag to reposition or use the sliders. Output {output.width} × {output.height} px.</p>}
                    {box && <div className="grid grid-cols-[20fr_9fr] items-center gap-3">
                        <CoverPreview source={image} box={box} width={320} height={180} label="Desktop" />
                        <CoverPreview source={image} box={box} width={144} height={180} label="Phone" />
                    </div>}
                </div>
                <fieldset disabled={saving || !box} className="min-w-0 space-y-3">
                    <label className="block text-sm font-semibold">Crop shape
                        <select className={inputClass + ' mt-1'} value={position.ratio}
                            onChange={event => setPosition({ ...position, ratio: event.target.value })}>
                            {Object.entries(cropRatios).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
                        </select>
                    </label>
                    {range('zoom', 'Zoom', false, 1, 4, 0.01)}
                    {range('x', 'Horizontal position', box?.w === size?.width)}
                    {range('y', 'Vertical position', box?.h === size?.height)}
                    <BuilderButton variant="secondary" onClick={() => setPosition(initial)}><RotateCcw size={15} /> Reset crop</BuilderButton>
                    <p className="text-xs leading-5 text-slate-600">The previews show a centered crop for each screen. Check the actual fit in Live preview. Saving creates a separate image and keeps the original unchanged.</p>
                </fieldset>
            </div>
            {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
            <BuilderButton variant="secondary" disabled={saving} onClick={onBack}>Back</BuilderButton>
            <BuilderButton disabled={saving || !box} onClick={save}>{saving ? 'Uploading…' : 'Save cropped copy'}</BuilderButton>
        </div>
    </>;
}

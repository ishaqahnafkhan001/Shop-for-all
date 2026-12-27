import { getThemeCapabilities, HERO_TEXT_LIMITS, isStudio } from '@scaleup/storefront-theme';
import { ChevronDown, ChevronUp, EyeOff, Image, Plus, Trash2, Upload } from 'lucide-react';
import { MediaTools } from '../media/MediaTools.jsx';
import { useState } from 'react';
import { useNarrowBuilder } from '../hooks/useNarrowBuilder.js';
import { BuilderButton, BuilderInput, BuilderSelect, BuilderTextarea, BuilderToggle, SettingsGroup } from '../builderUi.jsx';
import { LinkPicker } from './LinkPicker.jsx';
import { heroVariantOptions } from '../storeBuilderConstants.jsx';
import { HERO_SLIDE_LIMIT, getBuilderHeroSlides } from '../storeBuilderThemeUtils.js';

export function HeroEditor({ focusPath, ...props }) {
    const start = Number(focusPath?.match(/^hero\.bannerSlides\.(\d+)\./)?.[1] || 0);
    return <SlideEditor key={focusPath || 'hero'} start={start} focusPath={focusPath} {...props} />;
}

// Field search and validation can open a non-default slide or panel directly.
function modeForPath(path = '') {
    if (path === 'hero.hidden') return 'more';
    if (/^hero\.(variant|height|overlayOpacity)$/.test(path)) return 'style';
    if (/(Image|FocalPoint)\b/.test(path)) return 'image';
    if (/\.(enabled|badgeText|discountText|secondaryCtaText|secondaryCtaLink)$/.test(path)) return 'more';
    return 'content';
}

function SlideEditor({ start, focusPath, heroSelection, theme, uploadingThemeImage, setThemeGroup, addHeroSlide, updateHeroSlide, moveHeroSlide, removeHeroSlide, handleThemeImageUpload, capabilities = getThemeCapabilities(theme) }) {
    const mobile = useNarrowBuilder();
    const canStyle = !['nordic-living', 'single-product'].includes(theme.presentationVariant);
    const [panel, setPanel] = useState(() => modeForPath(focusPath));
    const mode = panel === 'style' && !canStyle ? 'content' : panel;
    const overview = !mobile && mode === 'content';
    const heroSlides = getBuilderHeroSlides(theme.hero);
    const hasImage = heroSlides.some(item => item.desktopImage || item.mobileImage);
    const selectedSlideId = heroSelection?.id || heroSlides[start]?.id;
    const matchedIndex = heroSlides.findIndex(item => item.id === selectedSlideId);
    const selectedIndex = matchedIndex >= 0 ? matchedIndex : 0;
    const slide = heroSlides[selectedIndex];

    const path = key => `hero.bannerSlides.${selectedIndex}.${key}`;
    const textProps = (key, label) => {
        const value = slide[key] || '';
        const maxLength = HERO_TEXT_LIMITS[key];
        return {
            label: <>{label}<span aria-hidden="true" className="float-right text-xs font-normal text-slate-500">{value.length}/{maxLength}</span></>,
            'data-field-path': path(key), value, maxLength,
            help: value.length >= maxLength ? `Character limit reached (${maxLength}).` : undefined,
            onChange: event => updateHeroSlide(selectedIndex, key, event.target.value)
        };
    };
    const selectNewSlide = () => {
        const id = addHeroSlide();
        if (id) {
            heroSelection.select(id);
            setPanel('content');
        }
    };

    const deleteSelectedSlide = () => {
        const nextSlide = heroSlides[selectedIndex + 1] || heroSlides[selectedIndex - 1];
        if (!nextSlide) return;
        heroSelection.select(nextSlide.id);
        removeHeroSlide(selectedIndex);
    };

    const imageProps = { slide, path, index: selectedIndex, uploading: uploadingThemeImage, upload: handleThemeImageUpload, update: updateHeroSlide };
    const mobileImage = theme.presentationVariant !== 'nordic-living' &&
        <BannerImage keyName="mobileImage" label="Mobile image" {...imageProps} />;
    const styleFields = <>
        {!isStudio(theme.presentationVariant) && <BuilderSelect
            label="Hero layout" data-field-path="hero.variant"
            value={theme.hero?.variant || 'fullBleed'}
            onChange={event => setThemeGroup('hero', 'variant', event.target.value)}
            disabled={!capabilities.hero.merchantSelectable}
            help={capabilities.hero.merchantSelectable ? 'All layouts keep the same slides, text, and buttons.' : capabilities.hero.reason}
        >
            {heroVariantOptions.filter(option => capabilities.hero.allowed.includes(option.value)).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </BuilderSelect>}
        <BuilderSelect label="Hero height" data-field-path="hero.height" value={theme.hero?.height || 'Medium'} onChange={event => setThemeGroup('hero', 'height', event.target.value)}
            disabled={!hasImage} help={hasImage ? 'Sets the minimum height for slides with an image.' : 'Add a slide image to adjust the height and overlay.'}>
            <option>Compact</option><option>Medium</option><option>Tall</option>
        </BuilderSelect>
        <BuilderInput
            label="Image overlay" data-field-path="hero.overlayOpacity"
            disabled={!hasImage}
            type="number"
            min="0"
            max="80"
            value={theme.hero?.overlayOpacity ?? 25}
            onChange={event => setThemeGroup('hero', 'overlayOpacity', Math.min(80, Math.max(0, Number(event.target.value) || 0)))}
            help="Shades images without fading text or buttons. Full Bleed and Centered use a gradient for readability. Use 0 for no overlay."
        />
    </>;
    const moreFields = <>
        <BuilderToggle
            label="Show main banner" data-field-path="hero.hidden"
            checked={!theme.hero?.hidden}
            help={theme.presentationVariant === 'forma'
                ? 'The banner contains the print editor. Keep it visible when any product requires a design.'
                : 'Controls the whole banner, including every slide.'}
            onChange={event => setThemeGroup('hero', 'hidden', !event.target.checked)}
        />
        <BuilderToggle
            label="Show this slide" data-field-path={path('enabled')}
            help="Hidden slides remain in the draft but do not appear in the carousel."
            checked={slide.enabled !== false}
            onChange={event => updateHeroSlide(selectedIndex, 'enabled', event.target.checked)}
        />
        {overview && mobileImage}
        <BuilderInput {...textProps('badgeText', 'Badge text')} />
        <BuilderInput {...textProps('discountText', 'Offer text')} />
        {theme.presentationVariant !== 'single-product' && <>
            <BuilderInput {...textProps('secondaryCtaText', 'Secondary button text')} />
            <LinkPicker label="Secondary button link" path={path('secondaryCtaLink')} value={slide.secondaryCtaLink || ''} onChange={url => updateHeroSlide(selectedIndex, 'secondaryCtaLink', url)} optional />
        </>}
    </>;
    const tools = [
        ['content', mobile ? 'Text' : 'Content'], ['image', 'Image'],
        ...(canStyle ? [['style', 'Style']] : []), ['more', 'More']
    ];
    const showSlidePicker = !mobile || heroSlides.length > 1 || mode === 'more';

    return (
        <div className="space-y-3">
            <div role="group" aria-label="Banner settings" className="sb-banner-tools">
                {tools.map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={mode === key} onClick={() => setPanel(key)}>
                        {label}
                    </button>
                ))}
            </div>
            {(theme.hero?.hidden || slide.enabled === false) && mode !== 'more' && (
                <button type="button" className="min-h-11 w-full rounded-lg bg-amber-50 px-3 py-2 text-left text-sm text-amber-950"
                    onClick={() => setPanel('more')}>{theme.hero?.hidden ? 'This banner is hidden.' : 'This slide is hidden.'} Review visibility</button>
            )}

            {showSlidePicker && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div role="tablist" aria-label="Hero slides" className="flex min-w-0 flex-wrap gap-1.5">
                        {heroSlides.map((item, index) => {
                            const thumb = item.desktopImage || item.mobileImage;
                            const name = `Slide ${index + 1} · ${item.title || 'Untitled slide'}${item.enabled === false ? ' (hidden)' : ''}`;
                            return (
                                <button key={item.id || index} type="button" role="tab" aria-selected={index === selectedIndex}
                                    aria-label={name} title={name} onClick={() => heroSelection.select(item.id)}
                                    className="relative grid h-11 w-12 place-items-center overflow-hidden rounded-lg border border-(--sb-line) bg-slate-50 text-slate-600 aria-selected:border-(--sb-brand) aria-selected:ring-1 aria-selected:ring-(--sb-brand)">
                                    {thumb ? <img src={thumb} alt="" className="absolute inset-0 size-full object-cover" /> : <Image size={17} />}
                                    <span className="absolute bottom-0 right-0 flex items-center gap-1 rounded-tl-md bg-white/95 px-1 text-[10px] font-semibold text-(--sb-ink)">
                                        {item.enabled === false && <EyeOff size={12} />} {index + 1}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <BuilderButton variant="secondary" onClick={selectNewSlide} disabled={heroSlides.length >= HERO_SLIDE_LIMIT}>
                        <Plus size={15} /> Add slide
                    </BuilderButton>
                </div>
            )}

            {(mode === 'more' || (overview && heroSlides.length > 1)) &&
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">Slide {selectedIndex + 1} of {heroSlides.length}</span>
                    <div className="flex gap-1">
                        <button type="button" aria-label="Move slide up" title="Move up" onClick={() => moveHeroSlide(selectedIndex, -1)} disabled={selectedIndex === 0} className="min-h-11 min-w-11 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-30"><ChevronUp className="mx-auto" size={15} /></button>
                        <button type="button" aria-label="Move slide down" title="Move down" onClick={() => moveHeroSlide(selectedIndex, 1)} disabled={selectedIndex === heroSlides.length - 1} className="min-h-11 min-w-11 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-30"><ChevronDown className="mx-auto" size={15} /></button>
                        <button type="button" aria-label="Delete slide" title="Delete slide" onClick={deleteSelectedSlide} disabled={heroSlides.length === 1} className="min-h-11 min-w-11 rounded-lg border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50 disabled:opacity-30"><Trash2 className="mx-auto" size={15} /></button>
                    </div>
                </div>}

            {mode === 'more' && heroSlides.length === 1 && (
                <p className="text-sm text-slate-600">Keep one slide. Turn off “Show main banner” to hide it without losing your content.</p>
            )}
            {mode === 'content' && <>
                <BuilderInput {...textProps('title', 'Headline')} />
                <BuilderTextarea {...textProps('subtitle', 'Subtitle')} rows={2} />
                {theme.presentationVariant !== 'single-product' && <>
                    <BuilderInput {...textProps('primaryCtaText', 'Primary button text')} />
                    <LinkPicker label="Primary button link" path={path('primaryCtaLink')} value={slide.primaryCtaLink || ''} onChange={url => updateHeroSlide(selectedIndex, 'primaryCtaLink', url)} optional />
                </>}
            </>}

            {(overview || mode === 'image') && <BannerImage keyName="desktopImage" label="Banner image" {...imageProps} />}
            {mode === 'image' && mobileImage}
            {(overview || mode === 'image') && canStyle && (slide.desktopImage || slide.mobileImage) && <details className="rounded-lg border border-slate-200 bg-white">
                <summary className="cursor-pointer px-3 py-3 text-sm font-black text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500">Advanced image positioning</summary>
                <div className="grid gap-3 border-t border-slate-200 p-3 sm:grid-cols-2">
                    {[['desktopFocalPoint', 'Desktop'], ['mobileFocalPoint', 'Mobile']].map(([pointKey, label]) => (
                        <div key={pointKey} className="rounded-lg bg-slate-50 p-3">
                            <p className="text-xs font-bold text-slate-700">{label} focus</p>
                            <label className="mt-2 block text-[11px] font-semibold text-slate-500">Horizontal: {slide[pointKey]?.x ?? 50}%</label>
                            <input type="range" data-field-path={path(pointKey + '.x')} aria-label={label + ' horizontal focus'} min="0" max="100" value={slide[pointKey]?.x ?? 50} onChange={event => updateHeroSlide(selectedIndex, pointKey, { ...(slide[pointKey] || {}), x: Number(event.target.value) })} className="w-full accent-indigo-600" />
                            <label className="mt-2 block text-[11px] font-semibold text-slate-500">Vertical: {slide[pointKey]?.y ?? 50}%</label>
                            <input type="range" data-field-path={path(pointKey + '.y')} aria-label={label + ' vertical focus'} min="0" max="100" value={slide[pointKey]?.y ?? 50} onChange={event => updateHeroSlide(selectedIndex, pointKey, { ...(slide[pointKey] || {}), y: Number(event.target.value) })} className="w-full accent-indigo-600" />
                        </div>
                    ))}
                </div>
            </details>}

            {overview && canStyle && <SettingsGroup title="Appearance" hint="Layout, height and shading for every slide">{styleFields}</SettingsGroup>}
            {overview && <SettingsGroup title="Advanced settings" hint="Visibility, mobile image, offer and second button">{moreFields}</SettingsGroup>}
            {mode === 'style' && styleFields}
            {mode === 'more' && moreFields}
        </div>
    );
}

function BannerImage({ keyName, label, slide, path, index, uploading, upload, update }) {
    return (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-800">{label}</p>
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-indigo-300 focus-within:ring-2 focus-within:ring-indigo-500">
                    <Upload size={14} />{uploading ? 'Uploading…' : slide[keyName] ? 'Replace image' : 'Upload image'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
                        aria-label={`Upload ${label.toLowerCase()}`} disabled={uploading}
                        onChange={event => upload(event, url => update(index, keyName, url), { slideId: slide.id, key: keyName })} />
                </label>
            </div>
            {slide[keyName] && <img src={slide[keyName]} alt="" className="h-28 w-full rounded-lg object-cover" />}
            <MediaTools label={label} value={slide[keyName] || slide.desktopImage} preset={keyName === 'mobileImage' ? 'mobile' : 'desktop'}
                onChoose={url => update(index, keyName, url)} />
            {keyName === 'mobileImage' && <p className="text-xs text-slate-500">Leave empty to use the main image on phones.</p>}
            <details>
                <summary className="cursor-pointer content-center text-xs font-semibold text-(--sb-brand)">Paste or edit image URL</summary>
                <div className="mt-2">
                    <BuilderInput label={keyName === 'desktopImage' ? 'Desktop image' : 'Mobile image'} value={slide[keyName] || ''}
                        data-field-path={path(keyName)} onChange={event => update(index, keyName, event.target.value)} placeholder="https://..." />
                </div>
            </details>
        </div>
    );
}

export default HeroEditor;

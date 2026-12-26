import { getThemeCapabilities, isStudio } from '@scaleup/storefront-theme';
import { ChevronDown, ChevronUp, Image, LayoutTemplate, Plus, Trash2, Upload } from 'lucide-react';
import { MediaTools } from '../media/MediaTools.jsx';
import { useState } from 'react';
import { BuilderButton, BuilderCard, BuilderInput, BuilderSelect, BuilderTextarea, BuilderToggle, SettingsGroup } from '../builderUi.jsx';
import { LinkPicker } from './LinkPicker.jsx';
import { heroVariantOptions } from '../storeBuilderConstants.jsx';
import { HERO_SLIDE_LIMIT, getBuilderHeroSlides } from '../storeBuilderThemeUtils.js';

export function HeroEditor({ focusPath, ...props }) {
    const start = Number(focusPath?.match(/^hero\.bannerSlides\.(\d+)\./)?.[1] || 0);
    return <SlideEditor key={focusPath || 'hero'} start={start} {...props} />;
}

function SlideEditor({ start, theme, uploadingThemeImage, setThemeGroup, addHeroSlide, updateHeroSlide, moveHeroSlide, removeHeroSlide, handleThemeImageUpload, capabilities = getThemeCapabilities(theme) }) {
    const heroSlides = getBuilderHeroSlides(theme.hero);
    const hasImage = heroSlides.some(item => item.desktopImage || item.mobileImage);
    const [selectedSlideId, setSelectedSlideId] = useState(heroSlides[start]?.id || 'slide-0');
    const matchedIndex = heroSlides.findIndex((item, index) => String(item.id || `slide-${index}`) === String(selectedSlideId));
    const selectedIndex = matchedIndex >= 0 ? matchedIndex : 0;
    const slide = heroSlides[selectedIndex];

    const path = key => `hero.bannerSlides.${selectedIndex}.${key}`;
    const selectNewSlide = () => {
        const id = addHeroSlide();
        if (id) setSelectedSlideId(id);
    };

    const deleteSelectedSlide = () => {
        const nextSlide = heroSlides[selectedIndex + 1] || heroSlides[selectedIndex - 1];
        setSelectedSlideId(nextSlide?.id || 'slide-0');
        removeHeroSlide(selectedIndex);
    };

    return (
        <div className="space-y-4">
            <BuilderCard
                title="Main banner"
                description="Choose a slide to update its message, image and link."
                icon={LayoutTemplate}
                actions={<BuilderButton type="button" variant="secondary" onClick={selectNewSlide} disabled={heroSlides.length >= HERO_SLIDE_LIMIT}><Plus size={16} /> Add slide</BuilderButton>}
            >
                <div className="space-y-2" role="tablist" aria-label="Hero slides">
                    {heroSlides.map((item, index) => {
                        const active = index === selectedIndex;
                        const previewImage = item.desktopImage || item.mobileImage;
                        return (
                            <button
                                key={item.id || index}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setSelectedSlideId(item.id || `slide-${index}`)}
                                className={`flex min-h-14 w-full items-center gap-3 rounded-lg border p-2 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${active ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                            >
                                <span className="flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100">
                                    {previewImage ? <img src={previewImage} alt="" className="h-full w-full object-cover" /> : <Image size={18} className="text-slate-300" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-xs font-black uppercase tracking-wide text-slate-400">Slide {index + 1}</span>
                                    <span className="mt-0.5 block truncate text-sm font-bold text-slate-900">{item.title || 'Untitled slide'}</span>
                                </span>
                                {item.enabled === false && <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black uppercase text-slate-500">Hidden</span>}
                            </button>
                        );
                    })}
                </div>
            </BuilderCard>

            {slide && (
                <BuilderCard
                    title={`Slide ${selectedIndex + 1}`}
                    description="Changes appear immediately in the storefront preview."
                    actions={(
                        <div className="flex items-center gap-1">
                            <button type="button" aria-label="Move slide up" title="Move up" onClick={() => moveHeroSlide(selectedIndex, -1)} disabled={selectedIndex === 0} className="min-h-10 min-w-10 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-30"><ChevronUp className="mx-auto" size={15} /></button>
                            <button type="button" aria-label="Move slide down" title="Move down" onClick={() => moveHeroSlide(selectedIndex, 1)} disabled={selectedIndex === heroSlides.length - 1} className="min-h-10 min-w-10 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-30"><ChevronDown className="mx-auto" size={15} /></button>
                            <button type="button" aria-label="Delete slide" title="Delete slide" onClick={deleteSelectedSlide} className="min-h-10 min-w-10 rounded-lg border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50"><Trash2 className="mx-auto" size={15} /></button>
                        </div>
                    )}
                >
                    <BuilderInput label="Headline" data-field-path={path('title')} value={slide.title || ''} onChange={event => updateHeroSlide(selectedIndex, 'title', event.target.value)} />
                    <BuilderTextarea label="Subtitle" data-field-path={path('subtitle')} value={slide.subtitle || ''} onChange={event => updateHeroSlide(selectedIndex, 'subtitle', event.target.value)} />
                    <BannerImage keyName="desktopImage" label="Banner image" slide={slide} path={path} index={selectedIndex}
                        uploading={uploadingThemeImage} upload={handleThemeImageUpload} update={updateHeroSlide} />
                    {theme.presentationVariant!=='single-product' && <><BuilderInput label="Primary button text" data-field-path={path('primaryCtaText')} value={slide.primaryCtaText || ''} onChange={event => updateHeroSlide(selectedIndex, 'primaryCtaText', event.target.value)} />
                    <LinkPicker label="Primary button link" path={path('primaryCtaLink')} value={slide.primaryCtaLink || ''} onChange={url => updateHeroSlide(selectedIndex, 'primaryCtaLink', url)} optional /></>}

                    {!['nordic-living','single-product'].includes(theme.presentationVariant) && <SettingsGroup title="Appearance" hint="Layout, height and shading for every slide">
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
                    </SettingsGroup>}

                    <SettingsGroup title="Advanced settings" hint="Visibility, mobile image, offer and second button">
                        <BuilderToggle
                            label="Show this slide" data-field-path={path('enabled')}
                            help="Hidden slides remain in the draft but do not appear in the carousel."
                            checked={slide.enabled !== false}
                            onChange={event => updateHeroSlide(selectedIndex, 'enabled', event.target.checked)}
                        />
                        {theme.presentationVariant!=='nordic-living' && <BannerImage keyName="mobileImage" label="Mobile image" slide={slide} path={path} index={selectedIndex}
                            uploading={uploadingThemeImage} upload={handleThemeImageUpload} update={updateHeroSlide} />}
                        <BuilderInput label="Badge text" data-field-path={path('badgeText')} value={slide.badgeText || ''} onChange={event => updateHeroSlide(selectedIndex, 'badgeText', event.target.value)} />
                        <BuilderInput label="Offer text" data-field-path={path('discountText')} value={slide.discountText || ''} onChange={event => updateHeroSlide(selectedIndex, 'discountText', event.target.value)} />
                        {theme.presentationVariant!=='single-product' && <><BuilderInput label="Secondary button text" data-field-path={path('secondaryCtaText')} value={slide.secondaryCtaText || ''} onChange={event => updateHeroSlide(selectedIndex, 'secondaryCtaText', event.target.value)} />
                        <LinkPicker label="Secondary button link" path={path('secondaryCtaLink')} value={slide.secondaryCtaLink || ''} onChange={url => updateHeroSlide(selectedIndex, 'secondaryCtaLink', url)} optional /></>}
                    </SettingsGroup>

                    {!['nordic-living','single-product'].includes(theme.presentationVariant) && (slide.desktopImage || slide.mobileImage) && <details className="rounded-lg border border-slate-200 bg-white">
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
                </BuilderCard>
            )}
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
                        onChange={event => upload(event, url => update(index, keyName, url), slide[keyName])} />
                </label>
            </div>
            {slide[keyName] && <img src={slide[keyName]} alt="" className="h-28 w-full rounded-lg object-cover" />}
            <MediaTools label={label} value={slide[keyName] || slide.desktopImage} preset={keyName === 'mobileImage' ? 'mobile' : 'desktop'}
                onChoose={url => update(index, keyName, url)} />
            {keyName === 'mobileImage' && <p className="text-xs text-slate-500">Leave empty to use the main image on phones.</p>}
            <details>
                <summary className="cursor-pointer text-xs font-semibold text-indigo-700">Paste or edit image URL</summary>
                <div className="mt-2">
                    <BuilderInput label={keyName === 'desktopImage' ? 'Desktop image' : 'Mobile image'} value={slide[keyName] || ''}
                        data-field-path={path(keyName)} onChange={event => update(index, keyName, event.target.value)} placeholder="https://..." />
                </div>
            </details>
        </div>
    );
}

export default HeroEditor;

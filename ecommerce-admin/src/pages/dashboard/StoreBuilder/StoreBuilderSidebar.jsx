import { getThemeCapabilities, getThemeEditorRestriction } from '@scaleup/storefront-theme';
import { useMemo, useRef, useState } from 'react';
import {
    AlertCircle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Ellipsis, Eye, EyeOff,
    GripVertical, Image, Layers, LayoutGrid, LockKeyhole, Palette, PanelBottom, PanelTop,
    Plus, Search, Sparkles, Trash2, X
} from 'lucide-react';
import {
    builderSectionItems,
    getSectionSelectionId,
    isHomepageSectionLocked,
    seoStatusItem,
    themeSettingItems
} from './storeBuilderConstants.jsx';
import { useSectionReordering } from './hooks/useSectionReordering.js';
import './StoreBuilderSidebar.css';

const DESIGN_SETTING_IDS = new Set(['brand', 'colors', 'typography', 'layout', 'mobile']);
const EXPERIENCE_SETTING_IDS = new Set(['checkout', 'policies']);
const EMPTY_SECTIONS = [];

const matchesSearch = (item, search) => {
    if (!search) return true;

    return [item?.label, item?.description, item?.id, item?.group]
        .filter(Boolean)
        .some(value => String(value).toLowerCase().includes(search));
};

const cx = (...classes) => classes.filter(Boolean).join(' ');

const layoutIcons = { navbar: PanelTop, hero: Image, allProducts: LayoutGrid, footer: PanelBottom };

function NavigationRow({ item, active, lockedByPlan, onSelect }) {
    const Icon = layoutIcons[item.id] || item.icon;
    return (
        <button
            type="button"
            onClick={onSelect}
            aria-current={active ? 'page' : undefined}
            className="sb-nav-link"
            title={item.description}
        >
            <Icon size={17} aria-hidden />
            <span className="flex-1">{item.label}</span>
            {lockedByPlan ? (
                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-1 text-[11px] text-amber-800">
                    <LockKeyhole size={12} aria-hidden />Plan
                </span>
            ) : item.locked && (
                <span title="Fixed position" className="text-slate-400">
                    <LockKeyhole size={13} aria-hidden /><span className="sr-only">Fixed position</span>
                </span>
            )}
        </button>
    );
}

function DynamicSectionRow({
    section, index, reorder, canMoveUp, canMoveDown, selected, locked, issueCount,
    canEditStructure, onSelect, onMoveSection, onDuplicateSection, onToggleSectionVisibility, onRemoveSection
}) {
    const hidden = section.isEnabled === false;
    const label = section.title || section.settings?.visualLabel || section.type;
    const drop = reorder?.drop;
    const movable = reorder && canEditStructure && !locked && (canMoveUp || canMoveDown);
    const [expanded, setExpanded] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const showActions = expanded ?? selected;
    const toggleLabel = hidden ? 'Show' : 'Hide';

    return (
        <div
            data-builder-row={index}
            className={cx('sb-nav-item relative', selected && 'is-selected', drop?.from === index && 'opacity-50')}
        >
            {drop?.to === index && (
                <div aria-hidden className={cx('pointer-events-none absolute inset-x-0 z-10 h-1 rounded-full bg-[var(--sb-brand)]',
                    drop.from < index ? '-bottom-1' : '-top-1')} />
            )}
            <div className="flex items-center">
                {movable && (
                    <button type="button" {...reorder.handleProps(index, label)}
                        className="sb-nav-icon sb-nav-grip">
                        <GripVertical size={16} aria-hidden />
                    </button>
                )}
                <button
                    type="button"
                    onClick={onSelect}
                    aria-current={selected ? 'true' : undefined}
                    className="sb-nav-target"
                    title={section.type}
                >
                    {!movable && <Layers size={16} aria-hidden />}
                    <span className="min-w-0">
                        <span className={cx('block', hidden && 'text-slate-500 line-through')}>{label}</span>
                        {hidden && <span className="sr-only">Hidden</span>}
                        {issueCount > 0 && (
                            <span className="flex items-center gap-1 text-xs text-rose-700">
                                <AlertCircle size={13} aria-hidden />{issueCount} issue{issueCount === 1 ? '' : 's'}
                            </span>
                        )}
                    </span>
                </button>
                {locked ? (
                    <span className="px-2 text-slate-500" title="This section is fixed">
                        <LockKeyhole size={14} aria-hidden /><span className="sr-only">Fixed section</span>
                    </span>
                ) : (
                    <>
                        <button type="button" className="sb-nav-icon" title={toggleLabel + ' section'}
                            aria-label={toggleLabel + ' section' + (selected ? '' : ' ' + label)}
                            onClick={() => onToggleSectionVisibility?.(index, hidden)}>
                            {hidden ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                        </button>
                        {canEditStructure && (
                            <button type="button" className="sb-nav-icon" aria-label={'More actions for ' + label}
                                aria-expanded={showActions} title="Reorder, duplicate or delete"
                                onClick={() => { setExpanded(!showActions); setConfirmDelete(false); }}>
                                <Ellipsis size={17} aria-hidden />
                            </button>
                        )}
                    </>
                )}
            </div>
            {showActions && !locked && canEditStructure && (
                <div className="sb-nav-actions" role="group" aria-label={label + ' actions'}>
                    {confirmDelete ? (
                        <>
                            <button type="button" className="flex-1 text-xs font-semibold" onClick={() => setConfirmDelete(false)}>Cancel</button>
                            <button type="button" className="flex-1 text-xs font-semibold text-rose-700"
                                onClick={() => onRemoveSection?.(index)}>Confirm delete</button>
                        </>
                    ) : (
                        <>
                            <button type="button" className="sb-nav-icon" aria-label="Move section up" title="Move up"
                                disabled={!canMoveUp} onClick={() => onMoveSection?.(index, -1)}>
                                <ArrowUp size={16} aria-hidden />
                            </button>
                            <button type="button" className="sb-nav-icon" aria-label="Move section down" title="Move down"
                                disabled={!canMoveDown} onClick={() => onMoveSection?.(index, 1)}>
                                <ArrowDown size={16} aria-hidden />
                            </button>
                            <button type="button" className="sb-nav-icon" aria-label="Duplicate section" title="Duplicate"
                                onClick={() => onDuplicateSection?.(index)}>
                                <Copy size={15} aria-hidden />
                            </button>
                            <button type="button" className="sb-nav-icon" aria-label="Delete section" title="Delete"
                                onClick={() => setConfirmDelete(true)}>
                                <Trash2 size={15} aria-hidden className="text-rose-700" />
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

const SeoScoreBadge = ({ score = 0 }) => {
    const tone = score >= 80
        ? 'bg-emerald-50 text-emerald-700 ring-emerald-100'
        : score >= 50
            ? 'bg-amber-50 text-amber-700 ring-amber-100'
            : 'bg-rose-50 text-rose-700 ring-rose-100';

    return (
        <span className={cx('rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ring-1 ring-inset', tone)}>
            {score}/100
        </span>
    );
};

export function StoreBuilderSidebar({
    mobileWorkspace, pageTitle, pageTools, setupTools, settingResults, onSettingSearchChange,
    moveSectionTo, activeElement, activeGroup, selectEditorTarget, selectSettingsGroup,
    planAccess, theme, validation = [], seoHealth, onMoveSection, onDuplicateSection,
    onToggleSectionVisibility, onRemoveSection, onOpenAssistant, onAddSection, onOpenDesign,
    shortcutsDisabled = false
}) {
    const searchInput = useRef(null);
    const scroller = useRef(null);
    const capabilities = getThemeCapabilities(theme, planAccess);
    const [navigationSearch, setNavigationSearch] = useState('');
    const [sectionsExpanded, setSectionsExpanded] = useState(true);

    const updateSearch = value => {
        if (scroller.current) scroller.current.scrollTop = 0;
        setNavigationSearch(value);
        onSettingSearchChange?.(value);
    };
    const search = navigationSearch.trim().toLowerCase();
    const dynamicSections = theme?.homepageSections || EMPTY_SECTIONS;
    const reorder = useSectionReordering(dynamicSections, capabilities, moveSectionTo);
    const canMovePast = section => Boolean(section && !isHomepageSectionLocked(section) && capabilities.sections[section.type]?.editable);

    const sectionsIndex = builderSectionItems.findIndex(item => item.id === 'sections');
    const sectionsItem = sectionsIndex >= 0 ? builderSectionItems[sectionsIndex] : null;

    const { beforeSections, afterSections } = useMemo(() => {
        const visibleItems = builderSectionItems
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => !pageTitle || !['hero', 'allProducts'].includes(item.id))
            .filter(({ item }) => item.id !== 'sections' && matchesSearch(item, search));

        return {
            beforeSections: visibleItems.filter(({ index }) => sectionsIndex < 0 || index < sectionsIndex).map(({ item }) => item),
            afterSections: visibleItems.filter(({ index }) => sectionsIndex >= 0 && index > sectionsIndex).map(({ item }) => item)
        };
    }, [search, sectionsIndex, pageTitle]);

    const matchingDynamicSections = useMemo(
        () => dynamicSections
            .map((section, index) => ({ section, index }))
            .filter(({ section }) => matchesSearch(sectionsItem, search) || matchesSearch({
                label: section.title,
                description: section.settings?.visualLabel,
                group: section.type
            }, search)),
        [dynamicSections, search, sectionsItem]
    );

    const issueCounts = useMemo(() => {
        const counts = new Map();

        validation.forEach(issue => {
            const match = String(issue.path || '').match(/^homepageSections\.(\d+)/);
            if (!match) return;

            const index = Number(match[1]);
            counts.set(index, (counts.get(index) || 0) + 1);
        });

        return counts;
    }, [validation]);

    const settingGroups = useMemo(() => ({
        design: themeSettingItems.filter(item => DESIGN_SETTING_IDS.has(item.id) && matchesSearch(item, search)),
        experience: themeSettingItems.filter(item => EXPERIENCE_SETTING_IDS.has(item.id) && matchesSearch(item, search))
    }), [search]);

    const showDynamicSections = !search || matchesSearch(sectionsItem, search) || matchingDynamicSections.length > 0;
    const showSeo = matchesSearch(seoStatusItem, search);
    const hasLayoutResults = beforeSections.length > 0 || showDynamicSections || afterSections.length > 0;
    const hasResults = (search && settingResults) || hasLayoutResults || settingGroups.design.length > 0 || settingGroups.experience.length > 0 || showSeo;
    const canEditStructure = Boolean(capabilities.sectionStructure.editable);

    const renderSetting = item => {
        const lockedByPlan = Boolean(getThemeEditorRestriction(item.group, { theme, planAccess }));

        return (
            <NavigationRow
                key={item.id}
                item={item}
                active={activeElement === item.target || activeGroup === item.group}
                lockedByPlan={lockedByPlan}
                onSelect={() => selectSettingsGroup(item.group)}
            />
        );
    };

    const renderLayoutItem = item => (
        <NavigationRow
            key={item.id}
            item={item}
            active={activeElement === item.target || item.relatedTargets?.includes(activeElement) ||
                (item.id === 'hero' && activeElement?.startsWith('hero')) ||
                (item.id === 'navbar' && activeElement?.startsWith('navigation-'))}
            onSelect={() => selectEditorTarget(item.target)}
        />
    );

    const sectionGroupLabel = pageTitle ? 'Page sections' : 'Homepage sections';
    const expanded = Boolean(sectionsExpanded || search);
    const clearSearch = () => {
        updateSearch('');
        searchInput.current?.focus();
    };

    return (
        <aside
            id="builder-workspace-structure"
            tabIndex={-1}
            aria-label="Store structure and theme settings"
            className={cx('sb-structure order-1 xl:flex', mobileWorkspace === 'structure' ? 'flex' : 'hidden')}
        >
            <div className="sb-nav-search">
                <Search size={16} aria-hidden />
                <input
                    ref={searchInput}
                    type="search"
                    aria-label="Find Store Builder settings"
                    value={navigationSearch}
                    onChange={event => updateSearch(event.target.value)}
                    placeholder="Search settings"
                />
                {navigationSearch && (
                    <button type="button" aria-label="Clear search" className="sb-nav-icon" onClick={clearSearch}>
                        <X size={16} aria-hidden />
                    </button>
                )}
            </div>
            <span className="sr-only" aria-live="polite">{reorder.announcement}</span>
            <div ref={scroller} data-builder-scroller className="sb-nav-scroll">
                {pageTools}
                {!hasResults ? (
                    <div className="px-4 py-6 text-center">
                        <p className="text-sm font-semibold">No matching settings</p>
                        <p className="mt-1 text-xs leading-5 text-slate-500">Try a section name, design setting, or “SEO”.</p>
                        <button type="button" onClick={clearSearch} className="mt-2 min-h-10 px-2 text-xs font-semibold text-[var(--sb-brand)]">
                            Show all settings
                        </button>
                    </div>
                ) : (
                    <nav aria-label="Store Builder" className="sb-nav-list">
                        {search && settingResults}
                        {hasLayoutResults && (
                            <section>
                                <h2 className="sb-nav-caption">{pageTitle || 'Page layout'}</h2>
                                {beforeSections.map(renderLayoutItem)}
                                {showDynamicSections && (
                                    <>
                                        <div className={cx('sb-nav-item flex items-center', activeElement === 'sections' && 'is-selected')}>
                                            <button type="button" onClick={() => selectEditorTarget('sections')}
                                                aria-current={activeElement === 'sections' ? 'page' : undefined}
                                                className="sb-nav-target">
                                                <Layers size={17} aria-hidden />
                                                <span className="flex-1">{sectionGroupLabel}</span>
                                                <span className="text-xs tabular-nums">{dynamicSections.length}</span>
                                            </button>
                                            <button type="button" className="sb-nav-icon"
                                                aria-label={(expanded ? 'Collapse ' : 'Expand ') + sectionGroupLabel.toLowerCase()}
                                                title={search ? 'Clear search to collapse sections' : expanded ? 'Collapse sections' : 'Expand sections'}
                                                aria-expanded={expanded} disabled={Boolean(search)}
                                                onClick={() => setSectionsExpanded(value => !value)}>
                                                <ChevronDown size={16} aria-hidden className={expanded ? '' : '-rotate-90'} />
                                            </button>
                                        </div>
                                        {expanded && matchingDynamicSections.map(({ section, index }) => {
                                            const selectionId = getSectionSelectionId(section, index);
                                            return (
                                                <DynamicSectionRow
                                                    key={section.id || section._id || index}
                                                    section={section}
                                                    index={index}
                                                    reorder={!search && moveSectionTo ? reorder : null}
                                                    canMoveUp={canMovePast(dynamicSections[index - 1])}
                                                    canMoveDown={canMovePast(dynamicSections[index + 1])}
                                                    selected={activeElement === selectionId}
                                                    locked={isHomepageSectionLocked(section) || !capabilities.sections[section.type]?.editable}
                                                    issueCount={issueCounts.get(index) || 0}
                                                    canEditStructure={canEditStructure}
                                                    onSelect={() => selectEditorTarget(selectionId)}
                                                    onMoveSection={onMoveSection}
                                                    onDuplicateSection={onDuplicateSection}
                                                    onToggleSectionVisibility={onToggleSectionVisibility}
                                                    onRemoveSection={onRemoveSection}
                                                />
                                            );
                                        })}
                                        {canEditStructure && !search && (
                                            <button type="button" className="sb-nav-link sb-nav-add"
                                                disabled={shortcutsDisabled} aria-label="Add section to this page"
                                                onClick={onAddSection || (() => selectEditorTarget('sections'))}>
                                                <Plus size={16} aria-hidden /> Add section
                                            </button>
                                        )}
                                    </>
                                )}
                                {afterSections.map(renderLayoutItem)}
                            </section>
                        )}
                        <div>
                            {settingGroups.design.length > 0 && (
                                <section>
                                    <h2 className="sb-nav-caption">Brand & design</h2>
                                    {settingGroups.design.map(renderSetting)}
                                </section>
                            )}
                            {(settingGroups.experience.length > 0 || showSeo) && (
                                <section>
                                    <h2 className="sb-nav-caption">Store experience</h2>
                                    {settingGroups.experience.map(renderSetting)}
                                    {showSeo && (
                                        <a href="/dashboard/seo" className="sb-nav-link" title="Improve search visibility and sharing">
                                            <seoStatusItem.icon size={16} aria-hidden />
                                            <span className="flex-1">Homepage SEO</span>
                                            <SeoScoreBadge score={seoHealth?.score || 0} />
                                            <ChevronRight size={15} aria-hidden />
                                        </a>
                                    )}
                                </section>
                            )}
                        </div>
                    </nav>
                )}
                {!search && setupTools && <div className="sb-nav-setup">{setupTools}</div>}
            </div>
            {(onOpenDesign || onOpenAssistant) && (
                <div className="sb-nav-tools hidden xl:grid">
                    {onOpenDesign && (
                        <button type="button" className="sb-nav-link" onClick={onOpenDesign} disabled={shortcutsDisabled}>
                            <Palette size={17} aria-hidden /> Store design
                        </button>
                    )}
                    {onOpenAssistant && (
                        <button type="button" className="sb-nav-link" onClick={onOpenAssistant} disabled={shortcutsDisabled}>
                            <Sparkles size={17} aria-hidden className="text-violet-600" /> AI assistant
                        </button>
                    )}
                </div>
            )}
        </aside>
    );
}

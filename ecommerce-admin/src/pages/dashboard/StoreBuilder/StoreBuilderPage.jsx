import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { liveStoreUrl as buildLiveStoreUrl } from '../../../utils/liveStoreUrl';
import {
    isStudio,
    contrastRatio,
    MANUAL_PRODUCT_LIMIT,
    getThemeCapabilities,
    getThemeEditorRestriction,
    suggestAccessibleForeground,
    validateTheme
} from '@scaleup/storefront-theme';
import { Lock } from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../../../api/api';
import { BuilderButton } from './builderUi.jsx';
import { StoreBuilderHeader } from './StoreBuilderHeader.jsx';
import { BuilderDock } from './shell/BuilderDock.jsx';
import { StoreBuilderSidebar } from './StoreBuilderSidebar.jsx';
import { StoreBuilderEditorPanel } from './StoreBuilderEditorPanel.jsx';
import { StoreBuilderShell } from './shell/StoreBuilderShell.jsx';
import { IssuesDrawer } from './shell/IssuesDrawer.jsx';
import { HistoryDrawer } from './shell/HistoryDrawer.jsx';
import {
    POLICY_LABELS,
    getDefaultPolicyText
} from '../../../utils/storeBuilderPolicies.js';
import { AdminErrorState, AdminLoadingState } from '../../../components/ui/AdminState.jsx';
import { scoreStoreSeo } from '../../../utils/seoHealth.js';
import {
    previewPages,
    usePreviewMode
} from './hooks/usePreviewMode.js';
import { useStoreBuilderDirtyState } from './hooks/useStoreBuilderDirtyState.js';
import { useMobileWorkspace, useMobilePreviewTarget } from './hooks/useMobileWorkspace.js';
import { useStoreBuilderBootstrap } from './hooks/useStoreBuilderBootstrap.js';
import { readLocalDraft, useAutosaveRecovery } from './hooks/useAutosaveRecovery.js';
import { draftChoices } from './draftChoices.js';
import { DraftRecovery } from './DraftRecovery.jsx';
import { printEditorIssue, publicationChanges, publicationWarnings } from './publicationReview.js';
import { PublishReviewDialog } from './shell/PublishReviewDialog.jsx';
import { LinkOptionsProvider } from './editors/LinkPicker.jsx';
import { MediaContext } from './media/mediaContext.js';
import { searchLinkCollections, searchLinkProducts } from './searchLinkProducts.js';
import { canMoveSectionTo } from './sectionReordering.js';
import { ScheduleDialog, ScheduleNotice } from './schedule/ScheduleDialog.jsx';
import { formatSchedule } from './schedule/dateTime.js';
import { usePublicationSchedule } from './schedule/usePublicationSchedule.js';
import { useFieldFocus } from './hooks/useFieldFocus.js';
import { buildSettingIndex, searchSettings } from './registry/settingsRegistry.js';
import { mergePickerRows, useCatalogPicker } from './hooks/useCatalogPicker.js';
import { evaluateReadiness } from './readiness.js';
import { PageTools, WorkspaceDialog } from './shell/PageTools.jsx';
import { pageWorkspace, pageField, editPageWorkspace, savePage, sectionCopy } from './pageWorkspace.js';
import { SetupTools } from './shell/SetupTools.jsx';
import { SettingResults } from './shell/SettingResults.jsx';
import { ReadinessDrawer } from './shell/ReadinessDrawer.jsx';
import { getBuilderLinkIssues } from './storeBuilderLinks.js';
import { convertSection, emptyProductSections, withoutSelections } from './sectionEditing.js';
import {
    HISTORY_LIMIT,
    colorFields,
    fixedPreviewElements,
    getSectionIndexFromSelection,
    getSectionSelectionId,
    groupElementMap,
    inlineSectionPresets,
    isHomepageSectionLocked,
    resolveEditorComponent,
    settingsGroups
} from './storeBuilderConstants.jsx';
import {
    createHeroSlide,
    createBuilderSectionId,
    defaultTheme,
    formatBuilderDate,
    getBuilderHeroSlides,
    isHexColor,
    loadBuilderTheme,
    normalizeHeroSlideForBuilder,
    normalizeHomepageSections,
    HERO_SLIDE_LIMIT,
    resolveBuilderHero,
    safeParseSnapshot,
    stableStringify,
    syncHeroLegacyFields,
    updateBuilderThemeSetting
} from './storeBuilderThemeUtils.js';
import {
    applyCompatibleColorUpdates,
    applyColorPalette,
    buildBrandColorSet,
    colorSectionGroups,
    getColorPathValue,
    mergeColorUpdates,
    nestedColorFields,
    setColorPathValue
} from './storeBuilderColorConfig.js';

const StoreBuilderPreviewPanel = lazy(() => import('./StoreBuilderPreviewPanel.jsx').then(module => ({ default: module.StoreBuilderPreviewPanel })));
const StudioEditor = lazy(() => import('./editors/StudioEditor.jsx'));
const ColorEditor = lazy(() => import('./editors/ColorEditor.jsx').then(module => ({ default: module.ColorEditor })));
const DynamicSectionsEditor = lazy(() => import('./editors/DynamicSectionsEditor.jsx').then(module => ({ default: module.DynamicSectionsEditor })));
const BrandEditor = lazy(() => import('./editors/BasicEditors.jsx').then(module => ({ default: module.BrandEditor })));
const TypographyEditor = lazy(() => import('./editors/BasicEditors.jsx').then(module => ({ default: module.TypographyEditor })));
const LayoutEditor = lazy(() => import('./editors/BasicEditors.jsx').then(module => ({ default: module.LayoutEditor })));
const SeoStatusEditor = lazy(() => import('./editors/BasicEditors.jsx').then(module => ({ default: module.SeoStatusEditor })));
const MobileEditor = lazy(() => import('./editors/BasicEditors.jsx').then(module => ({ default: module.MobileEditor })));
const PoliciesEditor = lazy(() => import('./editors/BasicEditors.jsx').then(module => ({ default: module.PoliciesEditor })));
const CheckoutEditor = lazy(() => import('./editors/CheckoutEditor.jsx').then(module => ({ default: module.CheckoutEditor })));
const FooterEditor = lazy(() => import('./editors/FooterEditor.jsx').then(module => ({ default: module.FooterEditor })));
const NavigationEditor = lazy(() => import('./editors/NavigationEditor.jsx').then(module => ({ default: module.NavigationEditor })));
const HeroEditor = lazy(() => import('./editors/HeroEditor.jsx').then(module => ({ default: module.HeroEditor })));
const ProductCardsEditor = lazy(() => import('./editors/ProductCardsEditor.jsx').then(module => ({ default: module.ProductCardsEditor })));
const CompareDialog = lazy(() => import('./comparison/CompareDialog.jsx'));
const DesignAssistant = lazy(() => import('./assistant/DesignAssistant.jsx'));
const SectionAnalytics = lazy(() => import('./analytics/SectionAnalytics.jsx'));
const SetupWizard = lazy(() => import('./shell/SetupWizard.jsx'));
const ThemeGallery = lazy(() => import('./themes/ThemeGallery.jsx'));

const isCustomDomainConnected = (customDomain = {}) => (
    customDomain?.status === 'Verified' &&
    Boolean(customDomain?.domain) &&
    customDomain?.ownershipVerified === true &&
    (customDomain?.routingVerified === true || customDomain?.manuallyVerifiedRouting === true)
);

const DEFAULT_PLAN_ACCESS = {
    planKey: 'starter',
    storeBuilderAccess: 'limited',
    storeBuilderCapabilities: {},
    features: {}
};

function brandImage(theme, target) {
    if (target === 'checkout') return theme.checkoutBranding?.logoUrl || '';
    return (target === 'favicon' ? theme.faviconUrl : theme.logoUrl) || '';
}

// Use stable IDs so a reorder doesn't redirect or cancel a pending upload.
function imageAtTarget(theme, slides, target) {
    if (target.slideId) {
        const slide = slides.find(item => item.id === target.slideId);
        return slide ? slide[target.key] || '' : null;
    }
    const sections = target.pageId
        ? theme.customPages?.find(item => item.id === target.pageId)?.sections
        : theme.homepageSections;
    const section = sections?.find(item => item.id === target.sectionId);
    return section?.type === 'BrandStory' && !isHomepageSectionLocked(section) ? section.settings?.imageUrl || '' : null;
}

const StoreBuilderPage = () => {
    const { loading, data: bootstrap, error: bootstrapError, reload: reloadBootstrap } = useStoreBuilderBootstrap();
    const [saving, setSaving] = useState(false);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const [uploadingThemeImage, setUploadingThemeImage] = useState(false);
    const [shopName, setShopName] = useState('');
    const [shopSubdomain, setShopSubdomain] = useState('');
    const [planAccess, setPlanAccess] = useState(DEFAULT_PLAN_ACCESS);
    const [theme, setTheme] = useState(defaultTheme);
    const [pageId, setPageId] = useState('');
    const [workspaceAction, setWorkspaceAction] = useState(null);
    const canUsePages = planAccess.storeBuilderAccess === 'full';
    // Keep unpublished pages intact in the editable snapshot for future upgrades.
    const accessibleTheme = useMemo(() => canUsePages ? theme : { ...theme, customPages: [], savedSections: [] }, [canUsePages, theme]);
    const page = accessibleTheme.customPages?.find(item => item.id === pageId);
    const editingTheme = useMemo(() => pageWorkspace(theme, page), [theme, page]);
    const setEditingTheme = update => setTheme(prev => editPageWorkspace(prev, page?.id, update));
    const [publishWarnings, setPublishWarnings] = useState([]);
    const [searchAliases, setSearchAliases] = useState([]);
    const [hydratedShopKey, setHydratedShopKey] = useState('');
    const [availableProducts, setAvailableProducts] = useState([]);
    const [collections, setCollections] = useState([]);
    const [emptySectionKey, setEmptySectionKey] = useState('[]');
    const emptySections = useMemo(() => emptyProductSections(theme.homepageSections, availableProducts, JSON.parse(emptySectionKey)),
        [theme.homepageSections, availableProducts, emptySectionKey]);
    const [productCategories, setProductCategories] = useState([]);
    const [productCategoryDetails, setProductCategoryDetails] = useState([]);
    const { picker: productPicker, load: loadProductOptions, changeSearch: changeProductSearch, reset: resetProducts } = useCatalogPicker('products', setAvailableProducts);
    const [availableReviews, setAvailableReviews] = useState([]);
    const [seoStats, setSeoStats] = useState(null);
    const { picker: reviewPicker, load: loadReviewOptions, changeSearch: changeReviewSearch, reset: resetReviews } = useCatalogPicker('reviews', setAvailableReviews);
    const [customDomain, setCustomDomain] = useState({ domain: '' });
    const [storewideDiscount, setStorewideDiscount] = useState(0);
    const [activeGroup, setActiveGroup] = useState('hero');
    const [activeElement, setActiveElement] = useState('hero');
    const [libraryRequest, setLibraryRequest] = useState(0);
    const { device, setDevice, previewPage, setPreviewPage } = usePreviewMode();
    const [mobileWorkspace, selectWorkspace] = useMobileWorkspace();
    const [shopperMode, setShopperMode] = useState(false);
    const [settingQuery, setSettingQuery] = useState('');
    const focusSequence = useRef(0);
    const [fieldRequest, setFieldRequest] = useState(null);
    const [activeTool, selectTool] = useState(null);
    const tool = activeTool?.shopKey === hydratedShopKey ? activeTool.name : '';
    const setTool = name => selectTool({ name, shopKey: hydratedShopKey });
    const closeTool = () => selectTool(null);
    // The assistant keeps unresolved requests by page and target in memory.
    // Changing shops must unmount the entire queue, including hidden dialogs.
    const [pendingAssistantShop, setPendingAssistantShop] = useState(null);
    const keepAssistant = pendingAssistantShop === hydratedShopKey;
    const [setupOpen, setSetupOpen] = useState(false);
    const [readinessOpen, setReadinessOpen] = useState(false);
    useFieldFocus(fieldRequest);
    useMobilePreviewTarget(mobileWorkspace, activeElement, previewPage);
    const setMobileWorkspace = next => {
        if (next !== 'preview') setShopperMode(false);
        selectWorkspace(next);
    };
    const [initialSnapshot, setInitialSnapshot] = useState('');
    const [editorHistory, setEditorHistory] = useState({ past: [], future: [] });
    const [lastPublishedAt, setLastPublishedAt] = useState('');
    const [themeRevision, setThemeRevision] = useState(0);
    const [revisions, setRevisions] = useState([]);
    const [recoveryDraft, setRecoveryDraft] = useState(null);
    const [themeConflict, setThemeConflict] = useState(null);
    const [publishReviewOpen, setPublishReviewOpen] = useState(false);
    const [publishError, setPublishError] = useState('');
    const [issuesOpen, setIssuesOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [themeGalleryOpen, setThemeGalleryOpen] = useState(false);
    const [inspectorOpen, setInspectorOpen] = useState(true);
    const [advancedColorsOpen, setAdvancedColorsOpen] = useState(false);
    const [colorMode, setColorMode] = useState('quick');
    const [colorSearch, setColorSearch] = useState('');
    const [openColorSection, setOpenColorSection] = useState('productCard');
    const historyModeRef = useRef('record');
    const previewRequest = useRef(0);
    const lastHistorySnapshotRef = useRef('');
    const dirtyRef = useRef(false);
    const [resolvingDraft, setResolvingDraft] = useState(false);
    const hydratedBootstrap = useRef(null);
    const reloadRequested = useRef(false);
    const busy = saving || resolvingDraft;
    const uploading = uploadingLogo || uploadingThemeImage;

    const {
        currentSnapshot,
        hasUnsavedChanges,
        publishedVersionLabel
    } = useStoreBuilderDirtyState({
        theme,
        searchAliases,
        customDomain,
        storewideDiscount,
        initialSnapshot
    });
    const canUndo = editorHistory.past.length > 0;
    const canRedo = editorHistory.future.length > 0;
    const autosave = useAutosaveRecovery({
        shopKey: hydratedShopKey,
        enabled: Boolean(initialSnapshot) && !busy && !recoveryDraft,
        hasUnsavedChanges,
        currentSnapshot,
        theme,
        searchAliases,
        customDomain,
        storewideDiscount,
        basedOnRevision: themeRevision,
        onConflict: setThemeConflict,
        onRevert: () => confirmScheduledReversion(),
        initialDraftVersion: bootstrap?.draft?.updatedAt ?? null
    });
    const { resetVersion: resetDraftVersion } = autosave;
    const schedule = usePublicationSchedule({
        shopKey: hydratedShopKey, revision: themeRevision, savedAt: autosave.lastSavedAt, open: tool === 'schedule'
    });
    const scheduledSnapshot = schedule.pending && schedule.entry.expectedDraftUpdatedAt === autosave.lastSavedAt
        ? autosave.savedSnapshot || recoveryDraft?.choices.find(choice => choice.source === 'server')?.snapshot
        : null;
    const scheduledReview = useMemo(() => {
        const pinned = scheduledSnapshot && safeParseSnapshot(scheduledSnapshot);
        if (!pinned) return null;
        const hero = pinned.theme?.hero;
        return {
            headline: hero?.bannerSlides?.find(slide => slide.enabled !== false)?.title || hero?.title,
            changes: publicationChanges(safeParseSnapshot(initialSnapshot) || {}, pinned)
        };
    }, [scheduledSnapshot, initialSnapshot]);
    const scheduledHeadline = scheduledReview?.headline;
    const unsynced = hasUnsavedChanges || ['removing', 'remove-error'].includes(autosave.status);
    useEffect(() => {
        dirtyRef.current = unsynced;
    }, [unsynced]);

    // Editing, switching stores, starting another operation or leaving the
    // page invalidates any request to replace the current work from history.
    useLayoutEffect(() => () => { previewRequest.current += 1; },
        [currentSnapshot, hydratedShopKey, themeRevision, recoveryDraft, busy, uploading]);

    useEffect(() => {
        let checking = false;
        let active = true;
        const refreshSeoStatus = async () => {
            if (checking) return;
            checking = true;
            try {
                const response = await API.get('/store-builder/admin/seo/bootstrap');
                if (!active) return;
                const seoBootstrap = response.data?.data;
                if (seoBootstrap?.seoStats) setSeoStats(seoBootstrap.seoStats);
                const latestRevision = Number(seoBootstrap?.themeRevision || 0);
                if (latestRevision <= themeRevision) return;
                if (dirtyRef.current) {
                    setThemeConflict({
                        latestRevision,
                        lastPublishedAt: seoBootstrap?.lastPublishedAt,
                        message: 'Homepage SEO or storefront settings were published in another session.'
                    });
                    return;
                }
                await reloadBootstrap({ keepCurrent: true });
            } catch {
                // Keep the current editor state when the background status check fails.
            } finally {
                checking = false;
            }
        };
        window.addEventListener('focus', refreshSeoStatus);
        return () => { active = false; window.removeEventListener('focus', refreshSeoStatus); };
    }, [reloadBootstrap, themeRevision]);

    const selectedLabel = useMemo(() => {
        if (activeElement === 'sections') return page ? 'Page sections' : 'Homepage sections';
        const selectionTheme = { homepageSections: editingTheme.homepageSections, navigation: editingTheme.navigation };
        return resolveEditorComponent(activeElement, selectionTheme)?.label || settingsGroups.find(item => item.id === activeGroup)?.label || 'Store element';
    }, [activeElement, activeGroup, editingTheme, page]);
    const selectedIsLockedLayout = useMemo(() => {
        if (fixedPreviewElements.has(activeElement)) return true;
        if (!activeElement?.startsWith('section-') && !activeElement?.startsWith('section:')) return false;
        const sectionIndex = getSectionIndexFromSelection(activeElement, editingTheme);
        return isHomepageSectionLocked(editingTheme.homepageSections?.[sectionIndex]);
    }, [activeElement, editingTheme]);
    const themeCapabilities = useMemo(() => getThemeCapabilities(editingTheme, planAccess), [editingTheme, planAccess]);
    const selectedPlanRestriction = useMemo(() => getThemeEditorRestriction(activeGroup, {
        theme: editingTheme, planAccess, sectionIndex: getSectionIndexFromSelection(activeElement, editingTheme),
    }), [activeElement, activeGroup, planAccess, editingTheme]);
    const storeSeoSignals = useMemo(() => {
        if (seoStats) {
            return {
                productCount: Number(seoStats.products?.total || 0),
                collectionCount: Number(seoStats.collections?.total || 0),
                imageAltCoverage: Number(seoStats.imageAltCoverage || 0)
            };
        }
        const productsWithAltText = availableProducts.filter(product => String(product.imageAltText || '').trim()).length;
        const collectionIds = new Set(
            availableProducts
                .flatMap(product => Array.isArray(product.collections) ? product.collections : [])
                .map(String)
                .filter(Boolean)
        );

        return {
            productCount: availableProducts.length,
            collectionCount: collectionIds.size,
            imageAltCoverage: availableProducts.length ? Math.round((productsWithAltText / availableProducts.length) * 100) : 0
        };
    }, [availableProducts, seoStats]);
    const storeSeoHealth = useMemo(() => scoreStoreSeo({
        theme,
        shopName,
        searchAliases,
        productCount: storeSeoSignals.productCount,
        customDomain,
        collectionCount: storeSeoSignals.collectionCount,
        imageAltCoverage: storeSeoSignals.imageAltCoverage
    }), [customDomain, searchAliases, shopName, storeSeoSignals, theme]);
    const publishChangeSummary = useMemo(() => publicationChanges(safeParseSnapshot(initialSnapshot) || {}, {
        theme, searchAliases, storewideDiscount
    }), [initialSnapshot, theme, searchAliases, storewideDiscount]);
    const liveStoreUrl = useMemo(() => {
        if (isCustomDomainConnected(customDomain)) return `https://${customDomain.domain}`;
        return buildLiveStoreUrl(shopSubdomain);
    }, [customDomain, shopSubdomain]);

    // Preview and structural edits must keep the latest typing as an undo point
    // even if the normal typing debounce has not fired yet.
    const recordWorkspaceSnapshot = snapshot => {
        const recorded = lastHistorySnapshotRef.current;
        const past = recorded && recorded !== currentSnapshot ? [recorded, currentSnapshot] : [currentSnapshot];
        lastHistorySnapshotRef.current = snapshot;
        setEditorHistory(prev => ({ past: [...prev.past, ...past].slice(-HISTORY_LIMIT), future: [] }));
    };

    const commitWorkspaceChange = next => {
        const snapshot = stableStringify({ theme: next, searchAliases, customDomain, storewideDiscount: Number(storewideDiscount) || 0 });
        if (snapshot === currentSnapshot) return;
        recordWorkspaceSnapshot(snapshot);
        setTheme(next);
    };

    // Commit structural actions synchronously. Only typing should share the
    // debounce, even when multiple actions happen in the same half second.
    const commitStructure = update => commitWorkspaceChange(update(theme));
    const commitPageChange = update => commitWorkspaceChange(editPageWorkspace(theme, page?.id, update));

    const switchPage = id => {
        if (id && !canUsePages) return;
        setLibraryRequest(0);
        setPageId(id);
        setShopperMode(false);
        setPreviewPage('home');
        setActiveGroup('sections');
        setActiveElement('sections');
        setFieldRequest(null);
        setInspectorOpen(true);
        setMobileWorkspace('preview');
    };

    const saveCustomPage = (details, starter, inMenu) => {
        if (!canUsePages) return;
        const id = details.id || createBuilderSectionId('page');
        const initial = {
            about: ['BrandStory', 'Our story', 'Tell customers what makes your store special.'],
            contact: ['TextBlock', 'Get in touch', 'Add your email, phone number and opening hours.'],
            promotion: ['PromoBlock', 'Today’s offer', 'Describe your offer and when it ends.']
        }[starter];
        const sections = [];
        if (initial) {
            const [type, title, text] = initial;
            sections.push({ id: createBuilderSectionId(type), type, isEnabled: true, title, sortOrder: 0,
                settings: { text }, desktopSettings: { isVisible: true }, mobileSettings: { isVisible: true } });
        }
        commitWorkspaceChange(savePage(theme, { ...details, id, sections }, inMenu));
        setWorkspaceAction(null);
        switchPage(id);
        if (sections.length) {
            setActiveElement('section:' + sections[0].id);
            setFieldRequest({ path: 'homepageSections.0.settings.text', revealOnly: true });
        }
        if (!details.id) setMobileWorkspace('edit');
        toast.success(details.id ? 'Page settings updated in your draft.' : 'Page added to your draft.');
    };

    const saveSectionCopy = (name, section) => {
        if (theme.savedSections?.length >= 30) return toast.error('You can keep 30 saved sections. Remove a copy to make room.');
        const copy = { id: createBuilderSectionId('saved'), name, section: sectionCopy(section, createBuilderSectionId(section.type)) };
        commitWorkspaceChange({ ...theme, savedSections: [...(theme.savedSections || []), copy] });
        setWorkspaceAction(null);
        toast.success('Section saved. Open Saved to insert a copy.');
    };

    const heroBranding = bootstrap?.shop?.previewBranding;
    const editingHero = useMemo(() => resolveBuilderHero(theme.hero, heroBranding), [theme.hero, heroBranding]);
    const slides = useMemo(() => getBuilderHeroSlides(editingHero), [editingHero]);
    // The editor contains hidden slides too. Share IDs, never carousel positions.
    const [selectedSlideId, setSelectedSlideId] = useState(null);
    const heroSelection = {
        id: (slides.find(slide => slide.id === selectedSlideId) || slides.find(slide => slide.enabled !== false) || slides[0]).id,
        select: setSelectedSlideId
    };

    const selectEditorTarget = (target, slideId) => {
        if (!target) return;
        setLibraryRequest(0);
        const narrow = window.matchMedia('(max-width: 1279px)').matches;
        const section = getSectionIndexFromSelection(target, editingTheme);
        const slideIndex = target === 'hero' ? slides.findIndex(slide => slide.id === (slideId || heroSelection.id)) : -1;
        if (slideIndex >= 0) setSelectedSlideId(slides[slideIndex].id);
        const path = section >= 0 ? `homepageSections.${section}.title`
            : target === 'hero' ? `hero.bannerSlides.${Math.max(0, slideIndex)}.title` : '';
        setFieldRequest(path && (narrow || slideIndex >= 0)
            ? { path, id: ++focusSequence.current, revealOnly: true } : null);
        if (narrow || section >= 0 || target === 'sections' || target === 'hero') setPreviewPage('home');
        const selection = resolveEditorComponent(target, editingTheme);
        setActiveElement(target);
        if (selection?.group) setActiveGroup(selection.group);
        setInspectorOpen(true);
        setMobileWorkspace('edit');
    };

    const selectSettingsGroup = (groupId, openLibrary = false) => {
        setLibraryRequest(value => openLibrary === true ? value + 1 : 0);
        setFieldRequest(null);
        if (groupId === 'sections' || window.matchMedia('(max-width: 1279px)').matches) {
            setPreviewPage(groupId === 'checkout' ? 'checkout' : groupId === 'policies' ? 'policy' : 'home');
        }
        setActiveGroup(groupId);
        setActiveElement(groupElementMap[groupId] || groupId);
        setInspectorOpen(true);
        setMobileWorkspace('edit');
    };

    const shortcutsDisabled = busy || uploading || Boolean(recoveryDraft);
    const canAddSection = themeCapabilities.sectionStructure.editable;
    const openSectionLibrary = () => {
        if (shortcutsDisabled || !canAddSection) return;
        selectSettingsGroup('sections', true);
    };
    const openDesign = () => selectSettingsGroup('colors');
    const openAssistant = () => setTool('ai');
    const toggleShopper = enabled => {
        if (enabled) setMobileWorkspace('preview');
        setShopperMode(enabled);
    };

    const applyPrebuiltTheme = async (preset) => {
        try {
            if (preset.id === 'atelier-editorial' && bootstrap?.themeAvailability?.['atelier-editorial']?.available !== true) {
                throw new Error('Atelier Editorial is not available for this store.');
            }
            const { resolvePrebuiltTheme } = await import('@scaleup/storefront-theme/prebuilt');
            const resolvedTheme = resolvePrebuiltTheme({
                currentTheme: theme,
                presetId: preset.id,
                planAccess,
                createSectionId: createBuilderSectionId
            });
            setTheme(resolvedTheme);
            setPageId('');
            toast.success(`${preset.name} applied to your draft. Review it before publishing.`);
            return true;
        } catch (error) {
            toast.error(error?.message || 'Could not apply this storefront theme.');
            return false;
        }
    };

    const validationDetails = useMemo(() => {
        const colorErrors = colorFields
            .filter(field => !isHexColor(theme.colors?.[field.key]))
            .map(field => ({ path: `colors.${field.key}`, message: `${field.label} must be a valid hex color.`, group: 'colors' }));
        const nestedColorErrors = nestedColorFields
            .filter(field => {
                const value = getColorPathValue(theme.colors, field.path);
                return value && !isHexColor(value);
            })
            .map(field => ({ path: `colors.${field.path}`, message: `${field.label} must be a valid hex color.`, group: 'colors' }));
        const discountNumber = Number(storewideDiscount);
        const discountErrors = Number.isNaN(discountNumber) || discountNumber < 0 || discountNumber > 100
            ? [{ path: 'storewideDiscount', message: 'Storewide discount must be between 0 and 100.', group: 'checkout' }]
            : [];
        const navErrors = [];
        (theme.navigation || []).forEach((item, index) => {
            if (item.url && !item.label?.trim()) navErrors.push({ path: `navigation.${index}.label`, message: 'Navigation links with a URL need a label.', group: 'navigation' });
            (item.children || []).forEach((child, subIndex) => {
                if (child.url && !child.label?.trim()) navErrors.push({ path: `navigation.${index}.children.${subIndex}.label`, message: 'Nested navigation links with a URL need a label.', group: 'navigation' });
            });
        });
        const productColorErrors = [
            ['Product card price color', theme.productCard?.priceColor || theme.colors?.priceColor],
            ['Product card button color', theme.productCard?.buttonColor || theme.colors?.primaryButtonBg]
        ]
            .filter(([, value]) => value && !isHexColor(value))
            .map(([label], index) => ({ path: index === 0 ? 'productCard.priceColor' : 'productCard.buttonColor', message: `${label} must be a valid hex color.`, group: 'products' }));
        const contractErrors = validateTheme(theme).errors.map(error => ({
            ...error,
            group: error.path?.startsWith('seo.')
                ? 'seo'
                : error.path?.startsWith('homepageSections.')
                    ? 'sections'
                    : error.path?.startsWith('navigation.')
                        ? 'navigation'
                        : 'brand'
        }));

        const printIssue = printEditorIssue(theme, editingHero);
        return [...(printIssue ? [printIssue] : []), ...contractErrors, ...colorErrors, ...nestedColorErrors, ...discountErrors, ...getBuilderLinkIssues(theme), ...navErrors, ...productColorErrors];
    }, [theme, editingHero, storewideDiscount]);
    const pageIssues = useMemo(() => {
        if (!page) return validationDetails;
        return validationDetails.flatMap(issue => {
            const target = pageField(issue.path || '', theme);
            return target?.page.id === page.id ? [{ ...issue, path: target.path }] : [];
        });
    }, [page, theme, validationDetails]);
    const validation = useMemo(() => validationDetails.map(error => error.message), [validationDetails]);

    const pendingImage = useRef(null);
    const pendingLogo = useRef(null);
    useLayoutEffect(() => {
        const request = pendingLogo.current;
        if (request && (request.shopKey !== hydratedShopKey || brandImage(theme, request.target) !== request.original)) {
            request.superseded = true;
        }
    }, [theme, hydratedShopKey]);
    useLayoutEffect(() => {
        const request = pendingImage.current;
        if (!request?.target) return;
        // Once superseded, even an undo to the prior URL must stay intact.
        if (request.shopKey !== hydratedShopKey || imageAtTarget(theme, slides, request.target) !== request.original) {
            request.superseded = true;
        }
    }, [theme, slides, hydratedShopKey]);
    const settingsIndex = useMemo(() => buildSettingIndex(accessibleTheme, slides, colorSectionGroups, colorFields, themeCapabilities),
        [accessibleTheme, slides, themeCapabilities]);
    const settingMatches = useMemo(() => searchSettings(settingsIndex, settingQuery), [settingsIndex, settingQuery]);
    const readiness = useMemo(() => evaluateReadiness({ theme: accessibleTheme, slides, products: availableProducts,
        reviews: availableReviews, emptySections, issues: validationDetails }),
        [accessibleTheme, slides, availableProducts, availableReviews, emptySections, validationDetails]);

    const mergeProductCache = (products = []) => setAvailableProducts(prev => mergePickerRows(prev, products));

    useEffect(() => {
        if (!bootstrap?.shop || hydratedBootstrap.current === bootstrap) return;
        const shop = bootstrap.shop;
        const shopKey = String(shop._id || shop.id || shop.subdomain || '');
        const nextRevision = Number(bootstrap.publication?.revision ?? shop.themeRevision ?? 0);
        const sameShop = hydratedShopKey && hydratedShopKey === shopKey;

        if (sameShop && dirtyRef.current && !reloadRequested.current) return;
        reloadRequested.current = false;
        hydratedBootstrap.current = bootstrap;

        const nextTheme = loadBuilderTheme(shop.theme || {});
        const nextSearchAliases = Array.isArray(shop.searchAliases) ? shop.searchAliases : [];
        const nextDomain = shop.customDomain || { domain: '' };
        const nextDiscount = Number(shop.storewideDiscount) || 0;
        const initialProducts = bootstrap.products || [];
        const initialReviews = bootstrap.reviews || [];
        setShopName(shop.shopName || '');
        setShopSubdomain(shop.subdomain || '');
        setPlanAccess(bootstrap.planAccess || shop.planAccess || DEFAULT_PLAN_ACCESS);
        setHydratedShopKey(shopKey);

        setTheme(nextTheme);
        setSearchAliases(nextSearchAliases);
        setAvailableProducts(initialProducts);
        setCollections(bootstrap.collections || []);
        resetProducts();
        resetReviews();
        setProductCategories(bootstrap.categories || []);
        setProductCategoryDetails(bootstrap.categoryDetails || []);
        setAvailableReviews(initialReviews);
        setSeoStats(bootstrap.seoStats || null);
        setCustomDomain(nextDomain);
        setStorewideDiscount(nextDiscount);
        setThemeRevision(nextRevision);
        setRevisions(bootstrap.revisions || []);

        setLastPublishedAt(bootstrap.publication?.lastPublishedAt || shop.lastPublishedAt || '');
        const loadedSnapshot = stableStringify({ theme: nextTheme, searchAliases: nextSearchAliases, customDomain: nextDomain, storewideDiscount: nextDiscount });
        setInitialSnapshot(loadedSnapshot);
        lastHistorySnapshotRef.current = loadedSnapshot;
        setEditorHistory({ past: [], future: [] });

        const serverDraft = bootstrap.draft;
        resetDraftVersion(serverDraft?.updatedAt ?? null);
        setRecoveryDraft(draftChoices(serverDraft, readLocalDraft(shopKey), loadedSnapshot, nextRevision));
    }, [bootstrap, hydratedShopKey, resetDraftVersion, resetProducts, resetReviews]);

    useEffect(() => {
        const handleBeforeUnload = (event) => {
            if (!unsynced) return;
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [unsynced]);

    useEffect(() => {
        if (loading) return;

        if (!lastHistorySnapshotRef.current) {
            lastHistorySnapshotRef.current = currentSnapshot;
            return;
        }

        if (historyModeRef.current === 'skip') {
            historyModeRef.current = 'record';
            lastHistorySnapshotRef.current = currentSnapshot;
            return;
        }

        if (lastHistorySnapshotRef.current === currentSnapshot) return undefined;

        const timer = window.setTimeout(() => {
            const previousSnapshot = lastHistorySnapshotRef.current;
            if (!previousSnapshot || previousSnapshot === currentSnapshot) return;
            lastHistorySnapshotRef.current = currentSnapshot;
            setEditorHistory(prev => ({
                past: [...prev.past, previousSnapshot].slice(-HISTORY_LIMIT),
                future: []
            }));
        }, 550);

        return () => window.clearTimeout(timer);
    }, [currentSnapshot, loading]);

    const setColor = (key, value) => {
        setTheme(prev => ({
            ...prev,
            colors: applyCompatibleColorUpdates(prev.colors || {}, { [key]: value })
        }));
    };

    const setColorPath = (path, value) => {
        setTheme(prev => ({
            ...prev,
            colors: setColorPathValue(prev.colors || {}, path, value)
        }));
    };

    const applyColorSet = (colors = {}, label = 'Palette') => {
        setTheme(prev => ({
            ...prev,
            colors: applyColorPalette(prev.colors || {}, colors)
        }));
        toast.success(`${label} applied`);
    };

    const applyBrandColor = () => {
        const brandColor = theme.colors?.brand?.primary || theme.colors?.accent || defaultTheme.colors.accent;
        if (!isHexColor(brandColor)) {
            toast.error('Choose a valid main brand color first.');
            return;
        }
        applyColorSet(buildBrandColorSet(brandColor), 'Brand color');
    };

    const resetColorPalette = () => {
        setTheme(prev => ({
            ...prev,
            colors: { ...defaultTheme.colors },
            productCard: {
                ...(prev.productCard || {}),
                priceColor: defaultTheme.productCard?.priceColor,
                buttonColor: defaultTheme.productCard?.buttonColor
            }
        }));
        toast.success('Default color palette restored');
    };

    const resetColorGroup = (groupId) => {
        const defaultGroup = defaultTheme.colors?.[groupId];
        if (!defaultGroup || typeof defaultGroup !== 'object') return;
        setTheme(prev => ({
            ...prev,
            colors: applyCompatibleColorUpdates(prev.colors || {}, { [groupId]: { ...defaultGroup } })
        }));
        toast.success(`${colorSectionGroups.find(group => group.id === groupId)?.title || 'Section'} colors reset`);
    };

    const getThemeColor = (path, fallback = '#000000') => (
        getColorPathValue(theme.colors, path) ||
        getColorPathValue(defaultTheme.colors, path) ||
        theme.colors?.[path] ||
        defaultTheme.colors?.[path] ||
        fallback
    );

    const getContrastWarning = (field) => {
        if (!field.contrastWith) return '';
        const foreground = getThemeColor(field.path);
        const background = getThemeColor(field.contrastWith);
        const ratio = contrastRatio(foreground, background);
        if (ratio === null || ratio >= 4.5) return '';
        const suggestion = suggestAccessibleForeground(foreground, background, 4.5);
        return `Low contrast with ${field.contrastWith.replace('.', ' ')} (${ratio.toFixed(2)}:1). Suggested text color: ${suggestion}.`;
    };

    const setMainBrandColor = (value) => {
        setTheme(prev => ({
            ...prev,
            colors: isHexColor(value)
                ? applyCompatibleColorUpdates(prev.colors || {}, buildBrandColorSet(value))
                : mergeColorUpdates(prev.colors || {}, {
                    accent: value,
                    brand: {
                        ...(prev.colors?.brand || {}),
                        primary: value,
                        accent: value
                    }
                })
        }));
    };

    const setThemeGroup = (group, key, value) => {
        setTheme(prev => updateBuilderThemeSetting(prev, group, key, value));
    };

    const updateHeroSlides = (updater, structural = false) => {
        const update = prev => {
            const hero = resolveBuilderHero(prev.hero, heroBranding);
            const currentSlides = getBuilderHeroSlides(hero);
            const nextSlides = updater(currentSlides)
                .map((slide, index) => normalizeHeroSlideForBuilder(slide, index, hero))
                .slice(0, HERO_SLIDE_LIMIT);
            // Never replace the last slide with a publishable placeholder offer.
            if (!nextSlides.length) return prev;

            return {
                ...prev,
                hero: syncHeroLegacyFields(hero, nextSlides)
            };
        };
        if (structural) commitWorkspaceChange(update(theme));
        else setTheme(update);
    };

    const updateHeroSlide = (index, key, value) => {
        // This callback can be retained by an upload while slides are reordered.
        const id = slides[index]?.id;
        if (!id) return;
        updateHeroSlides(current => current.map(slide => (
            slide.id === id ? { ...slide, [key]: value } : slide
        )));
    };

    const addHeroSlide = () => {
        const currentCount = slides.length;
        if (currentCount >= HERO_SLIDE_LIMIT) {
            toast.error(`You can add up to ${HERO_SLIDE_LIMIT} hero slides.`);
            return;
        }

        const id = `hero-slide-${Date.now()}`;
        updateHeroSlides(slides => [...slides, createHeroSlide({ id, title: 'New seasonal offer' })], true);
        return id;
    };

    const removeHeroSlide = (index) => {
        const id = slides[index]?.id;
        if (!id || slides.length <= 1) return;
        updateHeroSlides(current => current.filter(slide => slide.id !== id), true);
    };

    const moveHeroSlide = (index, direction) => {
        updateHeroSlides(slides => {
            const nextSlides = [...slides];
            const targetIndex = index + direction;
            if (targetIndex < 0 || targetIndex >= nextSlides.length) return nextSlides;
            [nextSlides[index], nextSlides[targetIndex]] = [nextSlides[targetIndex], nextSlides[index]];
            return nextSlides;
        }, true);
    };

    const toggleThemeGroup = (group, key) => {
        setTheme(prev => ({
            ...prev,
            [group]: { ...(prev[group] || {}), [key]: !prev[group]?.[key] }
        }));
    };

    const updateHomepageSection = (index, field, value) => {
        if (['type', 'sortOrder'].includes(field) && !themeCapabilities.sectionStructure.editable) return;
        if (!themeCapabilities.sections[editingTheme.homepageSections?.[index]?.type]?.editable) return;
        if (field === 'type' && !window.confirm('Change section type? Incompatible images, links and settings will be removed. You can undo this change.')) return;
        const change = ['type', 'isEnabled', 'sortOrder'].includes(field) ? commitPageChange : setEditingTheme;
        change(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map((section, i) => {
                if (i !== index || isHomepageSectionLocked(section)) return section;
                return field === 'type' ? convertSection(section, value) : { ...section, [field]: value };
            })
        }));
    };

    const updateHomepageSectionSetting = (index, key, value) => {
        const target = editingTheme.homepageSections?.[index];
        if (!target?.id || !themeCapabilities.sections[target.type]?.editable) return;
        setEditingTheme(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map(section => (
                section.id === target.id && section.type === target.type && (!isHomepageSectionLocked(section) || key === 'isLocked')
                    ? {
                        ...section,
                        ...(key === 'source' ? { source: value } : {}),
                        settings: {
                            ...section.settings,
                            [key]: value,
                            ...(key === 'source' && value?.type === 'manual' && Array.isArray(value.productIds)
                                ? { productIds: value.productIds } : {})
                        }
                    }
                    : section
            ))
        }));
    };

    const updateHomepageSectionMobileSetting = (index, key, value) => {
        if (!themeCapabilities.sections[editingTheme.homepageSections?.[index]?.type]?.editable) return;
        setEditingTheme(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map((section, i) => (
                i === index && !isHomepageSectionLocked(section)
                    ? { ...section, mobileSettings: { ...(section.mobileSettings || {}), [key]: value } }
                    : section
            ))
        }));
    };

    const updateHomepageSectionDesktopSetting = (index, key, value) => {
        if (!themeCapabilities.sections[editingTheme.homepageSections?.[index]?.type]?.editable) return;
        setEditingTheme(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map((section, i) => (
                i === index && !isHomepageSectionLocked(section)
                    ? { ...section, desktopSettings: { ...(section.desktopSettings || {}), [key]: value } }
                    : section
            ))
        }));
    };

    const updateFeaturedProductsSelection = (index, productId, checked) => {
        setEditingTheme(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map((section, i) => {
                if (i !== index || isHomepageSectionLocked(section)) return section;
                const currentIds = section.settings?.productIds || section.settings?.source?.productIds || [];
                if (checked && currentIds.length >= MANUAL_PRODUCT_LIMIT) return section;
                const nextIds = checked
                    ? [...new Set([...currentIds, productId])]
                    : withoutSelections(currentIds, productId);

                return {
                    ...section,
                    settings: {
                        ...(section.settings || {}),
                        productIds: nextIds,
                        source: { type: 'manual', productIds: nextIds }
                    },
                    source: { type: 'manual', productIds: nextIds }
                };
            })
        }));
    };

    const updateReviewSelection = (index, reviewId, checked) => {
        setEditingTheme(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map((section, i) => {
                if (i !== index || isHomepageSectionLocked(section)) return section;
                const currentIds = section.settings?.reviewIds || [];
                const nextIds = checked
                    ? [...new Set([...currentIds, reviewId])]
                    : withoutSelections(currentIds, reviewId);

                return {
                    ...section,
                    settings: {
                        ...(section.settings || {}),
                        mode: nextIds.length > 0 ? 'selectedReviews' : 'text',
                        reviewIds: nextIds
                    }
                };
            })
        }));
    };

    const getBannerImages = (section, key) => {
        const fallbackKey = key === 'desktopImages' ? 'desktopImage' : 'mobileImage';
        return [
            ...new Set([
                ...(Array.isArray(section.settings?.[key]) ? section.settings[key] : []),
                section.settings?.[fallbackKey]
            ].filter(Boolean))
        ].slice(0, 5);
    };

    const updateBannerImages = (index, key, images, { append = false, structural = false } = {}) => {
        const id = editingTheme.homepageSections?.[index]?.id;
        if (!id) return;
        const fallbackKey = key === 'desktopImages' ? 'desktopImage' : 'mobileImage';
        // Async uploads must apply to the latest theme, even after a reorder.
        const update = structural ? commitPageChange : setEditingTheme;
        update(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map(section => {
                if (section.id !== id || section.type !== 'Banner' || isHomepageSectionLocked(section)) return section;
                // A delayed upload can finish after a reorder or an image removal.
                const urls = append ? [...getBannerImages(section, key), ...images] : images;
                const nextImages = [...new Set(urls.filter(Boolean).map(String))].slice(0, 5);
                return {
                    ...section,
                    settings: { ...section.settings, [key]: nextImages, [fallbackKey]: nextImages[0] || '' },
                    mobileSettings: key === 'mobileImages'
                        ? { ...section.mobileSettings, image: nextImages[0] || '' }
                        : section.mobileSettings
                };
            })
        }));
    };

    const addBannerImageUrl = (index, key, url) => {
        if (!url) return;
        const section = editingTheme.homepageSections?.[index];
        const currentImages = getBannerImages(section || {}, key);
        if (currentImages.length >= 5) {
            toast.error('You can add up to 5 images.');
            return;
        }
        updateBannerImages(index, key, [...currentImages, url]);
    };

    const removeBannerImage = (index, key, imageIndex) => {
        const section = editingTheme.homepageSections?.[index];
        const images = getBannerImages(section || {}, key);

        updateBannerImages(index, key, images.filter((_, i) => i !== imageIndex), { structural: true });
    };

    const moveBannerImage = (index, key, imageIndex, direction) => {
        const section = editingTheme.homepageSections?.[index];
        const images = getBannerImages(section || {}, key);
        const targetIndex = imageIndex + direction;
        if (targetIndex < 0 || targetIndex >= images.length) return;
        [images[imageIndex], images[targetIndex]] = [images[targetIndex], images[imageIndex]];
        updateBannerImages(index, key, images, { structural: true });
    };

    // Assign the UI order before normalizing, which sorts persisted snapshots by sortOrder.
    const normalizeSectionOrder = sections => normalizeHomepageSections(
        sections.map((section, sortOrder) => ({ ...section, sortOrder }))
    );

    const moveSectionTo = (from, to) => {
        commitPageChange(prev => {
            const sections = [...(prev.homepageSections || [])];
            if (!canMoveSectionTo(sections, from, to, themeCapabilities)) return prev;
            const [moved] = sections.splice(from, 1);
            sections.splice(to, 0, moved);
            return { ...prev, homepageSections: normalizeSectionOrder(sections) };
        });
    };

    const moveHomepageSection = (index, direction) => moveSectionTo(index, index + direction);

    const duplicateHomepageSection = (index) => {
        if (!themeCapabilities.sectionStructure.editable) return;
        if (editingTheme.homepageSections?.length >= 30) return toast.error('Each page can have up to 30 sections.');
        const duplicateId = createBuilderSectionId(editingTheme.homepageSections?.[index]?.type);
        commitPageChange(prev => {
            const sections = [...(prev.homepageSections || [])];
            const source = sections[index];
            if (!source || isHomepageSectionLocked(source)) return prev;
            sections.splice(index + 1, 0, {
                ...source,
                _id: undefined,
                id: duplicateId,
                title: `${source.title || source.type} copy`,
                settings: { ...(source.settings || {}) },
                desktopSettings: { ...(source.desktopSettings || {}) },
                mobileSettings: { ...(source.mobileSettings || {}) },
                source: { ...(source.source || {}) },
                sortOrder: index + 1
            });
            return { ...prev, homepageSections: normalizeSectionOrder(sections) };
        });
        setActiveElement(`section:${duplicateId}`);
        setActiveGroup('sections');
    };

    const removeHomepageSection = (index) => {
        if (!themeCapabilities.sectionStructure.editable) return;
        commitPageChange(prev => ({
            ...prev,
            homepageSections: normalizeSectionOrder((prev.homepageSections || []).filter((section, i) => i !== index || isHomepageSectionLocked(section)))
        }));
        if (getSectionIndexFromSelection(activeElement, editingTheme) === index) {
            setActiveElement('sections');
            setActiveGroup('sections');
        }
    };

    const toggleHomepageSectionVisibility = (index, isEnabled) => {
        updateHomepageSection(index, 'isEnabled', isEnabled);
    };

    const toggleHomepageSectionLock = (index) => {
        if (!themeCapabilities.sections[editingTheme.homepageSections?.[index]?.type]?.editable) return;
        commitPageChange(prev => ({
            ...prev,
            homepageSections: (prev.homepageSections || []).map((section, i) => (
                i === index
                    ? { ...section, settings: { ...(section.settings || {}), isLocked: !isHomepageSectionLocked(section) } }
                    : section
            ))
        }));
    };

    const addHomepageSection = (preset = inlineSectionPresets[2], insertIndex = null) => {
        if (!themeCapabilities.sectionStructure.editable) return;
        if (editingTheme.homepageSections?.length >= 30) return toast.error('Each page can have up to 30 sections.');
        const safePreset = preset || inlineSectionPresets[2];
        const sectionId = createBuilderSectionId(safePreset.type);
        commitPageChange(prev => {
            const sections = [...(prev.homepageSections || [])];
            const targetIndex = insertIndex === null
                ? sections.length
                : Math.max(0, Math.min(Number(insertIndex) || 0, sections.length));

            sections.splice(targetIndex, 0, {
                id: sectionId,
                type: safePreset.type || 'FeaturedProducts',
                title: safePreset.title || safePreset.label || 'New section',
                isEnabled: safePreset.isEnabled !== false,
                sortOrder: targetIndex,
                settings: { ...(safePreset.settings || {}) },
                desktopSettings: { ...(safePreset.desktopSettings || {}) },
                mobileSettings: { ...(safePreset.mobileSettings || {}) },
                source: { ...(safePreset.source || {}) }
            });

            return { ...prev, homepageSections: normalizeSectionOrder(sections) };
        });
        setActiveGroup('sections');
        setActiveElement(`section:${sectionId}`);
        setLibraryRequest(0);
        setInspectorOpen(true);
        const newIndex = insertIndex ?? editingTheme.homepageSections?.length ?? 0;
        const field = ['FAQ', 'PromoBlock', 'TextBlock', 'Newsletter', 'TrustBadges'].includes(safePreset.type) ? 'settings.text' : 'title';
        setFieldRequest({ path: `homepageSections.${newIndex}.${field}`, revealOnly: true });
        setPreviewPage('home');
        setMobileWorkspace('edit');
    };

    const updateNavigation = (index, field, value) => {
        setTheme(prev => ({
            ...prev,
            navigation: (prev.navigation || []).map((item, i) => (
                i === index ? { ...item, [field]: value } : item
            ))
        }));
    };

    const normalizeNavigationOrder = (items) => items.map((item, index) => ({ ...item, sortOrder: index }));

    const addNavigation = () => {
        commitStructure(prev => ({
            ...prev,
            navigation: normalizeNavigationOrder([
                ...(prev.navigation || []),
                { label: 'New link', url: '/', isExternal: false, sortOrder: prev.navigation?.length || 0, children: [], megaMenu: false }
            ])
        }));
    };

    const addNavigationDropdown = () => {
        commitStructure(prev => ({
            ...prev,
            navigation: normalizeNavigationOrder([
                ...(prev.navigation || []),
                {
                    label: 'New dropdown',
                    url: '#',
                    isExternal: false,
                    sortOrder: prev.navigation?.length || 0,
                    megaMenu: true,
                    children: [
                        { label: 'Sub link', url: '/', isExternal: false, sortOrder: 0 }
                    ]
                }
            ])
        }));
    };

    const removeNavigation = (index) => {
        commitStructure(prev => ({
            ...prev,
            navigation: normalizeNavigationOrder((prev.navigation || []).filter((_, i) => i !== index))
        }));
    };

    const moveNavigation = (index, direction) => {
        commitStructure(prev => {
            const links = [...(prev.navigation || [])];
            const targetIndex = index + direction;
            if (targetIndex < 0 || targetIndex >= links.length) return prev;
            [links[index], links[targetIndex]] = [links[targetIndex], links[index]];
            return { ...prev, navigation: normalizeNavigationOrder(links) };
        });
    };

    const addNavigationChild = (index) => {
        commitStructure(prev => ({
            ...prev,
            navigation: (prev.navigation || []).map((item, i) => (
                i === index
                    ? {
                        ...item,
                        children: [
                            ...(item.children || []),
                            { label: 'Sub link', url: '/', isExternal: false, sortOrder: item.children?.length || 0 }
                        ]
                    }
                    : item
            ))
        }));
    };

    const updateNavigationChild = (index, childIndex, field, value) => {
        setTheme(prev => ({
            ...prev,
            navigation: (prev.navigation || []).map((item, i) => (
                i === index
                    ? {
                        ...item,
                        children: (item.children || []).map((child, c) => (
                            c === childIndex ? { ...child, [field]: value } : child
                        ))
                    }
                    : item
            ))
        }));
    };

    const removeNavigationChild = (index, childIndex) => {
        commitStructure(prev => ({
            ...prev,
            navigation: (prev.navigation || []).map((item, i) => (
                i === index
                    ? {
                        ...item,
                        children: (item.children || [])
                            .filter((_, c) => c !== childIndex)
                            .map((child, c) => ({ ...child, sortOrder: c }))
                    }
                    : item
            ))
        }));
    };

    const updatePolicy = (key, value) => {
        setTheme(prev => ({
            ...prev,
            policies: { ...prev.policies, [key]: value }
        }));
    };

    const resetPolicyToDefault = (key) => {
        const confirmed = window.confirm(`Reset ${POLICY_LABELS[key] || 'this policy'} to the default template? This will replace the current text in the editor.`);
        if (!confirmed) return;
        updatePolicy(key, getDefaultPolicyText(key, { storeName: shopName || 'this store' }));
    };

    const updateFooter = (key, value) => {
        setTheme(prev => ({
            ...prev,
            footer: { ...(prev.footer || {}), [key]: value }
        }));
    };

    const updateFooterLink = (index, field, value) => {
        setTheme(prev => ({
            ...prev,
            footer: {
                ...(prev.footer || {}),
                links: (prev.footer?.links || []).map((item, i) => (
                    i === index ? { ...item, [field]: value } : item
                ))
            }
        }));
    };

    const addFooterLink = () => {
        commitStructure(prev => ({
            ...prev,
            footer: {
                ...(prev.footer || {}),
                links: [
                    ...(prev.footer?.links || []),
                    { label: 'New link', url: '/', isExternal: false, sortOrder: prev.footer?.links?.length || 0 }
                ]
            }
        }));
    };

    const removeFooterLink = (index) => {
        commitStructure(prev => ({
            ...prev,
            footer: {
                ...(prev.footer || {}),
                links: (prev.footer?.links || [])
                    .filter((_, i) => i !== index)
                    .map((item, i) => ({ ...item, sortOrder: i }))
            }
        }));
    };

    const resetStyling = () => {
        // Reset styling by allowlist. Leave search verification, commercial
        // settings, merchant content and opaque extensions untouched.
        setTheme(prev => loadBuilderTheme({
            ...prev,
            preset: defaultTheme.preset,
            presentationVariant: defaultTheme.presentationVariant,
            fontFamily: defaultTheme.fontFamily,
            productGridStyle: defaultTheme.productGridStyle,
            colors: defaultTheme.colors,
            header: defaultTheme.header,
            typography: defaultTheme.typography,
            layout: defaultTheme.layout,
            productCard: defaultTheme.productCard,
            mobile: defaultTheme.mobile,
            checkoutBranding: {
                ...prev.checkoutBranding,
                buttonStyle: defaultTheme.checkoutBranding.buttonStyle
            }
        }));
        toast.success('Default styling restored in your draft.');
    };

    const applyBuilderSnapshot = (snapshot) => {
        const parsed = safeParseSnapshot(snapshot);
        if (!parsed) return false;

        // Discarding a recovery copy can leave the editor at the same
        // snapshot. In that case no history effect will run to clear a skip.
        historyModeRef.current = snapshot === currentSnapshot ? 'record' : 'skip';
        const nextTheme = loadBuilderTheme(parsed.theme || {});
        setTheme(nextTheme);
        setSearchAliases(Array.isArray(parsed.searchAliases) ? parsed.searchAliases : []);
        setCustomDomain(parsed.customDomain || { domain: '' });
        setStorewideDiscount(Number(parsed.storewideDiscount) || 0);
        return true;
    };

    const undoBuilderChange = () => {
        if (!canUndo) return;
        const pending = lastHistorySnapshotRef.current !== currentSnapshot;
        const previousSnapshot = pending ? lastHistorySnapshotRef.current : editorHistory.past[editorHistory.past.length - 1];
        if (!applyBuilderSnapshot(previousSnapshot)) return;

        setEditorHistory(prev => ({
            past: pending ? prev.past : prev.past.slice(0, -1),
            future: pending ? [currentSnapshot] : [currentSnapshot, ...prev.future].slice(0, HISTORY_LIMIT)
        }));
    };

    const redoBuilderChange = () => {
        if (!canRedo || lastHistorySnapshotRef.current !== currentSnapshot) return;
        const nextSnapshot = editorHistory.future[0];
        if (!applyBuilderSnapshot(nextSnapshot)) return;

        setEditorHistory(prev => ({
            past: [...prev.past, currentSnapshot].slice(-HISTORY_LIMIT),
            future: prev.future.slice(1)
        }));
    };

    // Reaching the published version by typing, Undo or history preview must
    // offer the same choice before deleting a scheduled draft.
    function confirmScheduledReversion() {
        if (!scheduledSnapshot || scheduledSnapshot === currentSnapshot) return true;
        const label = scheduledHeadline ? `“${scheduledHeadline}”` : 'your draft';
        if (window.confirm(`Return to the live store? This will discard the saved draft and skip publishing ${label} on ${formatSchedule(schedule.entry.publishAt)}. Cancel to keep the scheduled draft.`)) return true;
        if (editorHistory.future[0] === scheduledSnapshot && lastHistorySnapshotRef.current === currentSnapshot) redoBuilderChange();
        else applyBuilderSnapshot(scheduledSnapshot);
        return false;
    }

    const discardDraft = async () => {
        if (busy || uploading || (!hasUnsavedChanges && !recoveryDraft)) return;
        if (!window.confirm('Discard the saved draft and this device’s recovery copy? Your live store will stay unchanged.')) return;
        setResolvingDraft(true);
        try {
            await autosave.clearRecovery({ localSnapshot: recoveryDraft?.localSnapshot });
            applyBuilderSnapshot(initialSnapshot);
            lastHistorySnapshotRef.current = initialSnapshot;
            setEditorHistory({ past: [], future: [] });
            setRecoveryDraft(null);
            setThemeConflict(null);
            toast.success('Unpublished changes discarded.');
        } catch (error) {
            if (error.response?.status === 409) setThemeConflict(error.response.data);
            toast.error(error.response?.data?.error || 'Could not discard the draft. Your copy is still here.');
        } finally {
            setResolvingDraft(false);
        }
    };

    const restoreRecoveryVersion = async (choice, recovered) => {
        if (!recoveryDraft || busy) return;
        const { server, choices, localSnapshot } = recoveryDraft;
        const snapshot = stableStringify(recovered);
        const replace = choice.stale || choice.source === 'local';
        if (choices.length > 1 && !window.confirm('Use this copy as the working draft and replace the other recovery copy?')) return;
        setResolvingDraft(true);
        try {
            let receipt = server;
            if (replace) {
                receipt = await autosave.recover({
                    ...recovered, basedOnRevision: themeRevision,
                    ...(server?.stale ? { recoverFromRevision: server.basedOnRevision } : {})
                }, snapshot);
            }
            if (applyBuilderSnapshot(snapshot)) {
                autosave.acknowledgeServerDraft(snapshot, receipt.updatedAt, localSnapshot);
                setRecoveryDraft(null);
                setThemeConflict(null);
                toast.success('Draft restored. Review your changes before publishing.');
            }
        } catch (error) {
            if (error.response?.status === 409) setThemeConflict(error.response.data);
            toast.error(error.response?.data?.error || 'Draft recovery failed. Your original copy is still available.');
        } finally {
            setResolvingDraft(false);
        }
    };

    const saveDraftNow = async () => {
        if (!hasUnsavedChanges || busy || recoveryDraft) return;
        try {
            const saved = await autosave.saveNow();
            if (!saved) return;

            toast.success('Draft saved. Your live store is unchanged.');
        } catch (err) {
            toast.error(err.response?.data?.error || 'Draft could not be saved. Keep this page open and retry.');
        }
    };

    const reloadPublishedVersion = async () => {
        if (busy || uploading) return;
        if (hasUnsavedChanges && !window.confirm(autosave.hasBackup()
            ? 'Reload the live store? Saved drafts and recovery copies will be kept.'
            : 'Your latest changes have no saved copy. Reload and lose those changes? Cancel to stay and retry saving.')) return;
        setResolvingDraft(true);
        try {
            await autosave.pause();
            reloadRequested.current = true;
            const refreshed = await reloadBootstrap({ keepCurrent: true });
            if (!refreshed) return;
            setThemeConflict(null);
            toast.success('Published Store Builder settings reloaded.');
        } catch {
            reloadRequested.current = false;
            toast.error('Could not reload the published Store Builder settings.');
        } finally {
            autosave.resume();
            setResolvingDraft(false);
        }
    };

    const focusValidationError = (error) => {
        if (!canUsePages && /^(customPages|savedSections)/.test(error.path || '')) {
            toast.error('Custom pages and saved sections require full Store Builder access.');
            return;
        }
        setIssuesOpen(false);
        setReadinessOpen(false);
        const target = pageField(error.path || '', theme);
        const path = target?.path ?? error.path ?? '';
        if (target && error.path.endsWith('.sections')) {
            switchPage(target.page.id);
            setMobileWorkspace('edit');
            return;
        }
        if (target && !path) {
            setWorkspaceAction({ kind: 'page', page: target.page });
            return;
        }
        if (path.startsWith('savedSections')) {
            setWorkspaceAction({ kind: 'library' });
            return;
        }
        const field = settingsIndex.find(item => item.path === path);
        const sectionMatch = path.match(/^homepageSections\.(\d+)/);
        if (sectionMatch) {
            const index = Number(sectionMatch[1]);
            const sections = target ? target.page.sections : theme.homepageSections;
            setPageId(target?.page.id || '');
            setPreviewPage('home');
            selectEditorTarget(getSectionSelectionId(sections?.[index], index));
        } else {
            if (path.startsWith('hero.') || path.startsWith('allProducts.')) setPageId('');
            const slideField = path.match(/^hero\.bannerSlides\.(\d+)\./);
            if (slideField) setSelectedSlideId(slides[Number(slideField[1])]?.id);
            selectSettingsGroup(field?.group || error.group || 'brand');
        }
        if (path.startsWith('colors.')) {
            setColorSearch('');
            setColorMode(path === 'colors.brand.primary' ? 'quick' : field?.colorSection ? 'sections' : 'advanced');
            setAdvancedColorsOpen(true);
            if (field?.colorSection) setOpenColorSection(field.colorSection);
        }
        setFieldRequest({ path, id: ++focusSequence.current });
    };

    const previewRevision = async (revisionId) => {
        if (recoveryDraft || busy || uploading) return;
        if (hasUnsavedChanges && !window.confirm('Replace the current draft with this historical revision for preview?')) return;
        const request = ++previewRequest.current;
        try {
            const { data } = await API.get(`/store-builder/admin/revisions/${revisionId}`);
            if (request !== previewRequest.current) return;
            const revision = data.data;
            if (revision.basedOnRevision !== themeRevision) {
                setThemeConflict({ latestRevision: revision.basedOnRevision });
                return;
            }
            const snapshot = stableStringify({
                theme: loadBuilderTheme(revision.theme || {}),
                searchAliases: revision.searchAliases || [],
                customDomain: revision.customDomain || { domain: '' },
                storewideDiscount: Number(revision.storewideDiscount) || 0
            });
            if (snapshot === currentSnapshot) return;
            if (!applyBuilderSnapshot(snapshot)) return;
            recordWorkspaceSnapshot(snapshot);
            toast.success(`Revision ${revision.revision} loaded as an unpublished draft.`);
        } catch (err) {
            if (request !== previewRequest.current) return;
            toast.error(err.response?.data?.error || 'Could not load this revision.');
        }
    };

    const restoreRevision = async (revisionId) => {
        if (busy || recoveryDraft || uploading) return;
        setSaving(true);
        try {
            const { data: historical } = await API.get(`/store-builder/admin/revisions/${revisionId}`);
            if (historical.data.basedOnRevision !== themeRevision) {
                setThemeConflict({ latestRevision: historical.data.basedOnRevision });
                return;
            }
            const summary = publicationChanges(safeParseSnapshot(initialSnapshot), historical.data)
                .map(change => `${change.area} · ${change.message}`).join('\n');
            if (!window.confirm(`Publish revision ${historical.data.revision} immediately as a new live version? This replaces the current draft.\n\n${summary}`)) return;
            const expectedDraftUpdatedAt = await autosave.pause();
            const { data } = await API.post(`/store-builder/admin/revisions/${revisionId}/restore`, {
                expectedRevision: themeRevision, expectedShopId: hydratedShopKey, expectedDraftUpdatedAt
            });
            const savedShop = data.data;
            const nextTheme = loadBuilderTheme(savedShop.theme || {});
            const nextSearchAliases = Array.isArray(savedShop.searchAliases) ? savedShop.searchAliases : [];
            const nextDomain = savedShop.customDomain || { domain: '' };
            const nextDiscount = Number(savedShop.storewideDiscount) || 0;
            const snapshot = stableStringify({ theme: nextTheme, searchAliases: nextSearchAliases, customDomain: nextDomain, storewideDiscount: nextDiscount });

            setTheme(nextTheme);
            setSearchAliases(nextSearchAliases);
            setCustomDomain(nextDomain);
            setStorewideDiscount(nextDiscount);
            setThemeRevision(Number(savedShop.themeRevision || themeRevision + 1));
            setInitialSnapshot(snapshot);
            setLastPublishedAt(savedShop.lastPublishedAt || new Date().toISOString());

            lastHistorySnapshotRef.current = snapshot;
            setEditorHistory({ past: [], future: [] });
            await autosave.clearRecovery({ clearServer: false });
            if (savedShop.revisionRecord?._id) setRevisions(prev => [savedShop.revisionRecord, ...prev].slice(0, 20));
            const refreshed = await reloadBootstrap({ keepCurrent: true }).catch(() => null);
            if (refreshed?.revisions) setRevisions(refreshed.revisions);
            setPublishWarnings(publicationWarnings(savedShop));
            toast.success('Historical revision restored and published as a new revision.');
        } catch (err) {
            if (err.response?.status === 409) {
                setThemeConflict(err.response.data);
                toast.error('A newer revision exists. Your draft was not overwritten.');
            } else {
                toast.error(err.response?.data?.error || 'Could not restore this revision.');
            }
        } finally {
            autosave.resume();
            setSaving(false);
        }
    };

    const handleLogoUpload = async (input, target = 'storefront', onUploaded) => {
        const file = input instanceof File ? input : input.target.files?.[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('logo', file);
        formData.append('target', target);
        const request = { shopKey: hydratedShopKey, target, original: brandImage(theme, target) };
        pendingLogo.current = request;
        setUploadingLogo(true);

        try {
            const { data } = await API.post('/store-builder/admin/logo', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            const url = data.data?.url;
            if (!url) throw new Error('Upload did not return a logo URL');

            if (pendingLogo.current !== request || request.superseded) {
                toast('Upload finished. Your newer image choice was kept.');
                return false;
            }
            if (onUploaded) onUploaded(url);
            else if (target === 'checkout') setThemeGroup('checkoutBranding', 'logoUrl', url);
            else if (target === 'favicon') setTheme(prev => ({ ...prev, faviconUrl: url }));
            else setTheme(prev => ({ ...prev, logoUrl: url }));
            toast.success(target === 'favicon' ? 'Browser icon uploaded' : 'Logo uploaded');
            return true;
        } catch (err) {
            toast.error(err.response?.data?.error || err.message || 'Failed to upload logo');
        } finally {
            if (pendingLogo.current === request) {
                pendingLogo.current = null;
                setUploadingLogo(false);
            }
            if (input.target) input.target.value = '';
        }
    };

    const handleThemeImageUpload = async (input, onUploaded, field) => {
        const file = input instanceof File ? input : input.target.files?.[0];
        if (!file) return;

        const target = field && { ...field, pageId: page?.id };
        const request = { target, shopKey: hydratedShopKey, original: target && imageAtTarget(theme, slides, target) };
        pendingImage.current = request;

        const formData = new FormData();
        formData.append('image', file);
        setUploadingThemeImage(true);

        try {
            const { data } = await API.post('/store-builder/admin/image', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            const url = data.data?.url;
            if (!url) throw new Error('Upload did not return an image URL');

            if (pendingImage.current !== request || request.superseded) {
                toast('Image uploaded. Your newer changes were kept.');
                return false;
            }
            onUploaded(url, data.data || {});
            toast.success('Image uploaded');
            return true;
        } catch (err) {
            toast.error(err.response?.data?.error || err.message || 'Failed to upload image');
        } finally {
            if (pendingImage.current === request) {
                pendingImage.current = null;
                setUploadingThemeImage(false);
            }
            if (input.target) input.target.value = '';
        }
    };

    const handleBannerImagesUpload = async (event, sectionIndex, key) => {
        const files = Array.from(event.target.files || []);
        if (files.length === 0) return;

        const section = editingTheme.homepageSections?.[sectionIndex];
        const currentImages = getBannerImages(section || {}, key);
        const availableSlots = Math.max(0, 5 - currentImages.length);
        const uploadFiles = files.slice(0, availableSlots);

        if (availableSlots === 0) {
            toast.error('You can add up to 5 images.');
            event.target.value = '';
            return;
        }
        if (files.length > availableSlots) {
            toast.error(`Only ${availableSlots} more image${availableSlots === 1 ? '' : 's'} can be added.`);
        }

        setUploadingThemeImage(true);
        try {
            const results = await Promise.allSettled(uploadFiles.map(async file => {
                const formData = new FormData();
                formData.append('image', file);
                const { data } = await API.post('/store-builder/admin/image', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                if (!data.data?.url) throw new Error('Upload did not return an image URL');
                return data.data;
            }));
            const uploadedAssets = results.filter(result => result.status === 'fulfilled').map(result => result.value);
            const uploadedUrls = uploadedAssets.map(asset => asset.url);
            const failedCount = results.length - uploadedUrls.length;
            updateBannerImages(sectionIndex, key, uploadedUrls, { append: true });
            if (uploadedUrls.length > 0) toast.success(`${uploadedUrls.length} banner image${uploadedUrls.length === 1 ? '' : 's'} uploaded`);
            if (failedCount > 0) toast.error(`${failedCount} image upload${failedCount === 1 ? '' : 's'} failed. Successful uploads were kept in this draft.`);
        } catch (err) {
            toast.error(err.response?.data?.error || err.message || 'Failed to upload banner images');
        } finally {
            setUploadingThemeImage(false);
            event.target.value = '';
        }
    };

    const handleSave = () => {
        if (recoveryDraft || busy || uploading) return;
        if (validation.length > 0) {
            toast.error(validation[0]);
            return;
        }
        if (!hasUnsavedChanges) {
            toast('There are no unpublished Store Builder changes.');
            return;
        }
        setPublishError('');
        setPublishReviewOpen(true);
    };

    const publishChanges = async () => {
        if (saving) return;
        setPublishError('');
        setSaving(true);
        try {
            const payload = {
                theme,
                searchAliases,
                storewideDiscount: Math.max(0, Math.min(100, Number(storewideDiscount) || 0)),
                expectedRevision: themeRevision,
                expectedShopId: hydratedShopKey
            };
            payload.expectedDraftUpdatedAt = await autosave.pause();
            const { data } = await API.patch('/store-builder/admin', payload);
            const savedShop = data.data || {};
            const hasSavedTheme = savedShop.theme && Object.keys(savedShop.theme).length > 0;
            const nextTheme = hasSavedTheme ? loadBuilderTheme(savedShop.theme) : theme;
            const nextSearchAliases = Array.isArray(savedShop.searchAliases) ? savedShop.searchAliases : searchAliases;
            const nextDomain = savedShop.customDomain || customDomain;
            const nextDiscount = Number(savedShop.storewideDiscount ?? payload.storewideDiscount) || 0;
            const nextShopKey = String(savedShop._id || savedShop.id || savedShop.subdomain || hydratedShopKey || '');

            if (savedShop.planAccess) setPlanAccess(savedShop.planAccess);
            setHydratedShopKey(nextShopKey);
            setTheme(nextTheme);
            setSearchAliases(nextSearchAliases);
            setCustomDomain(nextDomain);
            setStorewideDiscount(nextDiscount);
            const publishedSnapshot = stableStringify({ theme: nextTheme, searchAliases: nextSearchAliases, customDomain: nextDomain, storewideDiscount: nextDiscount });
            const publishedAt = savedShop.lastPublishedAt || new Date().toISOString();
            const nextRevision = Number(savedShop.themeRevision ?? themeRevision + 1);
            setInitialSnapshot(publishedSnapshot);

            setLastPublishedAt(publishedAt);
            setThemeRevision(nextRevision);
            if (savedShop.revisionRecord?._id) {
                setRevisions(prev => [savedShop.revisionRecord,
                    ...prev.filter(item => Number(item.revision) !== nextRevision)].slice(0, 20));
            } else {
                const refreshed = await reloadBootstrap({ keepCurrent: true }).catch(() => null);
                if (refreshed?.revisions) setRevisions(refreshed.revisions);
            }
            lastHistorySnapshotRef.current = publishedSnapshot;
            setEditorHistory({ past: [], future: [] });
            setPublishReviewOpen(false);
            setThemeConflict(null);

            await autosave.clearRecovery({ clearServer: false });
            setPublishWarnings(publicationWarnings(savedShop));
            if (!hasSavedTheme) {
                toast('Store design published, but the server did not return the full theme. Keeping your current preview visible.');
            } else {
                toast.success('Store design published. Your preview is up to date.');
            }
        } catch (err) {
            if (err.response?.status === 409 && err.response?.data?.code === 'DRAFT_CONFLICT') {
                setThemeConflict(err.response.data);
                setPublishReviewOpen(false);
                toast.error('Another editor changed this draft. Reload to review it before publishing.');
                return;
            }
            if (err.response?.status === 409 && err.response?.data?.code === 'THEME_CONFLICT') {
                setThemeConflict({
                    latestRevision: err.response.data.latestRevision,
                    lastPublishedAt: err.response.data.lastPublishedAt,
                    message: err.response.data.error || err.response.data.message
                });
                setPublishReviewOpen(false);
                toast.error('A newer storefront version was published. Your draft is still safe.');
                return;
            }
            if (!err.response || err.response.status >= 500) {
                setPublishReviewOpen(false);
                setThemeConflict({ message: 'Publication status is uncertain. Reload and check version history before retrying.' });
                return;
            }
            const message = err.response?.data?.error || err.response?.data?.message;
            setPublishError(typeof message === 'string' && message ? message : 'Publishing failed. Review your draft before trying again.');
        } finally {
            autosave.resume();
            setSaving(false);
        }
    };

    useEffect(() => {
        const handleShortcuts = (event) => {
            if (tool || document.querySelector('dialog[open]') || busy || recoveryDraft || publishReviewOpen || historyOpen || issuesOpen || themeGalleryOpen || setupOpen || readinessOpen || shopperMode) return;
            const target = event.target;
            const isEditable = target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);
            const commandKey = event.metaKey || event.ctrlKey;
            if (!commandKey) return;

            const key = event.key.toLowerCase();
            if (!isEditable && key === 'z' && !event.shiftKey) {
                event.preventDefault();
                undoBuilderChange();
            }

            if (!isEditable && ((key === 'z' && event.shiftKey) || key === 'y')) {
                event.preventDefault();
                redoBuilderChange();
            }

            if (key === 's') {
                event.preventDefault();
                if (!saving && validation.length === 0) handleSave();
            }
        };

        window.addEventListener('keydown', handleShortcuts);
        return () => window.removeEventListener('keydown', handleShortcuts);
    });

    const renderPanel = () => {
        if (selectedPlanRestriction) {
            return (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-5">
                    <div className="flex items-start gap-3">
                        <Lock className="mt-0.5 h-5 w-5 text-blue-700" />
                        <div>
                            <h3 className="font-black text-slate-950">Available with Growth</h3>
                            <p className="mt-1 text-sm leading-6 text-slate-600">{selectedPlanRestriction}</p>
                            <a href="/dashboard/billing" className="mt-3 inline-flex rounded-lg bg-slate-950 px-4 py-2 text-sm font-black text-white hover:bg-indigo-700">
                                View plans
                            </a>
                        </div>
                    </div>
                </div>
            );
        }
        if (isStudio(theme.presentationVariant) && ['layout','products','mobile'].includes(activeGroup) && planAccess?.storeBuilderAccess === 'full') {
            return <StudioEditor key={theme.presentationVariant} group={activeGroup} theme={theme} setTheme={setTheme} products={availableProducts} onProducts={mergeProductCache}/>;
        }
        switch (activeGroup) {
            case 'brand':
                return (
                    <Suspense fallback={<div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-slate-100" />}>
                        <BrandEditor theme={theme} setTheme={setTheme} uploadingLogo={uploadingLogo} onLogoUpload={handleLogoUpload} />
                    </Suspense>
                );
            case 'colors':
                return (
                    <ColorEditor
                        planAccess={planAccess}
                        theme={theme}
                        colorMode={colorMode}
                        setColorMode={setColorMode}
                        colorSearch={colorSearch}
                        setColorSearch={setColorSearch}
                        openColorSection={openColorSection}
                        setOpenColorSection={setOpenColorSection}
                        advancedColorsOpen={advancedColorsOpen}
                        setAdvancedColorsOpen={setAdvancedColorsOpen}
                        getThemeColor={getThemeColor}
                        getContrastWarning={getContrastWarning}
                        setColorPath={setColorPath}
                        setMainBrandColor={setMainBrandColor}
                        applyBrandColor={applyBrandColor}
                        resetColorPalette={resetColorPalette}
                        applyColorSet={applyColorSet}
                        resetColorGroup={resetColorGroup}
                        setColor={setColor}
                    />
                );
            case 'typography':
                return (
                    <TypographyEditor theme={theme} setThemeGroup={setThemeGroup} />
                );
            case 'layout':
                return (
                    <LayoutEditor theme={theme} setTheme={setTheme} setThemeGroup={setThemeGroup} capabilities={themeCapabilities} />
                );
            case 'navigation':
                return (
                    <NavigationEditor
                        collections={collections}
                        theme={theme}
                        setTheme={setTheme}
                        uploadingLogo={uploadingLogo}
                        onLogoUpload={handleLogoUpload}
                        addNavigation={addNavigation}
                        addNavigationDropdown={addNavigationDropdown}
                        moveNavigation={moveNavigation}
                        removeNavigation={removeNavigation}
                        updateNavigation={updateNavigation}
                        addNavigationChild={addNavigationChild}
                        updateNavigationChild={updateNavigationChild}
                        removeNavigationChild={removeNavigationChild}
                        capabilities={themeCapabilities}
                    />
                );
            case 'hero':
                return (
                    <HeroEditor
                        key={fieldRequest?.id}
                        focusPath={fieldRequest?.path}
                        heroSelection={heroSelection}
                        theme={{ ...theme, hero: editingHero }}
                        uploadingThemeImage={uploadingThemeImage}
                        setThemeGroup={setThemeGroup}
                        addHeroSlide={addHeroSlide}
                        updateHeroSlide={updateHeroSlide}
                        moveHeroSlide={moveHeroSlide}
                        removeHeroSlide={removeHeroSlide}
                        handleThemeImageUpload={handleThemeImageUpload}
                        capabilities={themeCapabilities}
                    />
                );
            case 'seo':
                return (
                    <SeoStatusEditor health={storeSeoHealth} />
                );
            case 'products':
                return (
                    <ProductCardsEditor
                        theme={theme}
                        setThemeGroup={setThemeGroup}
                        toggleThemeGroup={toggleThemeGroup}
                    />
                );
            case 'sections':
                return (
                    <DynamicSectionsEditor
                        key={`${pageId}:${activeElement}:${libraryRequest}`}
                        initiallyOpenLibrary={activeElement === 'sections' && libraryRequest > 0}
                        pageTitle={page?.title}
                        onSaveSection={themeCapabilities.sectionStructure.editable ? section => setWorkspaceAction({ kind: 'save', section }) : undefined}
                        onSavedSections={themeCapabilities.sectionStructure.editable ? () => setWorkspaceAction({ kind: 'library' }) : undefined}
                        collections={collections}
                        theme={editingTheme}
                        activeElement={activeElement}
                        availableProducts={availableProducts}
                        availableReviews={availableReviews}
                        productCategories={productCategories}
                        productPicker={productPicker}
                        changeProductSearch={changeProductSearch}
                        reviewPicker={reviewPicker}
                        changeReviewSearch={changeReviewSearch}
                        uploadingThemeImage={uploadingThemeImage}
                        handleThemeImageUpload={handleThemeImageUpload}
                        addHomepageSection={addHomepageSection}
                        toggleHomepageSectionLock={toggleHomepageSectionLock}
                        updateHomepageSection={updateHomepageSection}
                        getBannerImages={getBannerImages}
                        handleBannerImagesUpload={handleBannerImagesUpload}
                        removeBannerImage={removeBannerImage}
                        moveBannerImage={moveBannerImage}
                        addBannerImageUrl={addBannerImageUrl}
                        updateBannerImages={updateBannerImages}
                        updateHomepageSectionSetting={updateHomepageSectionSetting}
                        updateHomepageSectionDesktopSetting={updateHomepageSectionDesktopSetting}
                        updateHomepageSectionMobileSetting={updateHomepageSectionMobileSetting}
                        loadProductOptions={loadProductOptions}
                        updateFeaturedProductsSelection={updateFeaturedProductsSelection}
                        loadReviewOptions={loadReviewOptions}
                        updateReviewSelection={updateReviewSelection}
                        capabilities={themeCapabilities}
                    />
                );
            case 'checkout':
                return (
                    <CheckoutEditor theme={theme} shopName={shopName} uploadingLogo={uploadingLogo} onLogoUpload={handleLogoUpload} setThemeGroup={setThemeGroup} />
                );
            case 'mobile':
                return (
                    <MobileEditor planAccess={planAccess} theme={theme} setThemeGroup={setThemeGroup} toggleThemeGroup={toggleThemeGroup} />
                );
            case 'footer':
                return (
                    <FooterEditor collections={collections} theme={theme} updateFooter={updateFooter} addFooterLink={addFooterLink} removeFooterLink={removeFooterLink} updateFooterLink={updateFooterLink} />
                );
            case 'policies':
                return (
                    <PoliciesEditor theme={theme} shopName={shopName} updatePolicy={updatePolicy} resetPolicyToDefault={resetPolicyToDefault} />
                );
            default:
                return null;
        }
    };

    if (loading) {
        return (
            <div className="p-6">
                <AdminLoadingState
                    title="Loading store builder"
                    description="We are preparing your theme settings, products, reviews, sections, and live preview."
                />
            </div>
        );
    }

    if (bootstrapError && !bootstrap?.shop) {
        return (
            <div className="p-6">
                <AdminErrorState
                    title="Store Builder could not load"
                    description={bootstrapError}
                    onRetry={() => reloadBootstrap().catch(() => {})}
                />
            </div>
        );
    }

    return (
        <StoreBuilderShell busy={busy}>
            <MediaContext.Provider value={{ api: API, uploadLogo: handleLogoUpload, uploadImage: handleThemeImageUpload, disabled: busy || uploading || Boolean(recoveryDraft) }}>
            <StoreBuilderHeader
                hasUnsavedChanges={hasUnsavedChanges}
                statusLabel={hasUnsavedChanges ? 'Unsaved changes' : 'Published'}
                lastSavedLabel={formatBuilderDate(autosave.lastSavedAt)}
                recoveryPending={Boolean(recoveryDraft)}
                lastPublishedLabel={formatBuilderDate(lastPublishedAt) || publishedVersionLabel}
                canUndo={canUndo}
                canRedo={canRedo}
                saving={busy}
                uploading={uploading}
                validationCount={validation.length}
                onUndo={undoBuilderChange}
                onRedo={redoBuilderChange}
                onResetStyling={resetStyling}
                onRestorePublished={discardDraft}
                onSaveDraft={saveDraftNow}
                onReload={reloadPublishedVersion}
                onSave={handleSave}
                onOpenIssues={() => setIssuesOpen(true)}
                onOpenHistory={() => setHistoryOpen(true)}
                onOpenTool={setTool}
                onOpenThemes={() => setThemeGalleryOpen(true)}
                liveStoreUrl={liveStoreUrl}
                autosaveStatus={autosave.status}
                revision={themeRevision}
                conflict={themeConflict}
                shopperMode={shopperMode}
                onToggleShopper={toggleShopper}
                inspectorOpen={inspectorOpen}
                onOpenInspector={() => setInspectorOpen(true)}
            />

            {autosave.status === 'remove-error' && !hasUnsavedChanges &&
                <div role="alert" className="flex flex-wrap items-center gap-3 bg-rose-50 px-4 py-2 text-sm text-rose-900">
                    Your previous draft may still be saved and any scheduled publication could still go live.
                    <button type="button" onClick={autosave.reconcilePublished} className="min-h-11 font-bold underline">Retry removal</button>
                </div>}
            {schedule.entry && <div>
                <ScheduleNotice entry={schedule.entry} revision={themeRevision} onOpen={() => setTool('schedule')} onReload={reloadPublishedVersion} />
            </div>}
            {publishWarnings.length > 0 && (
                <div role="alert" className="m-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                    <strong>Published with warnings</strong>
                    {publishWarnings.map(warning => <p key={warning}>{warning}</p>)}
                    <button type="button" className="mt-2 underline" onClick={() => setPublishWarnings([])}>Dismiss warnings</button>
                </div>
            )}

            {recoveryDraft && (
                <DraftRecovery key={recoveryDraft.server?.updatedAt || themeRevision} recovery={recoveryDraft}
                    revision={themeRevision} onRestore={restoreRecoveryVersion} onDiscard={discardDraft} />
            )}

            {themeConflict && (
                <div className="mx-auto max-w-[1600px] px-4 pt-4">
                    <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <p className="text-sm font-black text-amber-950">{themeConflict.latestRevision != null ? 'A newer storefront revision exists' : 'Review before publishing'}</p>
                            <p className="mt-1 text-xs leading-5 text-amber-800">
                                {themeConflict.message || themeConflict.error || 'Reload to compare your draft with the current storefront.'}
                            </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                            <BuilderButton type="button" variant="secondary" onClick={() => setThemeConflict(null)}>Keep editing</BuilderButton>
                            <BuilderButton type="button" onClick={reloadPublishedVersion}>Reload published version</BuilderButton>
                        </div>
                    </div>
                </div>
            )}

            <div inert={Boolean(recoveryDraft)} className="sb-workspace-grid"
                data-shopper={shopperMode} data-inspector={inspectorOpen && !recoveryDraft}
                data-workspace={mobileWorkspace}>
                <StoreBuilderSidebar
                    shortcutsDisabled={shortcutsDisabled}
                    onOpenAssistant={openAssistant}
                    onOpenDesign={openDesign}
                    onAddSection={openSectionLibrary}
                    mobileWorkspace={mobileWorkspace}
                    activeElement={activeElement}
                    activeGroup={activeGroup}
                    selectEditorTarget={selectEditorTarget}
                    selectSettingsGroup={selectSettingsGroup}
                    validation={pageIssues}
                    planAccess={planAccess}
                    theme={editingTheme}
                    pageTitle={page?.title}
                    pageTools={canUsePages && themeCapabilities.sectionStructure.editable ? <PageTools page={page} pages={theme.customPages || []}
                        saved={theme.savedSections || []} onSwitch={switchPage} onOpen={setWorkspaceAction} />
                        : !!theme.customPages?.length && <p className="p-3 text-xs text-slate-600">
                            Your custom pages are saved. They stay hidden and read-only until full Store Builder access is restored.
                        </p>}
                    seoHealth={storeSeoHealth}
                    setupTools={<SetupTools key={hydratedShopKey} shopKey={hydratedShopKey} readiness={readiness}
                        firstVisit={Boolean(hydratedShopKey) && !themeRevision && !lastPublishedAt && !recoveryDraft}
                        onSetup={() => { setShopperMode(false); setSetupOpen(true); }} onCheck={() => setReadinessOpen(true)} />}
                    settingResults={settingMatches.length ? <SettingResults matches={settingMatches} onSelect={focusValidationError} /> : null}
                    onSettingSearchChange={setSettingQuery}
                    moveSectionTo={moveSectionTo}
                    onMoveSection={moveHomepageSection}
                    onDuplicateSection={duplicateHomepageSection}
                    onToggleSectionVisibility={toggleHomepageSectionVisibility}
                    onRemoveSection={removeHomepageSection}
                />

                <main className="contents">
                    <Suspense fallback={<section className={`${mobileWorkspace === 'preview' ? 'block' : 'hidden'} order-1 min-h-[640px] animate-pulse rounded-lg border border-slate-200 bg-slate-100 xl:block 2xl:order-2`} aria-label="Loading storefront preview" />}>
                        <StoreBuilderPreviewPanel
                            heroSelection={heroSelection}
                            shopKey={hydratedShopKey}
                            collections={collections}
                            setTheme={commitPageChange}
                            page={page}
                            onSwitchPage={switchPage}
                            shopperMode={shopperMode}
                            setShopperMode={toggleShopper}
                            onMoveSection={canAddSection ? moveHomepageSection : undefined}
                            previewCatalog={bootstrap?.previewCatalog}
                            trustedBadge={bootstrap?.shop?.trustedBadge}
                            shopVerification={bootstrap?.shop?.shopVerification}
                            planAccess={planAccess}
                            branding={bootstrap?.shop?.previewBranding}
                            mobileWorkspace={mobileWorkspace}
                            previewPages={previewPages}
                            previewPage={previewPage}
                            setPreviewPage={setPreviewPage}
                            device={device}
                            setDevice={setDevice}
                            theme={!canUsePages || shopperMode ? accessibleTheme : editingTheme}
                            onEmptySectionsChange={setEmptySectionKey}
                            storewideDiscount={storewideDiscount}
                            shopName={shopName}
                            availableProducts={availableProducts}
                            productCategories={productCategories}
                            productCategoryDetails={productCategoryDetails}
                            availableReviews={availableReviews}
                            activeElement={activeElement}
                            selectEditorTarget={selectEditorTarget}
                            toggleHomepageSectionVisibility={toggleHomepageSectionVisibility}
                        />
                    </Suspense>
                    <StoreBuilderEditorPanel
                        activeGroup={activeGroup}
                        mobileWorkspace={mobileWorkspace}
                        inspectorOpen={inspectorOpen && !recoveryDraft}
                        selectedLabel={selectedLabel}
                        selectedIsLockedLayout={selectedIsLockedLayout}
                        planRestriction={selectedPlanRestriction}
                        setMobileWorkspace={setMobileWorkspace}
                        onCloseInspector={() => setInspectorOpen(false)}
                        onRetrySave={hasUnsavedChanges && ['local-only', 'error'].includes(autosave.status) ? saveDraftNow : undefined}
                        retryDisabled={busy || uploading || Boolean(recoveryDraft)}
                    >
                        <Suspense fallback={<div className="h-72 animate-pulse rounded-lg bg-slate-100" aria-label="Loading editor settings" />}>
                            <LinkOptionsProvider theme={accessibleTheme} emptySections={emptySections} products={availableProducts} categories={productCategories}
                                categoryDetails={productCategoryDetails} collections={collections}
                                onCollectionFound={item => setCollections(prev => prev.some(c => c._id === item._id) ? prev : [...prev, item])}
                                searchCollections={searchLinkCollections} searchProducts={searchLinkProducts} onProductsFound={mergeProductCache}>
                                {renderPanel()}
                            </LinkOptionsProvider>
                        </Suspense>
                    </StoreBuilderEditorPanel>
                </main>
                {!shopperMode && !recoveryDraft && (
                    <BuilderDock workspace={mobileWorkspace} onWorkspaceChange={setMobileWorkspace}
                        disabled={shortcutsDisabled} onAdd={canAddSection ? openSectionLibrary : undefined}
                        onAssistant={openAssistant} onDesign={openDesign} />
                )}
            </div>

            {workspaceAction && !recoveryDraft && themeCapabilities.sectionStructure.editable &&
                <WorkspaceDialog action={workspaceAction} theme={theme} page={page}
                    onClose={() => setWorkspaceAction(null)} onSave={saveCustomPage} onStore={saveSectionCopy}
                    onDelete={id => {
                        commitWorkspaceChange({ ...theme, customPages: theme.customPages.filter(item => item.id !== id) });
                        switchPage('');
                        setWorkspaceAction(null);
                        toast.success('Page removed from the draft.');
                    }}
                    onRemove={id => commitWorkspaceChange({ ...theme, savedSections: theme.savedSections.filter(item => item.id !== id) })}
                    onInsert={section => {
                        setWorkspaceAction(null);
                        addHomepageSection(sectionCopy(section, section.id));
                    }} />}
            {setupOpen && !recoveryDraft && (
                <Suspense fallback={<div role="status" className="fixed inset-0 z-[95] grid place-items-center bg-white/90">Preparing store setup…</div>}>
                    <SetupWizard theme={theme} themeAvailability={bootstrap?.themeAvailability}
                        preview={{ planAccess, shopName, storewideDiscount, branding: bootstrap?.shop?.previewBranding,
                            trustedBadge: bootstrap?.shop?.trustedBadge, shopVerification: bootstrap?.shop?.shopVerification,
                            products: availableProducts, previewCatalog: bootstrap?.previewCatalog, reviews: availableReviews,
                            categories: productCategoryDetails.length ? productCategoryDetails : productCategories }}
                        uploadLogo={handleLogoUpload} uploading={uploading} productOptions={productPicker.options}
                        productPicker={productPicker} loadProductOptions={loadProductOptions}
                        onClose={() => setSetupOpen(false)}
                        onApply={candidate => {
                            setTheme(candidate);
                            setPageId('');
                            setSetupOpen(false);
                            setPreviewPage('home');
                            setMobileWorkspace('preview');
                            setInspectorOpen(false);
                            toast.success('Setup applied to your draft. Review your store before publishing.');
                        }} />
                </Suspense>
            )}
            <ReadinessDrawer open={readinessOpen} onClose={() => setReadinessOpen(false)} readiness={readiness}
                onSelect={focusValidationError}
                onPreview={() => {
                    setReadinessOpen(false);
                    setPreviewPage('home');
                    setMobileWorkspace('preview');
                    setShopperMode(true);
                    setInspectorOpen(false);
                }} />

            <IssuesDrawer
                open={issuesOpen}
                issues={validationDetails}
                onClose={() => setIssuesOpen(false)}
                onSelectIssue={focusValidationError}
            />
            <HistoryDrawer
                open={historyOpen}
                revisions={revisions}
                busy={busy || Boolean(recoveryDraft) || uploading}
                onClose={() => setHistoryOpen(false)}
                onPreview={revisionId => {
                    setHistoryOpen(false);
                    previewRevision(revisionId);
                }}
                onRestore={revisionId => {
                    setHistoryOpen(false);
                    restoreRevision(revisionId);
                }}
            />

            {themeGalleryOpen && (
                <Suspense fallback={<div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-100" role="status"><div className="rounded-lg border border-slate-200 bg-white px-5 py-4 text-sm font-black text-slate-700 shadow-lg">Loading themes…</div></div>}>
                    <ThemeGallery
                        themeAvailability={bootstrap?.themeAvailability}
                        previewCatalog={bootstrap?.previewCatalog}
                        branding={bootstrap?.shop?.previewBranding}
                        storewideDiscount={storewideDiscount}
                        trustedBadge={bootstrap?.shop?.trustedBadge}
                        shopVerification={bootstrap?.shop?.shopVerification}
                        open={themeGalleryOpen}
                        onClose={() => setThemeGalleryOpen(false)}
                        currentTheme={theme}
                        planAccess={planAccess}
                        shopName={shopName}
                        products={availableProducts}
                        categories={productCategoryDetails.length ? productCategoryDetails : productCategories}
                        reviews={availableReviews}
                        onApply={applyPrebuiltTheme}
                    />
                </Suspense>
            )}

            {tool === 'schedule' && <ScheduleDialog controller={schedule} confirmDraft={autosave.confirmDraft}
                scheduledHeadline={scheduledHeadline} matchesEditor={scheduledSnapshot === currentSnapshot}
                revision={themeRevision} shopName={shopName} onClose={closeTool}
                changes={schedule.pending ? scheduledReview?.changes || [] : publishChangeSummary}
                blocked={recoveryDraft ? 'Review your saved draft before scheduling it.'
                    : themeConflict || autosave.status === 'conflict' ? 'Resolve the draft conflict before scheduling.'
                        : !hasUnsavedChanges ? 'Edit the storefront to schedule a draft.'
                            : validation.length ? 'Resolve the publishing issues before scheduling.' : ''} />}
            {((tool && tool !== 'schedule') || keepAssistant) && !recoveryDraft && (
                <Suspense fallback={<div role="status" className="fixed inset-0 z-[95] grid place-items-center bg-white/90">Loading builder tools…</div>}>
                    {tool === 'compare' && <CompareDialog published={safeParseSnapshot(initialSnapshot)}
                        draft={{ theme, storewideDiscount }} revision={themeRevision} conflict={themeConflict}
                        initialDevice={device} initialPage={previewPage === 'home' && page ? 'page:' + page.id : previewPage}
                        preview={{ shopKey: hydratedShopKey, planAccess, shopName, branding: bootstrap?.shop?.previewBranding,
                            trustedBadge: bootstrap?.shop?.trustedBadge, shopVerification: bootstrap?.shop?.shopVerification,
                            availableProducts, previewCatalog: bootstrap?.previewCatalog, availableReviews,
                            availableCategories: productCategoryDetails.length ? productCategoryDetails : productCategories }}
                        changes={publishChangeSummary} onClose={closeTool} />}
                    {(tool === 'ai' || keepAssistant) && <DesignAssistant key={hydratedShopKey} shopKey={hydratedShopKey} open={tool === 'ai'}
                        branding={heroBranding} pages={accessibleTheme.customPages}
                        theme={theme} shopName={shopName} planAccess={planAccess} products={availableProducts} page={page}
                        onClose={preserve => {
                            setPendingAssistantShop(preserve ? hydratedShopKey : null);
                            closeTool();
                        }} onApply={(nextTheme, preserve) => {
                            setPendingAssistantShop(preserve ? hydratedShopKey : null);
                            commitWorkspaceChange(nextTheme);
                            closeTool();
                            setShopperMode(false);
                            setPreviewPage('home');
                            setMobileWorkspace('preview');
                            setInspectorOpen(false);
                            toast.success('Suggestions applied to your draft. Review them before publishing.');
                        }} />}
                    {tool === 'analytics' && <SectionAnalytics key={hydratedShopKey} shopKey={hydratedShopKey} shopName={shopName}
                        planAccess={planAccess} theme={safeParseSnapshot(initialSnapshot)?.theme || theme} onClose={closeTool} />}
                </Suspense>
            )}
            {publishReviewOpen && (
                <PublishReviewDialog readiness={readiness} onReview={() => { setPublishReviewOpen(false); setReadinessOpen(true); }} revision={themeRevision + 1} changes={publishChangeSummary} saving={saving}
                    scheduled={schedule.pending} onSchedule={() => { setPublishReviewOpen(false); setTool('schedule'); }}
                    error={publishError} onClose={() => setPublishReviewOpen(false)} onPublish={publishChanges} />
            )}
            </MediaContext.Provider>
        </StoreBuilderShell>
    );
};

export default StoreBuilderPage;

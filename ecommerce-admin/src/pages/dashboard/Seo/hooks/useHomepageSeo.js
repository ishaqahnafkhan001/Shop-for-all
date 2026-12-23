import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createDraftWriteQueue } from '../../StoreBuilder/hooks/draftWriteQueue.js';
import toast from 'react-hot-toast';
import {
    evaluateHomepageSeo,
    applySeoSuggestion,
    editSeoField,
    resolveHomepageSeo
} from '@scaleup/storefront-theme';
import API from '../../../../api/api.js';
import { useAiOperation } from '../../../../hooks/useAiOperation.js';
import { useAiUndo } from '../../../../hooks/useAiUndo.js';

const stableValue = (value) => {
    if (Array.isArray(value)) return value.map(stableValue);
    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((output, key) => {
            output[key] = stableValue(value[key]);
            return output;
        }, {});
    }
    return value;
};

const snapshot = (seo, aliases) => JSON.stringify(stableValue({ seo: seo || {}, aliases: aliases || [] }));
const cleanAliases = (value) => (Array.isArray(value) ? value : String(value || '').split(/[\n,]/))
    .map(alias => String(alias || '').trim())
    .filter(Boolean)
    .slice(0, 8);

const buildLegacySeoBootstrap = (response) => {
    const responseData = response?.data || {};
    const source = responseData.bootstrap || responseData.data || {};
    const shop = source.shop || source;
    const theme = shop.theme || source.theme || {};
    const customDomain = shop.customDomain || {};
    const verifiedDomain = customDomain.status === 'Verified' ? String(customDomain.domain || '').trim() : '';
    const subdomain = String(shop.subdomain || '').trim();
    const canonical = verifiedDomain
        ? `https://${verifiedDomain}/`
        : (subdomain ? `https://${subdomain}.scaleup.codes/` : '');

    return {
        compatibilityMode: true,
        published: {
            seo: theme.seo || {},
            searchAliases: shop.searchAliases || source.searchAliases || []
        },
        draft: null,
        themeRevision: Number(shop.themeRevision || source.publication?.revision || 0),
        lastPublishedAt: shop.lastPublishedAt || source.publication?.lastPublishedAt || null,
        resolvedSeo: null,
        previewContext: null,
        health: null,
        capabilities: responseData.planAccess?.capabilityMetadata || source.planAccess?.capabilityMetadata || {},
        domain: {
            subdomain,
            customDomain,
            canonical,
            sitemap: canonical ? `${canonical.replace(/\/$/, '')}/sitemap.xml` : '',
            robots: canonical ? `${canonical.replace(/\/$/, '')}/robots.txt` : ''
        },
        shop: {
            shopName: shop.shopName || '',
            subdomain
        },
        seoStats: source.seoStats || {},
        socialAsset: null,
        legacyTheme: theme
    };
};

export function useHomepageSeo() {
    const [bootstrap, setBootstrap] = useState(null);
    const [savedSeo, setSavedSeo] = useState({});
    const [draftSeo, setDraftSeo] = useState({});
    const [savedAliases, setSavedAliases] = useState([]);
    const [draftAliases, setDraftAliases] = useState([]);
    const [themeRevision, setThemeRevision] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [draftStatus, setDraftStatus] = useState('idle');
    const [publishing, setPublishing] = useState(false);
    const [conflict, setConflict] = useState(null);
    const [aiState, setAiState] = useState({ loading: false, data: null, error: '' });
    const [uploading, setUploading] = useState(false);
    const operationInput = { seo: draftSeo, aliases: draftAliases, revision: themeRevision };
    const aiOperation = useAiOperation({ feature: 'seo.homepage', entity: 'homepage', input: operationInput });
    const aiUndo = useAiUndo('homepage', draftSeo, setDraftSeo);
    const autosaveTimer = useRef(null);
    const queueRef = useRef(null);
    const acceptedSnapshot = useRef('');
    const [reviewRequired, setReviewRequired] = useState(false);
    const [acknowledged, setAcknowledged] = useState('');
    const currentSnapshot = useMemo(() => snapshot(draftSeo, draftAliases), [draftSeo, draftAliases]);
    const latestSnapshot = useRef(currentSnapshot);
    useLayoutEffect(() => { latestSnapshot.current = currentSnapshot; }, [currentSnapshot]);

    const resetQueue = useCallback(data => {
        queueRef.current?.close();
        queueRef.current = createDraftWriteQueue({
            initialVersion: data?.draft?.updatedAt ?? null,
            save: async payload => (await API.put('/store-builder/admin/seo/draft', payload)).data.data,
            remove: version => API.delete('/store-builder/admin/seo/draft', { data: {
                expectedShopId: data?.shop?._id, expectedDraftUpdatedAt: version
            } })
        });
        acceptedSnapshot.current = data?.draft ? snapshot(data.draft.seo, data.draft.searchAliases) : '';
        setAcknowledged(acceptedSnapshot.current);
    }, []);
    const hydrate = useCallback((payload) => {
        const data = payload?.data || payload;
        resetQueue(data);
        setReviewRequired(false);
        const publishedSeo = data?.published?.seo || {};
        const publishedAliases = data?.published?.searchAliases || [];
        const activeSeo = data?.draft?.seo || publishedSeo;
        const activeAliases = data?.draft?.searchAliases || publishedAliases;
        setBootstrap(data);
        setSavedSeo(publishedSeo);
        setSavedAliases(publishedAliases);
        setDraftSeo(activeSeo);
        setDraftAliases(activeAliases);
        setThemeRevision(Number(data?.themeRevision || 0));
        setConflict(data?.draft?.stale ? {
            latestRevision: Number(data?.themeRevision || 0),
            message: 'This draft was based on an older published storefront revision.'
        } : null);
        setDraftStatus(data?.draft ? 'saved' : 'idle');
    }, [resetQueue]);

    const load = useCallback(async ({ preserveDraft = false } = {}) => {
        setLoading(true);
        setError('');
        try {
            let data;
            try {
                const response = await API.get('/store-builder/admin/seo/bootstrap');
                data = response.data?.data;
            } catch (requestError) {
                if (requestError.response?.status !== 404) throw requestError;
                const fallbackResponse = await API.get('/store-builder/admin');
                data = buildLegacySeoBootstrap(fallbackResponse);
            }
            if (preserveDraft) {
                resetQueue(data);
                setReviewRequired(true);
                setConflict(null);
                setDraftStatus('idle');
                setBootstrap(data);
                setThemeRevision(Number(data?.themeRevision || 0));
                setSavedSeo(data?.published?.seo || {});
                setSavedAliases(data?.published?.searchAliases || []);
            } else {
                hydrate(data);
            }
            return true;
        } catch (requestError) {
            setError(requestError.response?.data?.error || 'Homepage SEO could not be loaded.');
        } finally {
            setLoading(false);
        }
    }, [hydrate, resetQueue]);

    useEffect(() => {
        const timer = window.setTimeout(() => load(), 0);
        return () => {
            window.clearTimeout(timer);
            window.clearTimeout(autosaveTimer.current);
            queueRef.current?.close();
        };
    }, [load]);

    const isDirty = useMemo(
        () => snapshot(draftSeo, draftAliases) !== snapshot(savedSeo, savedAliases),
        [draftAliases, draftSeo, savedAliases, savedSeo]
    );

    const saveDraft = useCallback(async ({ quiet = false } = {}) => {
        window.clearTimeout(autosaveTimer.current);
        if (!isDirty || conflict || publishing) return null;
        if (reviewRequired && (quiet || !window.confirm('Replace the latest shared SEO draft with your local edits? This will overwrite its SEO fields.'))) return null;
        if (bootstrap?.compatibilityMode) {
            setDraftStatus('local');
            if (!quiet) toast.success('SEO changes are kept locally until you publish');
            return { seo: draftSeo, searchAliases: cleanAliases(draftAliases), localOnly: true };
        }
        const queue = queueRef.current;
        if (!queue || currentSnapshot === acceptedSnapshot.current) return null;
        setDraftStatus('saving');
        try {
            const receipt = await queue.save({
                seo: draftSeo,
                searchAliases: cleanAliases(draftAliases),
                basedOnRevision: themeRevision,
                expectedShopId: bootstrap?.shop?._id
            }, currentSnapshot);
            if (!receipt || queue !== queueRef.current) return null;
            acceptedSnapshot.current = currentSnapshot;
            setAcknowledged(currentSnapshot);
            setReviewRequired(false);
            if (receipt.stale) {
                setConflict({ message: 'The storefront changed. Review the latest revision before saving.' });
                setDraftStatus('conflict');
                return null;
            }
            const current = latestSnapshot.current === currentSnapshot;
            setDraftStatus(current ? 'saved' : 'pending');
            if (!quiet && current) toast.success('SEO draft saved');
            return receipt;
        } catch (requestError) {
            if (queue !== queueRef.current) return null;
            if (requestError.response?.status === 409) {
                setDraftStatus('conflict');
                setConflict(requestError.response.data);
                return null;
            }
            setDraftStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'failed');
            if (!quiet) toast.error(requestError.response?.data?.error || 'SEO draft could not be saved.');
            return null;
        }
    }, [bootstrap, conflict, currentSnapshot, draftAliases, draftSeo, isDirty, publishing, reviewRequired, themeRevision]);

    useEffect(() => {
        window.clearTimeout(autosaveTimer.current);
        if (!isDirty || publishing || conflict || reviewRequired || acceptedSnapshot.current === currentSnapshot) return undefined;
        autosaveTimer.current = window.setTimeout(() => saveDraft({ quiet: true }), 1200);
        return () => window.clearTimeout(autosaveTimer.current);
    }, [conflict, currentSnapshot, isDirty, publishing, reviewRequired, saveDraft]);

    useEffect(() => {
        const warn = (event) => {
            if (!isDirty) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [isDirty]);

    const updateSeo = useCallback((key, value) => {
        setDraftSeo(previous => editSeoField(previous, key, value));
    }, []);

    const publish = useCallback(async () => {
        if (publishing || conflict || reviewRequired) return false;
        window.clearTimeout(autosaveTimer.current);
        const queue = queueRef.current;
        setPublishing(true);
        setConflict(null);
        try {
            let data;
            if (bootstrap?.compatibilityMode) {
                const response = await API.patch('/store-builder/admin', {
                    theme: {
                        ...(bootstrap.legacyTheme || {}),
                        seo: draftSeo
                    },
                    searchAliases: cleanAliases(draftAliases),
                    expectedRevision: themeRevision
                });
                const savedShop = response.data?.data || {};
                data = {
                    seo: savedShop.theme?.seo || draftSeo,
                    searchAliases: savedShop.searchAliases || cleanAliases(draftAliases),
                    themeRevision: Number(savedShop.themeRevision || themeRevision),
                    lastPublishedAt: savedShop.lastPublishedAt || new Date().toISOString()
                };
            } else {
                const expectedDraftUpdatedAt = await queue.pause();
                if (queue !== queueRef.current) return false;
                const response = await API.post('/store-builder/admin/seo/publish', {
                    expectedShopId: bootstrap?.shop?._id,
                    expectedDraftUpdatedAt,
                    seo: draftSeo,
                    searchAliases: cleanAliases(draftAliases),
                    expectedRevision: themeRevision
                });
                data = response.data?.data || {};
            }
            setSavedSeo(data.seo || {});
            setDraftSeo(data.seo || {});
            setSavedAliases(data.searchAliases || []);
            setDraftAliases(data.searchAliases || []);
            setThemeRevision(Number(data.themeRevision || themeRevision));
            setBootstrap(previous => previous ? {
                ...previous,
                published: { seo: data.seo || {}, searchAliases: data.searchAliases || [] },
                draft: null,
                themeRevision: Number(data.themeRevision || themeRevision),
                lastPublishedAt: data.lastPublishedAt || previous.lastPublishedAt
            } : previous);
            setDraftStatus('idle');
            toast.success('Homepage SEO published');
            await load();
            return true;
        } catch (requestError) {
            const payload = requestError.response?.data || {};
            if (payload.code === 'THEME_CONFLICT' || requestError.response?.status === 409) {
                setConflict({
                    latestRevision: payload.latestRevision,
                    lastPublishedAt: payload.lastPublishedAt,
                    message: payload.message || 'Another session published storefront changes.'
                });
                setDraftStatus('conflict');
            } else {
                toast.error(payload.error || 'Homepage SEO could not be published.');
            }
            return false;
        } finally {
            queue?.resume();
            setPublishing(false);
        }
    }, [bootstrap?.compatibilityMode, bootstrap?.legacyTheme, bootstrap?.shop?._id, conflict, draftAliases, draftSeo, load, publishing, reviewRequired, themeRevision]);

    const discardDraft = useCallback(async () => {
        if (!bootstrap?.compatibilityMode) {
            window.clearTimeout(autosaveTimer.current);
            try {
                await queueRef.current.clear();
            } catch (requestError) {
                if (requestError.response?.status === 409) {
                    setConflict(requestError.response.data);
                    setDraftStatus('conflict');
                } else toast.error('Could not discard the shared draft.');
                return;
            }
            await load();
            toast.success('SEO draft discarded');
            return;
        }
        setDraftSeo(savedSeo);
        setDraftAliases(savedAliases);
        setConflict(null);
        setDraftStatus('idle');
        toast.success('SEO draft discarded');
    }, [bootstrap?.compatibilityMode, load, savedAliases, savedSeo]);

    const rebaseDraftOnLatest = useCallback(async () => {
        if (await load({ preserveDraft: true })) {
            toast.success('Latest revision loaded. Your local SEO draft is still here for review.');
        }
    }, [load]);

    const receiveAi = response => {
        if (response) setAiState({ loading: false, data: response.data?.data || response.data, error: '' });
    };
    const requestAiSuggestions = async () => {
        setAiState({ loading: true, data: null, error: '' });
        const body = { currentTheme: { seo: draftSeo }, entityRevision: themeRevision,
            language: 'auto', spellingPreference: draftSeo.spellingPreference || 'british' };
        receiveAi(await aiOperation.run(options => API.post('/store-builder/admin/seo/ai-suggest', body, options)));
        setAiState(previous => ({ ...previous, loading: false }));
    };
    const retryAiSuggestions = async () => receiveAi(await aiOperation.retry());
    const applyAiSuggestion = (suggestion, fields = ['title', 'description']) => {
        if (!suggestion || !aiOperation.canApply()) { toast.error('Inputs changed. Generate again before applying.'); return; }
        const next = applySeoSuggestion(draftSeo, aiState.data, suggestion, fields);
        aiUndo.record(draftSeo, next);
        aiOperation.rebase({ ...operationInput, seo: next });
        setDraftSeo(next);
    };

    const removeSocialImage = useCallback(() => {
        setDraftSeo(previous => ({
            ...previous,
            socialImage: '',
            socialImageAssetId: null,
            socialImageWidth: null,
            socialImageHeight: null,
            socialImageMimeType: '',
            socialImageAlt: ''
        }));
    }, []);

    const uploadSocialImage = useCallback(async (file) => {
        if (!file) return;
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append('image', file);
            formData.append('target', 'seo.socialImage');
            const response = await API.post('/store-builder/admin/image', formData);
            const asset = response.data?.data || {};
            setDraftSeo(previous => ({
                ...previous,
                socialImage: asset.url || '',
                socialImageAssetId: asset.assetId || null,
                socialImageWidth: asset.width || null,
                socialImageHeight: asset.height || null,
                socialImageMimeType: asset.mimeType || ''
            }));
        } catch (requestError) {
            toast.error(requestError.response?.data?.error || 'Social image upload failed.');
        } finally {
            setUploading(false);
        }
    }, []);

    const resolvedSeo = useMemo(() => {
        if (!bootstrap) return null;
        const canonical = bootstrap.resolvedSeo?.canonical || bootstrap.domain?.canonical;
        const previewContext = bootstrap.previewContext || {};
        const indexingContext = previewContext.indexing || {};
        const legacyIndexable = bootstrap.resolvedSeo?.robots?.follow !== false;
        return resolveHomepageSeo({
            ...previewContext,
            seo: draftSeo,
            shopIdentity: {
                ...(previewContext.shopIdentity || {}),
                shopName: bootstrap.shop?.shopName,
                displayName: bootstrap.shop?.shopName,
                subdomain: bootstrap.shop?.subdomain,
                searchAliases: draftAliases,
                primaryCategory: draftSeo.primaryCategory,
                language: 'auto'
            },
            domain: {
                ...(previewContext.domain || {}),
                canonicalUrl: canonical
            },
            indexing: {
                ...indexingContext,
                vendorVisible: draftSeo.searchEngineVisibility !== false,
                shopPublished: indexingContext.shopPublished ?? legacyIndexable,
                platformAllowed: indexingContext.platformAllowed ?? legacyIndexable,
                environmentAllowsIndexing: indexingContext.environmentAllowsIndexing ?? legacyIndexable
            }
        });
    }, [bootstrap, draftAliases, draftSeo]);

    const health = useMemo(() => resolvedSeo ? evaluateHomepageSeo(resolvedSeo, {
        productCount: bootstrap?.seoStats?.products?.total || 0,
        collectionCount: bootstrap?.seoStats?.collections?.total || 0,
        imageAltCoverage: bootstrap?.seoStats?.imageAltCoverage || 0,
        googleSiteVerification: draftSeo.googleSiteVerification,
        customDomainConnected: bootstrap?.domain?.customDomain?.status === 'Verified',
        h1: bootstrap?.previewContext?.storefrontContent?.heroTitle || '',
        internalLinkCount: bootstrap?.previewContext?.storefrontContent?.internalLinkCount || 0
    }) : bootstrap?.health, [bootstrap, draftSeo.googleSiteVerification, resolvedSeo]);

    return {
        bootstrap,
        savedSeo,
        draftSeo,
        draftAliases,
        setDraftAliases,
        themeRevision,
        loading,
        error,
        isDirty,
        draftStatus: draftStatus === 'saved' && currentSnapshot !== acknowledged ? 'pending' : draftStatus,
        reviewRequired,
        publishing,
        conflict,
        aiState, aiOperation, retryAiSuggestions, undoAi: aiUndo.undo,
        uploading,
        resolvedSeo,
        health,
        updateSeo,
        saveDraft,
        publish,
        discardDraft,
        rebaseDraftOnLatest,
        load,
        requestAiSuggestions,
        applyAiSuggestion,
        uploadSocialImage,
        removeSocialImage
    };
}

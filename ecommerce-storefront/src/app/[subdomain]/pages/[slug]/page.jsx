import { cache } from 'react';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import StorefrontHomeClient from '../../StorefrontHomeClient';
import { getPublishedStorefrontSettings } from '@/lib/storefrontPublishedSettings';
import { fetchStorefrontBootstrap, getStorefrontPlanRedirectUrl } from '@/lib/storefrontServer';
import { resolveStorefrontIndexability } from '@/lib/indexability';
import { buildStorefrontMetadata, cleanTextForMeta, truncateMetaDescription } from '@/lib/seo';

// Share the layout revision, the visible page and its metadata for this request.
// No client-side snapshot or draft is used to resolve a public address.
const loadPage = cache(async (subdomain, slug) => {
    if (slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound();
    const host = (await headers()).get('host') || '';
    const canonicalPath = '/pages/' + slug;
    let shop, data;
    try {
        shop = await getPublishedStorefrontSettings(subdomain, host);
        if (shop.theme?.customPages?.some(page => page.slug === slug)) {
            data = await fetchStorefrontBootstrap(subdomain, { customPage: slug, sort: 'newest' }, {
                storefrontHost: host, fresh: true, expectedRevision: Number(shop.themeRevision || 0)
            });
        }
    } catch (error) {
        const redirectTo = getStorefrontPlanRedirectUrl(error, canonicalPath);
        if (redirectTo) redirect(redirectTo);
        if ([404, 423].includes(error.status)) notFound();
        throw error;
    }
    if (data?.customPage?.slug !== slug) notFound();
    const indexability = resolveStorefrontIndexability({ shop, host, subdomain, canonicalPath, resourceType: 'page' });
    return { data: { ...data, shop }, indexability };
});

export async function generateMetadata({ params }) {
    const { subdomain, slug } = await params;
    const { data: { customPage, shop }, indexability } = await loadPage(subdomain, slug);
    const text = customPage.sections.filter(section => section.isEnabled)
        .map(section => section.settings?.text || section.settings?.subtitle).find(Boolean);
    return buildStorefrontMetadata({
        shop,
        pageTitle: customPage.title,
        description: truncateMetaDescription(cleanTextForMeta(text || customPage.title)),
        url: indexability.canonicalUrl,
        image: shop.theme?.logoUrl,
        type: 'article',
        isIndexable: indexability.indexable,
        isFollowable: indexability.indexable,
        googleSiteVerification: shop.theme?.seo?.googleSiteVerification
    });
}

export default async function StorePage({ params }) {
    const { subdomain, slug } = await params;
    const { data } = await loadPage(subdomain, slug);
    return <StorefrontHomeClient key={`${subdomain}:${slug}:${data.shop.themeRevision}`}
        subdomain={subdomain} initialData={data} />;
}

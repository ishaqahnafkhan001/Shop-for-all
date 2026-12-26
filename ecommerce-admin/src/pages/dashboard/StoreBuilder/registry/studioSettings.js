import { studioOptions } from '@scaleup/storefront-theme';
import * as JourneyData from '@scaleup/storefront-theme/journeys';

export const journeys = (JourneyData.default || JourneyData).definitions;
const fields = {
    phone:'Phone catalog layout', stickyDetails:'Sticky purchase controls on phones',tileFit:'Product image fit',
    aisles:'Category sidebar',dense:'Compact shelves',basket:'Persistent basket',quickAdd:'Quick add',promotions:'Promotional banners',
    rooms:'Room navigation',hotspots:'Show product hotspots',gallery:'Gallery',materials:'Materials and craftsmanship',
    ticker:'Announcement',pattern:'Grid pattern',scale:'Campaign text',sizeGuide:'Size guide',campaigns:'Campaign switcher',
    lighting:'Accent lighting',specifications:'Show specifications and filters',compare:'Enable comparison',panels:'Hardware panels',
    layout:'Product layout',productId:'Featured product',benefits:'Benefits, one per line',video:'Use product video',
    comparison:'Compare the first two images',sticky:'Persistent purchase bar',story:'Show product story'
};

// Keep the search registry and the rendered Studio panels on the same keys.
export function studioSettings(id) {
    const journey = journeys[id];
    return Object.keys(studioOptions(id)).filter(key => !journey?.tables[key]).map(key => ({
        key,
        path: 'studio.' + id + '.' + key,
        label: journey?.labels?.[key] || (key === 'points' ? 'Room photographs' : fields[key]),
        group: ['phone', 'stickyDetails'].includes(key) ? 'mobile' : key === 'tileFit' ? 'products' : 'layout'
    }));
}

const labels = {
    jora:'Shop by occasion',pitstop:'Find parts for my vehicle',boxly:'Build a gift box',
    chapter:'Browse the shelves',forma:'Start a design'
};
export function studioLink(theme) {
    const id=theme.presentationVariant;
    if(!labels[id] || theme.hero?.hidden || !theme.studio?.[id]?.records?.length)return null;
    return {href:'/#studio',label:labels[id]};
}

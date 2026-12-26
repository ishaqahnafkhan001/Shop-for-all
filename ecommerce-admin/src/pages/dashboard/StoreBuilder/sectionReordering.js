// Both keyboard and pointer moves are constrained to the same contiguous set of
// editable sections. Moving over a fixed block would change its position too.
export function canMoveSectionTo(sections, from, to, capabilities) {
    if (!capabilities?.sectionStructure?.editable || !Number.isInteger(from) || !Number.isInteger(to)
        || from === to || Math.min(from, to) < 0 || Math.max(from, to) >= sections.length) return false;
    return sections.slice(Math.min(from, to), Math.max(from, to) + 1).every(section =>
        section && !section.settings?.isLocked && capabilities.sections?.[section.type]?.editable);
}

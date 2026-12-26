import { createElement } from 'react';
import { getThemeCapabilities } from '@scaleup/storefront-theme';
import { PreviewSectionToolbar } from './PreviewSectionToolbar.jsx';
import { inlinePreviewFields } from './inlinePreviewFields.js';
import { canMoveSectionTo } from './sectionReordering.js';

const getSectionLabel = (section = {}) => section.settings?.visualLabel || section.title || section.type || 'Section';

export const createPreviewEditor = ({ theme, activeElement, heroSelection, onSelectElement, onMoveSection, onToggleSectionVisibility, planAccess, setTheme, branding }) => {
    if (!onSelectElement) return null;
    // Resolve commands against the draft, before plan filtering and sorting.
    const sections = theme?.homepageSections || [];

    return {
        ...inlinePreviewFields(theme, planAccess, setTheme, branding),
        selectedId: activeElement,
        heroSelection,
        onSelect: onSelectElement,
        renderToolbar: (id, meta = {}) => {
            const sectionIndex = id?.startsWith('section:')
                ? sections.findIndex(section => String(section?.id || section?._id) === id.slice('section:'.length))
                : (id?.startsWith('section-') ? Number(id.replace('section-', '')) : -1);
            const section = sectionIndex >= 0 ? sections[sectionIndex] : null;
            const access = section && getThemeCapabilities(theme, planAccess);
            const editable = section && access.sections?.[section.type]?.editable && !section.settings?.isLocked;

            return createElement(PreviewSectionToolbar, {
                id,
                label: section ? getSectionLabel(section) : id === 'hero' ? 'Main banner' : meta.label,
                locked: Boolean(meta.locked || (section && !editable)),
                onSelectElement: target => onSelectElement(target, meta.slideId),
                onMove: editable && onMoveSection ? direction => onMoveSection(sectionIndex, direction) : undefined,
                canMoveUp: canMoveSectionTo(sections, sectionIndex, sectionIndex - 1, access),
                canMoveDown: canMoveSectionTo(sections, sectionIndex, sectionIndex + 1, access),
                visible: section?.isEnabled !== false,
                onToggleVisibility: editable && onToggleSectionVisibility
                    ? () => onToggleSectionVisibility(sectionIndex, section.isEnabled === false)
                    : undefined
            });
        }
    };
};

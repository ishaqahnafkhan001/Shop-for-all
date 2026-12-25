import { createElement } from 'react';
import { PreviewSectionToolbar } from './PreviewSectionToolbar.jsx';
import { inlinePreviewFields } from './inlinePreviewFields.js';

const getSectionLabel = (section = {}) => section.settings?.visualLabel || section.title || section.type || 'Section';

export const createPreviewEditor = ({ theme, activeElement, onSelectElement, onToggleSectionVisibility, planAccess, setTheme, branding }) => {
    if (!onSelectElement) return null;
    // Resolve commands against the draft, before plan filtering and sorting.
    const sections = theme?.homepageSections || [];

    return {
        ...inlinePreviewFields(theme, planAccess, setTheme, branding),
        selectedId: activeElement,
        onSelect: onSelectElement,
        renderToolbar: (id, meta = {}) => {
            const sectionIndex = id?.startsWith('section:')
                ? sections.findIndex(section => String(section?.id || section?._id) === id.slice('section:'.length))
                : (id?.startsWith('section-') ? Number(id.replace('section-', '')) : -1);
            const section = sectionIndex >= 0 ? sections[sectionIndex] : null;

            return createElement(PreviewSectionToolbar, {
                id,
                label: section ? getSectionLabel(section) : meta.label,
                locked: Boolean(meta.locked),
                section,
                sectionIndex,
                onSelectElement,
                onToggleSectionVisibility
            });
        }
    };
};

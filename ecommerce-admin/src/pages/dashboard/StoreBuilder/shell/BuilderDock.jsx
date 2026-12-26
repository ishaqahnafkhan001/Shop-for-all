import { Eye, Layers, Palette, Plus, Settings2, Sparkles } from 'lucide-react';

export function BuilderDock({ workspace, onWorkspaceChange, onAdd, onAssistant, onDesign, disabled }) {
    return (
        <nav className="sb-dock" aria-label="Store Builder workspace">
            <button type="button" aria-current={workspace === 'structure' ? 'page' : undefined}
                aria-controls="builder-workspace-structure" onClick={() => onWorkspaceChange('structure')}>
                <Layers size={19} aria-hidden />Store
            </button>
            <button type="button" aria-current={workspace === 'preview' ? 'page' : undefined}
                aria-controls="builder-workspace-preview" onClick={() => onWorkspaceChange('preview')}>
                <Eye size={19} aria-hidden />Preview
            </button>
            {onAdd ? <button type="button" className="sb-add" onClick={onAdd} disabled={disabled}>
                <Plus size={21} aria-hidden />Add
            </button> : <button type="button" onClick={onDesign} disabled={disabled}>
                <Palette size={19} aria-hidden />Design
            </button>}
            <button type="button" aria-current={workspace === 'edit' ? 'page' : undefined}
                aria-controls="builder-workspace-edit" onClick={() => onWorkspaceChange('edit')}>
                <Settings2 size={19} aria-hidden />Settings
            </button>
            <button type="button" onClick={onAssistant} disabled={disabled}>
                <Sparkles size={19} aria-hidden />Assistant
            </button>
        </nav>
    );
}

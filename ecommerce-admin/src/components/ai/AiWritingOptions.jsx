const choices = {
    channel: ['Ad channel', { general: 'General', facebook: 'Facebook', instagram: 'Instagram' }],
    language: ['AI language', { auto: 'Store default', en: 'English', bn: 'Bangla', mixed: 'Bangla and English', banglish: 'Banglish' }],
    tone: ['AI tone', { auto: 'Store default', neutral: 'Neutral', friendly: 'Friendly', professional: 'Professional' }],
};

export default function AiWritingOptions({ value, onChange, disabled = false }) {
    return <div className="flex flex-wrap gap-3">
        {Object.entries(choices).filter(([key]) => key in value).map(([key, [label, options]]) =>
            <label key={key} className="text-xs font-semibold text-slate-700">{label}
                <select aria-label={label} value={value[key]} disabled={disabled}
                    onChange={event => onChange({ ...value, [key]: event.target.value })}
                    className="mt-1 block min-h-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                    {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
            </label>)}
    </div>;
}

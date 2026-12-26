import { ChevronDown, Monitor, Smartphone, Tablet } from 'lucide-react';

export const BuilderButton = ({ children, variant = 'primary', className = '', type = 'button', ...props }) => {
    const variants = {
        primary: 'bg-[var(--sb-brand,#10684f)] text-white hover:brightness-90 border-transparent',
        secondary: 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200',
        subtle: 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-100',
        danger: 'bg-white text-red-600 hover:bg-red-50 border-red-200'
    };

    return (
        <button
            type={type}
            className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
            {...props}
        >
            {children}
        </button>
    );
};

export const HelpText = ({ children, tone = 'neutral' }) => (
    <p className={`text-xs leading-5 ${tone === 'error' ? 'text-red-600' : 'text-slate-500'}`}>{children}</p>
);

export const FieldShell = ({ label, help, error, children }) => (
    <label className="block min-w-0 space-y-1.5">
        <span className="block text-[13px] font-semibold text-slate-800">{label}</span>
        {children}
        {error ? <HelpText tone="error">{error}</HelpText> : help ? <HelpText>{help}</HelpText> : null}
    </label>
);

export const inputClass = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-400';

export const BuilderInput = ({ label, help, error, ...props }) => (
    <FieldShell label={label} help={help} error={error}>
        <input className={inputClass} {...props} />
    </FieldShell>
);

export const BuilderTextarea = ({ label, help, error, ...props }) => (
    <FieldShell label={label} help={help} error={error}>
        <textarea className={`${inputClass} min-h-24 resize-y`} {...props} />
    </FieldShell>
);

export const BuilderSelect = ({ label, help, error, children, ...props }) => (
    <FieldShell label={label} help={help} error={error}>
        <select className={inputClass} {...props}>{children}</select>
    </FieldShell>
);

export const BuilderToggle = ({ id, label, help, checked, onChange, disabled = false, ...props }) => (
    <label id={id} tabIndex={-1} className={`flex items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white p-3 outline-none focus:ring-2 focus:ring-indigo-500 ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
        <span>
            <span className="block text-sm font-semibold text-slate-800">{label}</span>
            {help && <span className="mt-1 block text-xs leading-5 text-slate-500">{help}</span>}
        </span>
        <input
            {...props}
            type="checkbox"
            checked={checked}
            onChange={onChange}
            disabled={disabled}
            className="mt-0.5 h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-2 focus:ring-indigo-500"
        />
    </label>
);

export const SettingsGroup = ({ title, hint, children }) => (
    <details className="group/settings rounded-xl border border-slate-200 bg-white">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-500 [&::-webkit-details-marker]:hidden">
            <span>{title}
                {hint && <span className="mt-0.5 block text-xs font-normal text-slate-500">{hint}</span>}
            </span>
            <ChevronDown size={17} className="shrink-0 text-slate-500 transition-transform group-open/settings:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-3 border-t border-slate-100 p-3">{children}</div>
    </details>
);

export const BuilderCard = ({ title, description, icon: Icon, children, actions }) => (
    <section className="sb-settings-card rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-[1_1_12rem] items-start gap-3">
                {Icon && (
                    <span className="sb-settings-icon rounded-lg bg-slate-100 p-2 text-slate-700">
                        <Icon size={18} />
                    </span>
                )}
                <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-950">{title}</h2>
                    {description && <p className="mt-1 text-sm leading-5 text-slate-500">{description}</p>}
                </div>
            </div>
            {actions}
        </div>
        <div className="space-y-4">{children}</div>
    </section>
);

export const DeviceSwitcher = ({ value, onChange }) => {
    const devices = [
        { id: 'desktop', label: 'Desktop', icon: Monitor },
        { id: 'tablet', label: 'Tablet', icon: Tablet },
        { id: 'mobile', label: 'Phone', icon: Smartphone },
        { id: 'smallMobile', label: 'Small', icon: Smartphone }
    ];

    return (
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white sm:p-1">
            {devices.map((device) => {
                const Icon = device.icon;
                const active = value === device.id;
                return (
                    <button
                        key={device.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Preview ${device.label}`}
                        title={`Preview ${device.label}`}
                        onClick={() => onChange(device.id)}
                        className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            active ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                    >
                        <Icon size={15} />
                        <span className="hidden sm:inline">{device.label}</span>
                    </button>
                );
            })}
        </div>
    );
};

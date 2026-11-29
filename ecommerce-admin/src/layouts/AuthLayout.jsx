const AuthLayout = ({ children, title, subtitle }) => (
    <main className="grid min-h-dvh place-items-center bg-slate-50 px-4 py-8">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[var(--admin-shadow-md)]">
            <header className="admin-hero rounded-b-none! px-6 py-7 sm:px-9 sm:py-8">
                <div className="mb-7 flex items-center gap-2.5 text-lg font-bold tracking-tight">
                    <img src="/favicon.svg" alt="" width="32" height="32" />
                    Scaleup
                </div>
                <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
                {subtitle && <p className="mt-2 text-sm leading-6 text-indigo-100">{subtitle}</p>}
            </header>
            <div className="p-6 sm:p-9">{children}</div>
        </div>
    </main>
);

export default AuthLayout;

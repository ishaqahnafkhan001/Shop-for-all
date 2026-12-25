import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useAuth } from '../../../../context/AuthContext.jsx';
import API from '../../../../api/api.js';

// Mounted only when this shop has no available credits. A reset timestamp
// triggers a balance read, never a local grant or a new AI operation.
export default function CreditRefresh({ shopKey }) {
    const { user, setUser } = useAuth();
    const [state, setState] = useState('idle');
    const active = useRef(null);
    const reset = Date.parse(user.planAccess?.usage?.ai?.resetsAt);
    const refresh = async () => {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setState('checking');
        try {
            const { data } = await API.get('/auth/me', { signal: controller.signal, timeout: 12000 });
            if (controller.signal.aborted) return;
            const account = data.user;
            const balance = account?.planAccess?.usage?.ai;
            if (!balance || account._id !== user._id || String(account.shop_id) !== String(shopKey)) {
                setState('failed');
                return;
            }
            // A later session change or a completed generation takes priority.
            setUser(current => current !== user ? current : {
                ...current, planAccess: { ...current.planAccess, usage: { ...current.planAccess.usage, ai: balance } }
            });
            setState('idle');
        } catch {
            if (!controller.signal.aborted) setState('failed');
        } finally {
            if (active.current === controller) active.current = null;
        }
    };

    const checkBalance = useEffectEvent(refresh);
    useEffect(() => {
        const timer = window.setTimeout(() => checkBalance(), 0);
        return () => {
            window.clearTimeout(timer);
            active.current?.abort();
            active.current = null;
        };
    }, [shopKey]);
    useEffect(() => {
        const delay = reset - Date.now();
        if (!(delay > 0)) return;
        const timer = window.setTimeout(() => checkBalance(), delay + 500);
        return () => window.clearTimeout(timer);
    }, [reset]);

    return <div className="text-sm">
        <button type="button" className="min-h-11 font-semibold text-indigo-800 underline" disabled={state === 'checking'}
            onClick={refresh}>{state === 'checking' ? 'Checking balance…' : 'Refresh credit balance'}</button>
        {state === 'failed' && <p role="status">Could not check your balance. Try again or reload the builder.</p>}
    </div>;
}

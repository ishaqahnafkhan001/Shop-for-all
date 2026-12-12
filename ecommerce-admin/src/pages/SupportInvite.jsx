import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import API from '../api/api';

export default function TeamInvite({ staff = false }) {
    const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
    const [invite, setInvite] = useState(null);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const endpoint = staff ? '/auth/staff-invitations' : '/auth/support-invitations';

    useEffect(() => {
        window.history.replaceState(window.history.state, '', window.location.pathname);
        if (accepted) return;
        const invalid = 'This invitation is invalid or has expired. Ask for a new invitation.';
        let current = true;
        const inspect = async () => {
            if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return setError(invalid);
            try {
                const { data } = await API.post(endpoint + '/inspect', { token });
                if (current) setInvite(data.data);
            } catch {
                if (current) setError(invalid);
            }
        };
        inspect();
        return () => { current = false; };
    }, [accepted, endpoint, token]);

    const submit = async event => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError('');
        try {
            await API.post(endpoint + '/accept', { token, password });
            setAccepted(true);
            setToken('');
        } catch (err) {
            setError(err.response?.data?.error || 'Could not accept this invitation. Try again later.');
        } finally {
            setPassword('');
            setSaving(false);
        }
    };

    return (
        <main className="min-h-screen bg-slate-50 px-4 py-12">
            <section className="mx-auto max-w-lg space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">{staff ? 'Shop staff' : 'Platform support'}</p>
                <h1 className="text-2xl font-bold text-slate-950">{accepted ? 'Invitation accepted' : 'Review invitation'}</h1>
                {accepted ? (
                    <>
                        <p className="text-sm leading-6 text-slate-700">Your access is ready. Sign in with your email and password.</p>
                        <Link to="/login" className="inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Sign in</Link>
                    </>
                ) : invite ? (
                    <form onSubmit={submit} className="space-y-4">
                        <div className="break-words rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                            <p>{staff ? 'Join ' + invite.shopName + ' as a staff member' : 'Join platform support as ' + invite.supportRole}</p>
                            <p className="break-all font-semibold">{invite.email}</p>
                        </div>
                        <label className="block text-sm font-bold text-slate-800">
                            {invite.existing ? 'Current account password' : 'Choose a password'}
                            <input type="password" value={password} required disabled={saving}
                                autoComplete={invite.existing ? 'current-password' : 'new-password'}
                                minLength={invite.existing ? 1 : 8} maxLength={invite.existing ? 256 : 72}
                                aria-describedby="password-guidance"
                                onChange={event => setPassword(event.target.value)}
                                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 focus:border-indigo-500" />
                        </label>
                        <p id="password-guidance" className="text-sm leading-6 text-slate-600">
                            {invite.existing ? 'Confirm your existing password. It will stay the same for all shops.' :
                                'Use at least 8 characters with uppercase, lowercase, a number and a symbol. Maximum 72 bytes.'}
                        </p>
                        <button type="submit" disabled={saving} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                            {saving ? 'Accepting…' : 'Accept invitation'}
                        </button>
                    </form>
                ) : !error && <p role="status">Checking invitation…</p>}
                {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            </section>
        </main>
    );
}

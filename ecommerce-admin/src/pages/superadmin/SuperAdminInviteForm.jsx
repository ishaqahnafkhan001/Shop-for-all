import { useState } from 'react';
import { Copy, Link2 } from 'lucide-react';
import API from '../../api/api';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function SuperAdminInviteForm() {
    const [email, setEmail] = useState('');
    const [link, setLink] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);

    async function issue(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            const { data } = await API.post('/super-admin/registration-invitations', { email });
            const url = new URL('/super-admin/register', window.location.origin);
            url.hash = new URLSearchParams({ invite: data.token }).toString();
            setLink(url.href);
            setCopied(false);
        } catch (err) {
            setError(err.response?.data?.error || 'The invitation could not be created. Try again.');
        } finally { setBusy(false); }
    }

    return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-bold">Invite a Super Admin</h2>
        <p className="max-w-2xl text-sm text-slate-600">The recipient will have full access to every shop. Share the link privately. It works once, expires in one hour, and replaces any previous link for that email.</p>
        <p className="max-w-2xl rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
            <strong>Stay signed in until registration is complete.</strong> Signing out invalidates the link. On the same device, open the link in a private window or a different browser.
        </p>
        {link ? <div className="space-y-3">
            <Input id="registration-link" label={`Registration link for ${email}`} value={link} readOnly onFocus={event => event.target.select()} />
            <div className="flex flex-wrap gap-2">
                <Button onClick={async () => {
                    try { await navigator.clipboard.writeText(link); setCopied(true); }
                    catch { setError('Select the registration link and copy it manually.'); }
                }}><Copy size={16} />{copied ? 'Copied' : 'Copy link'}</Button>
                <Button variant="secondary" onClick={() => { setLink(''); setEmail(''); setError(''); }}>Done</Button>
            </div>
        </div> : <form onSubmit={issue} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Input id="invite-email" label="Recipient email" type="email" value={email} onChange={e => setEmail(e.target.value)} required disabled={busy} />
            <Button type="submit" isLoading={busy}><Link2 size={16} />Create invitation link</Button>
        </form>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>;
}

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Eye, EyeOff, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';
import API from '../api/api';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';

const steps = ['Verify invitation', 'Set up account', 'Sign in'];
function invitationToken(input) {
    const text = input.trim();
    if (/^[a-f0-9]{64}$/.test(text)) return text;
    try { return new URLSearchParams(new URL(text).hash.slice(1)).get('invite') || ''; }
    catch { return ''; }
}

export default function SuperAdminRegister() {
    const { hash } = useLocation();
    // A replacement link can open in the same tab while the old form is visible.
    return <RegistrationForm key={hash} initialCode={new URLSearchParams(hash.slice(1)).get('invite') || ''} />;
}

function RegistrationForm({ initialCode }) {
    const { user, logout } = useAuth();
    const isSuperAdmin = user?.role === 'SuperAdmin';
    const [step, setStep] = useState(0);
    const [entry, setEntry] = useState(initialCode);
    const [recipient, setRecipient] = useState('');
    const [fullName, setFullName] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [show, setShow] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const heading = useRef(null);
    useEffect(() => { if (step > 0) heading.current?.focus(); }, [step]);

    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        setError('');
        const token = invitationToken(entry);
        if (!token) return setError('Paste the full invitation link or the 64-character code.');
        if (step === 1 && confirmation !== password) return setError('The passwords do not match.');
        if (step === 1 && new TextEncoder().encode(password).length > 72) return setError('Choose a password of 72 bytes or fewer.');
        setBusy(true);
        try {
            if (step === 0) {
                const { data } = await API.post('/auth/super-admin-registration/verify', { token });
                setEntry(token);
                setRecipient(data.email);
                setStep(1);
            } else {
                await API.post('/auth/super-admin-registration', { token, fullName, password });
                setStep(2);
                setEntry(''); setPassword(''); setConfirmation('');
                window.history.replaceState(window.history.state, '', window.location.pathname);
            }
        } catch (err) {
            setError(err.response?.data?.error || 'Could not reach registration. Please try again.');
            if (err.response?.status === 410) {
                setStep(0); setEntry(''); setRecipient(''); setFullName('');
                setPassword(''); setConfirmation(''); setShow(false);
                window.history.replaceState(window.history.state, '', window.location.pathname);
            }
        } finally { setBusy(false); }
    }

    return <main className="grid min-h-dvh place-items-center bg-[#f6f7ef] px-4 py-6 text-[#152e25] sm:p-8">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-[#d8e0d4] bg-white shadow-[0_18px_75px_-32px_#254b3866] md:grid-cols-[0.9fr_1.1fr]">
            <aside className="admin-hero flex flex-col justify-between gap-7 rounded-none! p-6 text-white sm:p-9 md:gap-16 md:p-11">
                <div className="flex items-center gap-3 text-lg font-bold"><img src="/favicon.svg" width="32" height="32" alt="" />Scaleup</div>
                <div><ShieldCheck size={34} strokeWidth={1.4} className="mb-4 text-emerald-200" aria-hidden="true" />
                    <h1 className="max-w-sm text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Super Admin registration</h1>
                    <p className="mt-3 max-w-sm text-sm leading-6 text-emerald-50">Set up your platform account to manage shops, billing, and administrator access across Scaleup.</p>
                </div>
                <ol aria-label="Registration progress" className="flex flex-wrap gap-3 text-xs md:flex-col md:gap-4">
                    {steps.map((name, i) => <li key={name} aria-current={step === i ? 'step' : undefined} className="flex items-center gap-2">
                        <span className={`grid size-6 place-items-center rounded-full border ${i <= step ? 'border-emerald-200 bg-emerald-100 text-emerald-950' : 'border-white/40 text-white'}`}>{i < step ? <Check size={15} /> : i + 1}</span>{name}
                    </li>)}
                </ol>
            </aside>
            <section className="flex min-w-0 flex-col justify-center gap-6 p-6 sm:p-9 md:p-12">
                <div><h2 ref={heading} tabIndex="-1" className="text-2xl font-bold tracking-tight outline-none">{['Verify your invitation', 'Create your account', 'Your account is ready'][step]}</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{[
                        'Use the private link from your Super Admin to get started.',
                        'Choose the name other administrators will see and a password for sign-in.',
                        'Sign in with your new credentials to open the Super Admin dashboard.'
                    ][step]}</p>
                </div>
                {isSuperAdmin ? <div className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm">
                    <p className="font-semibold">Open the invitation in a private window</p>
                    <p className="break-words">You are signed in as {user.email}. If you issued this link, signing out will invalidate it.</p>
                    <p>Keep this session signed in. Paste the invitation link into a private window or a different browser to register the new account.</p>
                </div> : user ? <div className="space-y-4"><p className="text-sm">You are signed in as {user.email}. Sign out to register the invited account.</p><Button onClick={logout}>Sign out to continue</Button></div> :
                    step === 2 ? <div role="status" className="flex items-center gap-2 break-all rounded-xl bg-emerald-50 p-4 text-sm"><CheckCircle2 size={20} />{recipient}</div> :
                    <form onSubmit={submit} className="space-y-5">
                        {step === 0 ? <Input label="Invitation link or code" id="invite" type="password" autoComplete="off" spellCheck={false} value={entry} disabled={busy} onChange={e => { setEntry(e.target.value); setError(''); }} required helperText="Ask the Super Admin who invited you to stay signed in until you finish." /> : <>
                            <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm"><LockKeyhole size={17} /><div className="min-w-0"><p className="text-xs text-slate-600">Invited email</p><p className="break-all font-semibold">{recipient}</p></div></div>
                            <Input id="full-name" label="Full name" autoComplete="name" minLength={3} maxLength={50} value={fullName} onChange={e => setFullName(e.target.value)} required />
                            <Input id="new-password" type={show ? 'text' : 'password'} label="Password" autoComplete="new-password" minLength={12} value={password} onChange={e => setPassword(e.target.value)} required helperText="Use at least 12 characters." />
                            <Input id="confirm-password" type={show ? 'text' : 'password'} label="Confirm password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} required />
                            <button type="button" aria-pressed={show} onClick={() => setShow(!show)} className="flex items-center gap-2 text-sm font-semibold">{show ? <EyeOff size={16} /> : <Eye size={16} />}{show ? 'Hide passwords' : 'Show passwords'}</button>
                        </>}
                        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
                        <Button type="submit" isLoading={busy} className="w-full">{step === 0 ? <><KeyRound size={16} />Verify invitation</> : <>Create Super Admin account<ArrowRight size={16} /></>}</Button>
                    </form>}
                {isSuperAdmin ? <Link to="/super-admin/roles" className="text-sm font-semibold underline underline-offset-4">Back to Roles &amp; Permissions</Link> :
                    <Link to="/login" className={step === 2 ? 'rounded-lg bg-[var(--admin-primary)] px-4 py-3 text-center text-sm font-semibold text-white' : 'text-sm font-semibold underline underline-offset-4'}>{step === 2 ? 'Sign in to Scaleup' : 'Back to sign in'}</Link>}
            </section>
        </div>
    </main>;
}

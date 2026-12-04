import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../api/api';
import { useAuth } from '../context/AuthContext';
import { getPlatformHomePath, isPlatformRole } from '../utils/platformAccess';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import PasswordResetForm from './PasswordResetForm.jsx';

const LoginForm = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);
    const [isResettingPassword, setIsResettingPassword] = useState(false);

    const { setUser } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setError(null);

        try {
            const res = await API.post('/auth/login', { email, password });
            setUser(res.data.user);
            navigate(isPlatformRole(res.data.user.role) ? getPlatformHomePath(res.data.user) : '/dashboard', { replace: true });
        } catch (err) {
            if (!err.response) {
                setError('Could not reach the sign-in server. Check your connection and try again.');
            } else {
                setError(err.response.data?.error || 'Sign-in failed. Please try again.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    if (isResettingPassword) {
        return <PasswordResetForm onBack={() => setIsResettingPassword(false)} />;
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
                <div role="alert" className="p-3 text-sm text-red-600 bg-red-50 rounded-md border border-red-200">
                    {error}
                </div>
            )}

            <Input
                id="email"
                autoComplete="username"
                label="Email Address"
                type="email"
                placeholder="vendor@scaleup.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
            />

            <Input
                id="password"
                autoComplete="current-password"
                label="Password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
            />

            <button
                type="button"
                onClick={() => setIsResettingPassword(true)}
                className="w-full text-right text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
                Forgot password?
            </button>

            <Button type="submit" isLoading={isLoading} className="w-full">
                Sign In
            </Button>
        </form>
    );
};

export default LoginForm;

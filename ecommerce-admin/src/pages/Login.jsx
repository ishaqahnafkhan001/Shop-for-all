import AuthLayout from '../layouts/AuthLayout';
import LoginForm from '../auth/LoginForm.jsx';
import { Link } from 'react-router-dom';

const Login = ({ signup }) => {
    return (
        <AuthLayout
            title="Admin workspace"
            subtitle={signup === 'created'
                ? 'Store created. Sign in with your new merchant account to open it.'
                : signup === 'check'
                    ? 'Sign in to check whether your store was created. Contact support if you cannot access it.'
                    : 'Sign in to manage your storefront'}
        >
            <LoginForm />
            <Link to="/super-admin/register" className="mt-6 block text-center text-sm font-semibold underline underline-offset-4">Register with a Super Admin invitation</Link>
        </AuthLayout>
    );
};

export default Login;

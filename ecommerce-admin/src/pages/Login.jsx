import AuthLayout from '../layouts/AuthLayout';
import LoginForm from '../auth/LoginForm.jsx';
import { Link } from 'react-router-dom';

const Login = () => {
    return (
        <AuthLayout
            title="Admin workspace"
            subtitle="Sign in to manage your storefront"
        >
            <LoginForm />
            <Link to="/super-admin/register" className="mt-6 block text-center text-sm font-semibold underline underline-offset-4">Register with a Super Admin invitation</Link>
        </AuthLayout>
    );
};

export default Login;

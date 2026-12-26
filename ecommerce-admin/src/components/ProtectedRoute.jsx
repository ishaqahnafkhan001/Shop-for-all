import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getRedirectPath } from '../config/dashboardNavigation';
import { liveStoreUrl } from '../utils/liveStoreUrl';

const ProtectedRoute = ({ allowedRoles }) => {
    const { user, logout } = useAuth();

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    if (user.role === 'Customer') {
        const destination = liveStoreUrl(user.shop?.subdomain || user.subdomain);
        if (!destination) return <p role="alert">Store link unavailable. <button onClick={logout}>Sign out</button></p>;
        window.location.replace(destination);
        return null;
    }

    // 🟡 Check specific dashboard roles (Admin/Staff)
    if (allowedRoles && !allowedRoles.includes(user.role)) {
        return <Navigate to={getRedirectPath(user)} replace />;
    }

    // 🟢 Everything is good, render the page
    return <Outlet />;
};

export default ProtectedRoute;

import axios from 'axios';
import { bindCsrf } from '../../../packages/http/browser.mjs';

const baseURL = import.meta.env.VITE_API_URL;
if (import.meta.env.PROD) {
    const target = new URL(baseURL);
    const local = ['localhost', '127.0.0.1'].includes(target.hostname);
    if (!(target.protocol === 'https:' || (local && target.protocol === 'http:')) ||
        target.pathname !== '/api' || target.username || target.password || target.search || target.hash) {
        throw Error('Invalid VITE_API_URL');
    }
}
const API = axios.create({
    baseURL,
    withCredentials: true
});
// This preflight runs before the request's own timeout starts.
bindCsrf(API, () => axios.get(API.defaults.baseURL + '/auth/csrf-token', { withCredentials: true, timeout: 10000 })
    .then(response => response.data.csrfToken), 'x-csrf-token');

API.interceptors.response.use(undefined, error => {
    if (error.response?.status === 403 && error.response.data?.code === 'RECENT_AUTH_REQUIRED' &&
        !String(error.config?.url || '').includes('/auth/step-up') && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('platform:recent-auth-required'));
    }
    return Promise.reject(error);
});

export default API;

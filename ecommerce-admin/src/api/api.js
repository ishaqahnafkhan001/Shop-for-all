import axios from 'axios';
import { bindCsrf } from '../../../packages/http/browser.mjs';

const API = axios.create({
    baseURL: import.meta.env.VITE_API_URL,
    withCredentials: true
});
bindCsrf(API, () => axios.get(API.defaults.baseURL + '/auth/csrf-token', { withCredentials: true })
    .then(response => response.data.csrfToken), 'x-csrf-token');

API.interceptors.response.use(undefined, error => {
    if (error.response?.status === 403 && error.response.data?.code === 'RECENT_AUTH_REQUIRED' &&
        !String(error.config?.url || '').includes('/auth/step-up') && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('platform:recent-auth-required'));
    }
    return Promise.reject(error);
});

export default API;

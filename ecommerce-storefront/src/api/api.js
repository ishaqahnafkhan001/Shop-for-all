import axios from 'axios';
import { bindCsrf } from '../../../packages/http/browser.mjs';

const API = axios.create({
    baseURL: typeof window !== 'undefined' ? '/api' :
        process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api',
    withCredentials: true
});
bindCsrf(API, () => axios.get(API.defaults.baseURL + '/auth/csrf-token', { withCredentials: true })
    .then(response => response.data.csrfToken), 'x-csrf-token');

export default API;

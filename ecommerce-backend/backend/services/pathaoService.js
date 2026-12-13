const axios = require('axios');
const { openPathao } = require('../utils/secretCrypto');

const SANDBOX_BASE_URL = 'https://courier-api-sandbox.pathao.com';
const LIVE_BASE_URL = 'https://api-hermes.pathao.com';
// null selects the platform account, while a boolean selects a linked merchant account.
const getBaseUrl = (isLive = null) => {
    if (isLive !== null) return isLive ? LIVE_BASE_URL : SANDBOX_BASE_URL;
    const origin = String(process.env.PATHAO_BASE_URL || SANDBOX_BASE_URL).trim().replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(origin)) throw new Error('Invalid Pathao HTTPS origin');
    return new URL(origin).origin;
};

// 1. Updated Token Generator (Accepts custom credentials)
exports.getPathaoToken = async (customCreds = null, shopId = null) => {
    try {
        const baseUrl = getBaseUrl(customCreds ? Boolean(customCreds.isLive) : null);
        const credentials = customCreds ? openPathao(shopId, customCreds) : {
            client_id: process.env.PATHAO_CLIENT_ID, client_secret: process.env.PATHAO_CLIENT_SECRET,
            username: process.env.PATHAO_USERNAME, password: process.env.PATHAO_PASSWORD
        };
        const payload = {
            client_id: credentials.client_id, client_secret: credentials.client_secret,
            grant_type: 'password', username: credentials.username, password: credentials.password
        };

        if (!payload.client_id || !payload.client_secret || !payload.username || !payload.password) {
            throw new Error('Pathao credentials are incomplete');
        }
        const { data } = await axios.post(`${baseUrl}/aladdin/api/v1/issue-token`, payload, { timeout: 15000, maxRedirects: 0 });
        if (!data?.access_token) throw new Error('Pathao did not return an access token');
        return data.access_token;
    } catch (error) {
        throw new Error('Failed to authenticate with Pathao. Please check your credentials.');
    }
};
exports.createPathaoOrder = async (token, payload, isLive = null) => {
    try {
        const baseUrl = getBaseUrl(isLive);
        const { data } = await axios.post(`${baseUrl}/aladdin/api/v1/orders`, payload, {
            timeout: 15000, maxRedirects: 0,
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });
        return data;
    } catch (error) {
        throw new Error('Failed to create order in Pathao');
    }
};
exports.getPathaoStores = async (token, isLive = null) => {
    try {
        const { data } = await axios.get(`${getBaseUrl(isLive)}/aladdin/api/v1/stores`, {
            timeout: 15000, maxRedirects: 0,
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        return data;
    } catch (error) {
        throw new Error('Failed to load stores from Pathao');
    }
};

// --- UPDATED LOCATION FUNCTIONS WITH SAFE UNWRAPPING ---

exports.getPathaoCities = async (token) => {
    try {
        const { data } = await axios.get(`${getBaseUrl(null)}/aladdin/api/v1/city-list`, {
            timeout: 15000, maxRedirects: 0,
            headers: { Authorization: `Bearer ${token}` }
        });
        // Safely extract the array no matter how Pathao wraps it
        return data?.data?.data || data?.data || [];
    } catch (error) {
        throw new Error('Failed to fetch cities from Pathao');
    }
};

exports.getPathaoZones = async (token, cityId) => {
    try {
        const { data } = await axios.get(`${getBaseUrl(null)}/aladdin/api/v1/cities/${cityId}/zone-list`, {
            timeout: 15000, maxRedirects: 0,
            headers: { Authorization: `Bearer ${token}` }
        });
        return data?.data?.data || data?.data || [];
    } catch (error) {
        throw new Error('Failed to fetch zones from Pathao');
    }
};

exports.getPathaoAreas = async (token, zoneId) => {
    try {
        const { data } = await axios.get(`${getBaseUrl(null)}/aladdin/api/v1/zones/${zoneId}/area-list`, {
            timeout: 15000, maxRedirects: 0,
            headers: { Authorization: `Bearer ${token}` }
        });

        // Safely extract the array. If the zone has no areas, Pathao might omit the array entirely.
        let areas = [];
        if (Array.isArray(data?.data?.data)) {
            areas = data.data.data;
        } else if (Array.isArray(data?.data)) {
            areas = data.data;
        }

        return areas;
    } catch (error) {
        throw new Error('Failed to fetch areas from Pathao');
    }
};

// -------------------------------------------------------

exports.createPathaoStore = async (token, payload) => {
    try {
        const { data } = await axios.post(`${getBaseUrl(null)}/aladdin/api/v1/stores`, payload, {
            timeout: 15000, maxRedirects: 0,
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });
        return data;
    } catch (error) {

        throw new Error('Failed to create store in Pathao');
    }
};

"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import API from '@/api/api';
import { sessionSequence } from '../../../packages/http/browser.mjs';

// 1. Create the context
const AuthContext = createContext();

const getCurrentSubdomain = () => {
    if (typeof window === 'undefined') return '';

    const hostname = window.location.hostname.toLowerCase();
    const reservedHosts = ['localhost', '127.0.0.1', 'scaleup.codes', 'www.scaleup.codes', 'shop.scaleup.codes', 'admin.scaleup.codes'];

    if (hostname.includes('.localhost')) {
        const localSubdomain = hostname.split('.localhost')[0];
        return localSubdomain && localSubdomain !== 'localhost' ? localSubdomain : '';
    }

    if (hostname.endsWith('.scaleup.codes')) {
        const [subdomain] = hostname.split('.');
        return ['www', 'api', 'admin'].includes(subdomain) ? '' : subdomain;
    }

    return reservedHosts.includes(hostname) ? '' : hostname;
};

// 2. Create the Provider component
export const AuthProvider = ({ children }) => {
    const pathname = usePathname() || '';
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const authCheckedRef = useRef(false);

    const [sequence] = useState(sessionSequence);
    const [issue, setIssue] = useState('');
    const checkAuthStatus = useCallback(async subdomain => {
        const ticket = sequence.read();
        if (ticket === null) return;
        try {
            const currentSubdomain = subdomain || getCurrentSubdomain();
            const { data } = await API.get('/auth/me', {
                params: currentSubdomain ? { subdomain: currentSubdomain } : {}
            });
            if (!sequence.current(ticket)) return;
            setUser(data.authenticated === false ? null : data.user);
            setIssue('');
        } catch (error) {
            if (!sequence.current(ticket)) return;
            if (error.response?.status === 401) {
                setUser(null);
                setIssue('');
            } else setIssue('Could not check your session. Check your connection and retry.');
        } finally {
            if (sequence.current(ticket)) setLoading(false);
        }
    }, [sequence]);

    useEffect(() => {
        const isAuthCriticalPath = pathname.includes('/account') || pathname.includes('/checkout');

        if (isAuthCriticalPath) {
            const timer = setTimeout(() => {
                authCheckedRef.current = true;
                checkAuthStatus();
            }, 0);
            return () => clearTimeout(timer);
        }

        if (authCheckedRef.current) return undefined;

        setLoading(false);
        const runDeferredCheck = () => {
            if (authCheckedRef.current) return;
            authCheckedRef.current = true;
            checkAuthStatus();
        };

        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            const idleId = window.requestIdleCallback(runDeferredCheck, { timeout: 2500 });
            return () => window.cancelIdleCallback(idleId);
        }

        const timer = setTimeout(runDeferredCheck, 1500);
        return () => clearTimeout(timer);
    }, [checkAuthStatus, pathname]);

    const login = async (email, password, subdomain) => {
        const ticket = sequence.change();
        authCheckedRef.current = true;
        try {
            const { data } = await API.post('/auth/login', { email, password, subdomain, audience: 'customer' });
            if (!sequence.current(ticket)) return { success: false, message: 'A newer session was requested.' };
            setUser(data.user);
            setIssue('');
            return { success: true };
        } catch (error) {
            return { success: false, message: error.response ? 'Login failed' : 'Cannot reach the sign-in service.' };
        } finally {
            if (sequence.current(ticket)) setLoading(false);
            sequence.finish(ticket);
        }
    };

    const logout = async () => {
        const ticket = sequence.change();
        authCheckedRef.current = true;
        try {
            await API.post('/auth/logout');
            if (!sequence.current(ticket)) return;
            setUser(null);
            setIssue('');
        } catch {
            if (sequence.current(ticket)) setIssue('Could not confirm sign-out. Retry before leaving this device.');
        } finally {
            if (sequence.current(ticket)) setLoading(false);
            sequence.finish(ticket);
        }
    };

    return (
        <AuthContext.Provider value={{ user, loading, login, logout, checkAuthStatus }}>
            {issue && <div role="alert" className="bg-amber-50 p-3 text-center text-amber-950">
                {issue} <button onClick={() => checkAuthStatus()} className="font-semibold underline">Check session</button>
            </div>}
            {children}
        </AuthContext.Provider>
    );
};

// 3. Custom hook for easy access
export const useAuth = () => {
    return useContext(AuthContext);
};

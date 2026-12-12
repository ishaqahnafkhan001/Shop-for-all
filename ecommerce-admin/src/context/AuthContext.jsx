/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect } from 'react';
import API from '../api/api';
import { sessionSequence } from '../../../packages/http/browser.mjs';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, commit] = useState(null);
    const [loading, setLoading] = useState(true);
    const [issue, setIssue] = useState('');
    const [sequence] = useState(sessionSequence);
    const setUser = value => {
        sequence.invalidate();
        commit(value);
        setIssue('');
        setLoading(false);
    };

    useEffect(() => {
        const ticket = sequence.read();
        if (ticket === null) return undefined;
        API.get('/auth/me').then(({ data }) => {
            if (sequence.current(ticket)) commit(data.authenticated === false ? null : data.user);
        }).catch(error => {
            if (!sequence.current(ticket)) return;
            if (error.response?.status === 401) commit(null);
            else setIssue('Could not check your session. Check your connection and retry.');
        }).finally(() => {
            if (sequence.current(ticket)) setLoading(false);
        });
        return () => sequence.invalidate();
    }, [sequence]);

    const logout = async () => {
        const ticket = sequence.change();
        try {
            await API.post('/auth/logout');
            if (sequence.current(ticket)) setUser(null);
        } catch {
            if (sequence.current(ticket)) setIssue('Could not confirm sign-out. Retry before leaving this device.');
        } finally {
            sequence.finish(ticket);
        }
    };

    return (
        <AuthContext.Provider value={{ user, setUser, loading, logout }}>
            {issue && <div role="alert" className="bg-amber-50 p-3 text-center text-amber-950">
                {issue} <button className="font-semibold underline" onClick={() => window.location.reload()}>Reload</button>
            </div>}
            {!loading ? children : (
                <div className="flex h-screen items-center justify-center">
                    <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-indigo-600"></div>
                </div>
            )}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
};

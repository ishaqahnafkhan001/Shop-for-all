"use client";
import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {studioOptions} from '@scaleup/storefront-theme';

const StudioContext = createContext({});

// These endpoints replace the entire list. Keep one confirmed snapshot across
// the shelf and detail routes, and never send an edit based on a placeholder.
function useAccountLibrary(library, subdomain, kind) {
    const scope = useMemo(() => ({ library, subdomain, kind }), [library, subdomain, kind]);
    const [snapshot, setSnapshot] = useState(null);
    useEffect(() => {
        const { library, kind } = scope;
        if (!library || library.pending || !['pitstop', 'chapter'].includes(kind)) return;
        let active = true;
        let latest;
        const sync = async (current, replacement) => {
            // A second click or a callback from an earlier render cannot
            // replace a newer list, even before React disables the controls.
            if (!active || current !== latest) return;
            const saving = replacement !== undefined;
            latest = { scope, data: current?.data, saving };
            setSnapshot(latest);
            try {
                const data = saving ? await library.save(kind, replacement, current.data) : await library.read(kind);
                if (!active) return;
                const valid = kind === 'pitstop'
                    ? Array.isArray(data?.vehicleIds) && typeof data.activeVehicleId === 'string'
                    : Array.isArray(data?.bookIds) && data.bookmarks && typeof data.bookmarks === 'object' && !Array.isArray(data.bookmarks);
                if (!valid) throw new Error('Incomplete saved list.');
                const next = { scope, data, save: value => sync(next, value) };
                latest = next;
            } catch (error) {
                if (!active) return;
                if (error?.code === 'LIBRARY_ACCOUNT_CHANGED') {
                    latest = { scope, accountChanged: true };
                    setSnapshot(latest);
                    return;
                }
                // A failed POST may have committed. Re-read before accepting
                // any further changes instead of replaying a stale replacement.
                const failed = { scope, data: current?.data, retry: () => sync(failed),
                    error: saving ? 'Could not confirm your changes. Reload your saved list.' : 'Saved list unavailable.' };
                latest = failed;
            }
            setSnapshot(latest);
        };
        sync();
        return () => { active = false; };
    }, [scope]);
    return library ? (snapshot?.scope === scope ? snapshot : {}) : null;
}

export function StudioProvider({theme, subdomain, library, readSamplePage, readerButton, addSelection, postStudio, deliveryWindows, cart = [], change, order, children, products, load}) {
    const accountList = useAccountLibrary(library, subdomain, theme?.presentationVariant);
    const [journey,setJourney] = useState({});
    const [compare, setCompare] = useState([]);
    const [inventory, setInventory] = useState({});
    const [categories, setCategories] = useState([]);
    return <StudioContext.Provider value={{theme, journey, setJourney, subdomain, accountList, readSamplePage, readerButton, addSelection, postStudio, deliveryWindows, cart, change, order, load, categories, setCategories,
        inventory, setInventory, products, compare, setCompare}}>{children}</StudioContext.Provider>;
}
export function useStudio(id, theme) {
    const value = useContext(StudioContext);
    const design = theme || value.theme || {};
    const key = id || design.presentationVariant;
    return { journey:{}, ...value, theme:design, settings:studioOptions(key,design.studio?.[key]),
        cart:value.cart || [], compare:value.compare || [] };
}

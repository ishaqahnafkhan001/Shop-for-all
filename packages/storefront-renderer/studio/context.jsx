"use client";
import React, {createContext, useContext, useState} from 'react';
import {studioOptions} from '@scaleup/storefront-theme';

const StudioContext = createContext({});
export function StudioProvider({theme, subdomain, library, readSamplePage, readerButton, addSelection, postStudio, deliveryWindows, cart = [], change, order, children, products, load}) {
    const [journey,setJourney] = useState({});
    const [compare, setCompare] = useState([]);
    const [inventory, setInventory] = useState({});
    const [categories, setCategories] = useState([]);
    return <StudioContext.Provider value={{theme, journey, setJourney, subdomain, library, readSamplePage, readerButton, addSelection, postStudio, deliveryWindows, cart, change, order, load, categories, setCategories,
        inventory, setInventory, products, compare, setCompare}}>{children}</StudioContext.Provider>;
}
export function useStudio(id, theme) {
    const value = useContext(StudioContext);
    const design = theme || value.theme || {};
    const key = id || design.presentationVariant;
    return { journey:{}, ...value, theme:design, settings:studioOptions(key,design.studio?.[key]),
        cart:value.cart || [], compare:value.compare || [] };
}

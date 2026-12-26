"use client";
import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { toast } from 'react-hot-toast';
import { validateEdit, withoutCartEntry } from './selectionCart.mjs';
import API from '@/api/api';
import { getCartSubtotal } from '@scaleup/storefront-renderer/product-data';

const CartContext = createContext();

const getCartItemKey = (item) => `${item._id}:${item.variantId || item.selectedVariant?._id || 'default'}`;

export const CartProvider = ({ children, subdomain }) => {
    const storageKey = `shopforall_cart_${subdomain}`;
    const [cartState, setCartState] = useState({ key: storageKey, items: [] });
    const [loadedKey, setLoadedKey] = useState("");
    const cartItems = useMemo(() => cartState.key === storageKey ? cartState.items : [], [cartState, storageKey]);
    const latest = useRef(null);
    const checking = useRef(false);
    useEffect(() => {
        latest.current = cartItems;
        return () => { latest.current = null; };
    }, [cartItems]);

    const setCartItems = next => setCartState(previous => ({
        key: storageKey,
        items: typeof next === 'function' ? next(previous.key === storageKey ? previous.items : []) : next,
    }));

    // Load cart from LocalStorage on first render
    useEffect(() => {
        let cancelled = false;
        let savedCart;
        try {
            savedCart = localStorage.getItem(storageKey);
        } catch {
            // Keep this cart in memory. Never overwrite storage we couldn't read.
        }
        queueMicrotask(() => {
            if (cancelled) return;
            setLoadedKey(savedCart === undefined ? "" : storageKey);
            let items = [];
            if (savedCart) {
                try {
                    items = JSON.parse(savedCart).map(item => ({
                        ...item,
                        cartItemId: item.cartItemId || getCartItemKey(item)
                    }));
                } catch {
                    console.error("Failed to parse cart data");
                }
            }
            setCartState({ key: storageKey, items });
        });
        return () => { cancelled = true; };
    }, [storageKey]);

    // Save cart to LocalStorage whenever it changes
    useEffect(() => {
        if (loadedKey === storageKey && cartState.key === storageKey) {
            try {
                localStorage.setItem(storageKey, JSON.stringify(cartItems));
            } catch {
                // A quota or permission change must not interrupt checkout.
            }
        }
    }, [cartItems, loadedKey, storageKey, cartState.key]);

    // --- CART ACTIONS --- //

    const addToCart = (product, quantity = 1) => {
        const cartItem = {
            ...product,
            variantId: product.variantId || product.selectedVariant?._id,
            quantity,
        };
        cartItem.cartItemId = getCartItemKey(cartItem);
        const isExisting = cartItems.some((item) => item.cartItemId === cartItem.cartItemId);

        if (isExisting) {
            toast.success(`Increased ${product.title} quantity!`);
        } else {
            toast.success(`${product.title} added to cart!`);
        }

        setCartItems((prev) => {
            if (prev.some((item) => item.cartItemId === cartItem.cartItemId)) {
                return prev.map((item) =>
                    item.cartItemId === cartItem.cartItemId
                        ? { ...item, quantity: item.quantity + quantity }
                        : item
                );
            }
            return [...prev, cartItem];
        });
    };

    // Validate the complete proposed basket, including previously added copies of a
    // variant. A rejected edit leaves both the saved group and other lines intact.
    const addSelection = async lines => {
        if (checking.current || loadedKey !== storageKey) {
            throw new Error("Please wait for your cart to finish updating.");
        }
        checking.current = true;
        try {
            const revision = globalThis.crypto?.randomUUID?.() || Date.now().toString(36);
            const {next, warning} = await validateEdit(API, subdomain, cartItems, lines, revision);
            if (latest.current !== cartItems) throw new Error("Your cart changed. Check your selection and try again.");
            try {
                // If a proof no longer fits, retain the old cart and the editable draft.
                localStorage.setItem(storageKey, JSON.stringify(next));
            } catch {
                throw new Error("Could not save your cart on this device. Check browser storage and try again.");
            }
            setCartItems(next);
            if (warning) toast("Saved this edit. Another selection needs review. " + warning);
            else toast.success("Cart updated");
            return true;
        } finally {
            checking.current = false;
        }
    };

    const removeFromCart = (cartItemId) => {
        const group = cartItems.find(item => item.cartItemId === cartItemId)?.selection;
        toast.success(group ? "Selection removed from cart" : "Item removed from cart");
        setCartItems(prev => withoutCartEntry(prev, cartItemId));
    };

    const updateQuantity = (cartItemId, newQuantity) => {
        if (newQuantity < 1) return removeFromCart(cartItemId);

        setCartItems((prev) =>
            prev.map((item) =>
                (item.cartItemId === cartItemId || (!item.selection && item._id === cartItemId))
                    && !['jora', 'boxly'].includes(item.selection?.kind) ? { ...item, quantity: newQuantity } : item
            )
        );
    };

    const clearCart = () => {
        setCartItems([]);
    };

    // --- DERIVED STATE (Calculated on the fly) --- //

    const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0);

    // Preserve a valid zero in the selected price snapshot.
    const cartTotal = getCartSubtotal(cartItems);

    return (
        <CartContext.Provider
            value={{
                cartItems,
                addToCart,
                addSelection,
                removeFromCart,
                updateQuantity,
                clearCart,
                cartCount,
                cartTotal,
            }}
        >
            {children}
        </CartContext.Provider>
    );
};

export const useCart = () => {
    const context = useContext(CartContext);
    if (!context) {
        throw new Error("useCart must be used within a CartProvider");
    }
    return context;
};

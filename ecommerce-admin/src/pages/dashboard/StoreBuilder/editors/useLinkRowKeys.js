import { useState } from 'react';

// Editor keys stay out of saved themes. New links use the next free key.
// Deleting a link returns its key to the end of the list of free keys.
export function useLinkRowKeys(limit) {
    const [keys, setKeys] = useState(() => Array.from({ length: limit }, (_, i) => i));
    const moveKey = (from, to = limit - 1) => {
        setKeys(previous => {
            const next = [...previous];
            const [key] = next.splice(from, 1);
            next.splice(to, 0, key);
            return next;
        });
    };
    return [keys, moveKey];
}
